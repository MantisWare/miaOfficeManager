'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const loadTs = require('./load-ts.cjs');
const core = require('../src/main/lounge-core.cjs');
const CLI = path.join(__dirname, '..', 'resources', 'lounge.cjs');
const LB = loadTs('src/shared/loungeBriefings.ts');
const { HiveManager, loungeBriefingsLine } = loadTs('src/main/hive.ts');

const sample = () => ({
  id: 'l1',
  agentId: 'oscar',
  role: 'Finance',
  department: 'finance',
  createdAt: '2026-12-08T10:00:00.000Z',
  topic: 'Rates watch',
  bullets: ['Fed held steady', 'Mortgage spreads widened'],
  sources: [{ title: 'Fed summary', url: 'https://example.com/fed', checkedAt: '2026-12-08' }]
});

test('lounge-core parses index and searches', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lounge-cli-'));
  const hive = path.join(dir, 'hive');
  fs.mkdirSync(path.join(hive, 'lounge'), { recursive: true });
  fs.writeFileSync(path.join(hive, 'lounge', 'index.md'), LB.renderLoungeIndex([sample()]), 'utf8');

  const listed = core.list(hive);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, 'l1');

  const hits = core.search(hive, 'mortgage');
  assert.equal(hits.length, 1);
  assert.match(hits[0].snippet, /Mortgage/i);

  const full = core.getBriefing(hive, 'l1');
  assert.ok(full);
  assert.match(core.renderBriefing(full), /Rates watch/);
});

test('lounge.cjs search/list/get via LOUNGE_ROOT', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lounge-cli-run-'));
  const hive = path.join(dir, 'hive');
  fs.mkdirSync(path.join(hive, 'lounge'), { recursive: true });
  fs.writeFileSync(path.join(hive, 'lounge', 'index.md'), LB.renderLoungeIndex([sample()]), 'utf8');

  const env = { ...process.env, LOUNGE_ROOT: hive, LOUNGE_CORE: path.join(__dirname, '../src/main/lounge-core.cjs') };

  const search = spawnSync(process.execPath, [CLI, 'search', 'fed held'], { encoding: 'utf8', env });
  assert.strictEqual(search.status, 0, search.stderr);
  assert.match(search.stdout, /Rates watch/);

  const list = spawnSync(process.execPath, [CLI, 'list'], { encoding: 'utf8', env });
  assert.strictEqual(list.status, 0, list.stderr);
  assert.match(list.stdout, /l1/);

  const get = spawnSync(process.execPath, [CLI, 'get', 'l1'], { encoding: 'utf8', env });
  assert.strictEqual(get.status, 0, get.stderr);
  assert.match(get.stdout, /Mortgage spreads/);
});

test('hive prompt carries lounge line when briefings exist', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-lounge-prompt-'));
  const hiveRoot = path.join(home, 'hive');
  fs.mkdirSync(path.join(hiveRoot, 'lounge'), { recursive: true });
  fs.writeFileSync(path.join(hiveRoot, 'lounge', 'index.md'), LB.renderLoungeIndex([sample()]), 'utf8');

  const hive = new HiveManager(() => hiveRoot);
  const inj = await hive.ensureAgent(
    { id: 'oscar', name: 'Oscar', provider: 'claude', cwd: home },
  {
    knowledgeGraph: false,
    loungeBriefings: true,
    loungeCliPath: '/App/lounge.cjs',
    loungeRoot: hiveRoot
  });
  const prompt = inj.args[inj.args.indexOf('--append-system-prompt') + 1];
  assert.match(prompt, /LOUNGE BRIEFINGS:/);
  assert.ok(prompt.includes('"/App/lounge.cjs" search "<words>"'));
  assert.ok(prompt.includes(`--root "${hiveRoot.replace(/\\/g, '\\\\')}"`) || prompt.includes(`--root "${hiveRoot}"`));
  const line = loungeBriefingsLine('/n', '/lounge.cjs', hiveRoot);
  assert.match(line, /lounge jobs write to lounge\/inbox\.md only/);
});