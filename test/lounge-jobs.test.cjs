'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const L = loadTs('src/shared/lounge.ts');
const {
  pickLoungeJob,
  loungeJobBody,
  loungeJobStateForDay,
  LOUNGE_JOB_TIMEOUT_MS,
} = loadTs('src/shared/loungeJobs.ts');
const { LoungeJobs } = loadTs('src/main/loungeJobs.ts');
const { RESEARCH_ID } = loadTs('src/shared/research.ts');

const now = 1_700_000_000_000;

test('pickLoungeJob respects eligibility and prefers longest idle then fewest passes', () => {
  const agents = [
    { id: 'god', status: 'idle', role: 'manager', department: 'team', isGod: true, idleSince: 1 },
    { id: 'mia-asst', status: 'idle', role: 'assistant', department: 'team', isAssistant: true, idleSince: 1 },
    { id: 'old', status: 'idle', role: 'Finance', department: 'finance', idleSince: 100 },
    { id: 'busy', status: 'working', role: 'Sales', department: 'sales', idleSince: 50 },
    { id: 'new', status: 'idle', role: 'Marketing', department: 'marketing', idleSince: 500 },
    { id: RESEARCH_ID, status: 'idle', role: 'Research', department: 'team', idleSince: 200 },
  ];
  const baseCtx = {
    preset: 'occasional',
    officeOpen: true,
    researchOn: true,
    now,
    state: loungeJobStateForDay(now, null),
    concurrentRunning: 0,
  };
  assert.deepEqual(pickLoungeJob(agents, baseCtx), { agentId: 'old' });
  const tieAgents = [
    { id: 'a', status: 'idle', role: 'A', department: 'team', idleSince: 100 },
    { id: 'b', status: 'idle', role: 'B', department: 'team', idleSince: 100 },
  ];
  const tieCtx = {
    ...baseCtx,
    state: {
      ...baseCtx.state,
      passes: { a: 2, b: 0 },
      lastPassAt: { a: now - 3 * 3_600_000, b: null },
    },
  };
  assert.deepEqual(pickLoungeJob(tieAgents, tieCtx), { agentId: 'b' });
  assert.equal(pickLoungeJob(agents, { ...baseCtx, officeOpen: false }), null);
  assert.equal(pickLoungeJob(agents, { ...baseCtx, concurrentRunning: 1 }), null);
});

test('loungeJobBody asks Research and points at inbox format', () => {
  const inbox = '/hive/lounge/inbox.md';
  const body = loungeJobBody({
    agentName: 'Oscar',
    role: 'Finance',
    department: 'finance',
    researchName: 'Pete',
    inboxPath: inbox,
    isResearch: false,
  });
  assert.match(body, /department: finance/);
  assert.match(body, /role: Finance/);
  assert.doesNotMatch(body, /<your department>/);
  assert.match(body, /lounge pass/i);
  assert.match(body, /Pete/);
  assert.match(body, /public/i);
  assert.match(body, new RegExp(inbox.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(body, /agent:/);
  assert.match(body, /Needs you/i);
  assert.match(body, /Needs you cards, board cards/);
  assert.doesNotMatch(body, /board\.md/);
});

test('loungeJobBody for Research skips self-query', () => {
  const body = loungeJobBody({
    agentName: 'Pete',
    role: 'Research',
    department: 'team',
    researchName: 'Pete',
    inboxPath: '/hive/lounge/inbox.md',
    isResearch: true,
  });
  assert.match(body, /look up/i);
  assert.doesNotMatch(body, /ask Pete/i);
});

test('LoungeJobs tick sends once and tracks running state', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lounge-jobs-'));
  const sends = [];
  const deps = {
    getHiveRoot: () => dir,
    isOfficeOpen: () => true,
    isResearchOn: () => true,
    getPreset: () => 'occasional',
    listAgents: () => [
      { id: 'oscar', status: 'idle', role: 'Finance', department: 'finance', idleSince: 1 },
    ],
    send: (to, body) => { sends.push({ to, body }); },
    researchName: () => 'Pete',
    agentName: (id) => (id === 'oscar' ? 'Oscar' : id),
    loungeStore: { tidyInbox: () => {}, ensure: () => {} },
    now: () => now,
  };
  try {
    const jobs = new LoungeJobs(deps);
    jobs.tick();
    assert.equal(sends.length, 1);
    assert.equal(sends[0].to, 'oscar');
    assert.equal(jobs.running(), 'oscar');
    jobs.tick();
    assert.equal(sends.length, 1);
    jobs.preempt('oscar');
    assert.equal(jobs.running(), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('LoungeJobs keeps running slot while agent is working', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lounge-jobs-busy-'));
  const statePath = path.join(dir, 'lounge', 'state.json');
  fs.mkdirSync(path.join(dir, 'lounge'), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify({
    day: new Date(now).toISOString().slice(0, 10),
    passes: { oscar: 1 },
    lastPassAt: { oscar: now - 60_000 },
    running: 'oscar',
    runningSince: now - 60_000,
  }));
  const deps = {
    getHiveRoot: () => dir,
    isOfficeOpen: () => true,
    isResearchOn: () => true,
    getPreset: () => 'occasional',
    listAgents: () => [
      { id: 'oscar', status: 'working', role: 'Finance', department: 'finance', idleSince: 1 },
      { id: 'pam', status: 'idle', role: 'Admin', department: 'team', idleSince: 1 },
    ],
    send: () => {},
    researchName: () => 'Pete',
    agentName: (id) => id,
    loungeStore: { tidyInbox: () => {}, ensure: () => {} },
    now: () => now,
  };
  try {
    const jobs = new LoungeJobs(deps);
    jobs.tick();
    assert.equal(jobs.running(), 'oscar');
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(saved.running, 'oscar');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('LoungeJobs clears stale running after timeout', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lounge-jobs-timeout-'));
  const statePath = path.join(dir, 'lounge', 'state.json');
  fs.mkdirSync(path.join(dir, 'lounge'), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify({
    day: new Date(now).toISOString().slice(0, 10),
    passes: { oscar: 1 },
    lastPassAt: { oscar: now - LOUNGE_JOB_TIMEOUT_MS - 1 },
    running: 'oscar',
    runningSince: now - LOUNGE_JOB_TIMEOUT_MS - 1,
  }));
  const deps = {
    getHiveRoot: () => dir,
    isOfficeOpen: () => true,
    isResearchOn: () => true,
    getPreset: () => 'occasional',
    listAgents: () => [
      { id: 'oscar', status: 'idle', role: 'Finance', department: 'finance', idleSince: 1 },
    ],
    send: () => {},
    researchName: () => 'Pete',
    agentName: (id) => id,
    loungeStore: { tidyInbox: () => {}, ensure: () => {} },
    now: () => now,
  };
  try {
    const jobs = new LoungeJobs(deps);
    jobs.tick();
    assert.equal(jobs.running(), null);
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(saved.running, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});