'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const desk = loadTs('src/shared/agentDesktop.ts');
const { ComputerService } = loadTs('src/main/computer/service.ts');
const { FakeSandbox } = loadTs('src/main/computer/fakeProvider.ts');

const hiveRoot = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-desktop-'));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
};

const serviceFor = (dir, fake, extra = {}) => new ComputerService({
  hiveRoot: () => dir,
  provider: fake,
  ingestText: (text, opts) => {
    extra.ingested = extra.ingested ?? [];
    extra.ingested.push({ text, opts });
    if (extra.ingestFails) throw new Error('knowledge down');
    return { docId: 'doc-1' };
  },
  now: extra.now ?? (() => extra.clock ?? Date.now()),
  replayGapMs: 0
}, { loop: false });

test('reclaim stops the oldest idle desktop and refuses when both are busy', () => {
  const idle = { agentId: 'a', busy: false, lastActiveAt: 1 };
  const newer = { agentId: 'b', busy: false, lastActiveAt: 5 };
  assert.deepEqual(desk.chooseReclaim([idle], desk.DESKTOP_CAP), { ok: true, stopId: null });
  assert.deepEqual(desk.chooseReclaim([idle, newer], desk.DESKTOP_CAP), { ok: true, stopId: 'a' });
  assert.deepEqual(
    desk.chooseReclaim([{ ...idle, busy: true }, { ...newer, busy: true }], desk.DESKTOP_CAP).ok,
    false
  );
});

test('idle stop waits for no viewers and no run', () => {
  assert.equal(desk.shouldIdleStop({ phase: 'running', busy: false, lastActiveAt: 0 }, desk.DESKTOP_IDLE_MS), true);
  assert.equal(desk.shouldIdleStop({ phase: 'running', busy: true, lastActiveAt: 0 }, desk.DESKTOP_IDLE_MS + 1), false);
  assert.equal(desk.machineBusy({ viewers: 1, execution: false, mode: 'watch' }), true);
  assert.equal(desk.machineBusy({ viewers: 0, execution: false, mode: 'teach' }), true);
});

test('a failed docker inspect is a missing desktop, even when stdout is not empty', () => {
  assert.equal(desk.containerPresence(1, '\n'), 'missing');
  assert.equal(desk.containerPresence(1, '[]\n'), 'missing');
  assert.equal(desk.containerPresence(0, 'false\n'), 'stopped');
  assert.equal(desk.containerPresence(0, 'true\n'), 'running');
  assert.equal(desk.imageInspectPresent(1), false);
  assert.equal(desk.imageInspectPresent(0), true);
});

test('docker run args publish no host port', () => {
  const args = desk.dockerRunArgs('oscar', '/tmp/home');
  assert.equal(args.includes('-p'), false);
  assert.equal(args.includes('--publish'), false);
  assert.ok(args.includes('mom-desk-oscar'));
  assert.ok(args.includes('/tmp/home:/home/agent'));
});

test('playbook keeps replayable actions and a short memory note', () => {
  const book = desk.buildPlaybook({
    agentId: 'oscar',
    title: 'Open mail',
    whenToUse: 'When the inbox is needed',
    actions: [{ type: 'click', x: 10, y: 20 }, { type: 'key', key: 'Enter' }],
    nowIso: '2026-12-08T20:00:00.000Z'
  });
  assert.equal(book.id, 'sk-open-mail-20261208200000');
  assert.deepEqual(book.steps, ['Click at 10, 20', 'Press Enter']);
  assert.match(desk.memoryNote(book), /Taught desktop skill "Open mail"/);
  assert.match(desk.knowledgeSummary(book).text, /Playbook id: sk-open-mail/);
  assert.deepEqual(desk.desktopInputToXdo({ type: 'click', x: 10, y: 20 }), ['mousemove', '10', '20', 'click', '1']);
  assert.equal(desk.safeOpenUrl('file:///etc/passwd'), null);
  assert.equal(desk.safeOpenUrl('https://example.com/inbox'), 'https://example.com/inbox');
});

test('missing Docker or image does not start a container', async () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const missing = new FakeSandbox();
    missing.detectOk = false;
    const off = serviceFor(dir, missing);
    const stopped = await off.ensure('oscar');
    assert.equal(stopped.dockerOk, false);
    assert.equal(stopped.phase, 'stopped');
    assert.equal(missing.startCount, 0);

    const noImage = new FakeSandbox();
    noImage.imageOk = false;
    const unbuilt = serviceFor(dir, noImage);
    const detail = await unbuilt.ensure('oscar');
    assert.equal(detail.dockerOk, true);
    assert.match(detail.detail, /debian:trixie-slim/);
    assert.equal(noImage.startCount, 0);
  } finally {
    cleanup();
  }
});

test('cap, idle stop, take control, teach save, rpc, and replay', async () => {
  const { dir, cleanup } = hiveRoot();
  const extra = { clock: 1_000_000, ingested: [] };
  const fake = new FakeSandbox();
  const now = () => extra.clock;
  const svc = new ComputerService({
    hiveRoot: () => dir,
    provider: fake,
    ingestText: (text, opts) => { extra.ingested.push({ text, opts }); return { docId: 'doc-1' }; },
    now,
    replayGapMs: 0
  }, { loop: false });
  try {
    await svc.ensure('alpha');
    extra.clock = 2_000_000;
    await svc.ensure('beta');
    await svc.watch('alpha', true);
    const third = await svc.ensure('gamma');
    assert.equal(third.phase, 'running');
    assert.equal(fake.running.has('beta'), false);
    assert.equal(fake.running.has('alpha'), true);
    assert.equal(fake.running.has('gamma'), true);

    await svc.watch('gamma', true);
    const refused = await svc.ensure('delta');
    assert.equal(refused.phase, 'stopped');
    assert.match(refused.detail, /Two desktops/);

    await svc.watch('alpha', false);
    await svc.watch('gamma', false);
    extra.clock += desk.DESKTOP_IDLE_MS + 5;
    const stopped = await svc.tickIdle();
    assert.ok(stopped.includes('alpha'));
    assert.ok(stopped.includes('gamma'));
    assert.equal(fake.running.size, 0);

    await svc.ensure('oscar');
    await svc.ensure('oscar');
    assert.equal(fake.startCount, 4);
    const before = fake.startCount;
    await svc.ensure('oscar');
    assert.equal(fake.startCount, before);

    let blocked = '';
    fake.execImpl = async () => {
      const st = await svc.takeControl('oscar');
      blocked = st.takeControlBlock ?? '';
      return { code: 0, stdout: 'ok', stderr: '' };
    };
    const ran = await svc.handleRpc('oscar', { id: 'e1', op: 'exec', command: 'ls' });
    assert.equal(ran.ok, true);
    assert.match(blocked, /using the desktop/);

    fake.execImpl = async () => {
      await svc.handleRpc('oscar', { id: 'h1', op: 'handoff' });
      const st = await svc.takeControl('oscar');
      blocked = st.mode;
      return { code: 0, stdout: '', stderr: '' };
    };
    await svc.handleRpc('oscar', { id: 'e2', op: 'exec', command: 'pwd' });
    assert.equal(blocked, 'control');
    await svc.release('oscar');

    const owned = await svc.takeControl('oscar');
    assert.equal(owned.mode, 'control');
    const denied = await svc.handleRpc('oscar', { id: 'e3', op: 'exec', command: 'ls' });
    assert.equal(denied.ok, false);
    await svc.release('oscar');

    await svc.teachStart('oscar');
    const typed = await svc.input('oscar', { type: 'click', x: 12, y: 34 });
    assert.equal(typed.ok, true);
    const watched = await svc.release('oscar');
    assert.equal(watched.mode, 'watch');
    await svc.teachStart('oscar');
    await svc.input('oscar', { type: 'click', x: 8, y: 9 });
    const saved = await svc.teachStop('oscar', { title: 'Open mail', whenToUse: 'When the inbox is needed' });
    assert.equal(saved.ok, true);
    assert.equal(saved.docId, 'doc-1');
    const inbox = fs.readFileSync(path.join(dir, 'agents', 'oscar', 'memory', 'inbox.md'), 'utf8');
    assert.match(inbox, /Taught desktop skill "Open mail"/);
    assert.equal(extra.ingested.length, 1);
    assert.match(extra.ingested[0].opts.title, /Desktop skill: Open mail/);
    const skillPath = path.join(dir, 'skills', `${saved.skillId}.json`);
    assert.equal(fs.existsSync(skillPath), true);

    const replay = await svc.handleRpc('oscar', { id: 'r1', op: 'replay', skillId: saved.skillId });
    assert.equal(replay.ok, true);
    assert.ok(fake.inputs.some((args) => args.includes('click')));

    const inDir = path.join(dir, 'agents', 'amy', 'computer', 'rpc', 'in');
    fs.mkdirSync(inDir, { recursive: true });
    fs.writeFileSync(path.join(inDir, 'abc.json'), JSON.stringify({ id: 'abc', op: 'ensure' }));
    assert.equal(await svc.pollOnce(), 1);
    const out = JSON.parse(fs.readFileSync(path.join(dir, 'agents', 'amy', 'computer', 'rpc', 'out', 'abc.json'), 'utf8'));
    assert.equal(out.ok, true);
    fs.writeFileSync(path.join(inDir, 'abc.json'), JSON.stringify({ id: 'abc', op: 'exec', command: 'twice' }));
    const execs = fake.execs.length;
    assert.equal(await svc.pollOnce(), 0);
    assert.equal(fake.execs.length, execs);
  } finally {
    cleanup();
  }
});

test('teach still saves the skill when company knowledge fails', async () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const fake = new FakeSandbox();
    const svc = new ComputerService({
      hiveRoot: () => dir,
      provider: fake,
      ingestText: () => { throw new Error('knowledge down'); },
      now: () => Date.parse('2026-12-08T20:00:00.000Z'),
      replayGapMs: 0
    }, { loop: false });
    await svc.ensure('oscar');
    await svc.teachStart('oscar');
    const saved = await svc.teachStop('oscar', { title: 'Label mail', whenToUse: 'When a thread needs a label' });
    assert.equal(saved.ok, true);
    assert.equal(saved.docId, null);
    assert.match(saved.knowledgeError, /knowledge down/);
    assert.match(fs.readFileSync(path.join(dir, 'agents', 'oscar', 'memory', 'inbox.md'), 'utf8'), /Label mail/);
  } finally {
    cleanup();
  }
});

test('desktop defaults follow the job, and an explicit switch wins', () => {
  const { agentDesktopOn } = loadTs('src/shared/desktopAccess.ts');
  assert.equal(agentDesktopOn(undefined, { id: 'kelly' }), true);
  assert.equal(agentDesktopOn(undefined, { id: 'oscar' }), false);
  assert.equal(agentDesktopOn(undefined, { id: 'god' }), false);
  assert.equal(agentDesktopOn(undefined, { id: 'hire-1', character: 'kelly' }), true);
  assert.equal(agentDesktopOn(undefined, { id: 'hire-2', sourceCard: 'saas-consulting/nick' }), true);
  assert.equal(agentDesktopOn(false, { id: 'kelly' }), false);
  assert.equal(agentDesktopOn(true, { id: 'oscar' }), true);
});

test('spawn prompt tells the agent about its desktop when configured', async () => {
  const { HiveManager } = loadTs('src/main/hive.ts');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-prompt-'));
  try {
    const hive = new HiveManager(() => home);
    const promptOf = (inj) => inj.args[inj.args.indexOf('--append-system-prompt') + 1];
    const withDesk = await hive.ensureAgent(
      { id: 'oscar', name: 'Oscar', provider: 'claude', cwd: home },
      { businessFolder: home, computerDesktop: true, computerCliPath: '/App/computer.cjs', skillsCliPath: '/App/skills.cjs' }
    );
    const prompt = promptOf(withDesk);
    assert.match(prompt, /YOUR COMPUTER/);
    assert.match(prompt, /\/App\/computer\.cjs/);
    assert.match(prompt, /not their browser/);
    assert.match(prompt, /Read that image file/);
    assert.match(prompt, /These commands are your desktop only/);
    assert.match(prompt, /look-at-the-screen task/);
    assert.match(prompt, /A private desktop is separate from this rule/);
    assert.match(prompt, /Do not refuse it because a roster file never mentions a desktop/);
    assert.match(prompt, /SHARED SKILLS/);
    assert.match(prompt, /\/App\/skills\.cjs/);
    const plain = await hive.ensureAgent(
      { id: 'nina', name: 'Nina', provider: 'claude', cwd: home },
      { businessFolder: home }
    );
    assert.doesNotMatch(promptOf(plain), /YOUR COMPUTER/);
    const legacy = await hive.ensureAgent(
      { id: 'sam', name: 'Sam', provider: 'claude', cwd: home },
      { computerDesktop: true, computerCliPath: '/App/computer.cjs', skillsCliPath: '/App/skills.cjs' }
    );
    assert.match(promptOf(legacy), /YOUR COMPUTER/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('profile preview and center modal are wired', () => {
  const root = path.join(__dirname, '..');
  const profile = fs.readFileSync(path.join(root, 'src/renderer/src/components/ProfileTab.tsx'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/renderer/src/App.tsx'), 'utf8');
  const preview = fs.readFileSync(path.join(root, 'src/renderer/src/components/desktop/DesktopPreview.tsx'), 'utf8');
  const security = fs.readFileSync(path.join(root, 'docs/SECURITY.md'), 'utf8');
  assert.doesNotMatch(profile, /DesktopPreview/);
  assert.match(app, /<DesktopPreview agentId=\{agent\.id\} \/>/);
  assert.match(preview, /aria-expanded/);
  assert.match(preview, /textAlign: 'center'/);
  assert.match(app, /DesktopModal/);
  assert.match(security, /no published/);
  assert.match(security, /Micro Sandbox command channel/);
});

test('desktop startup logs only while the dev server is running', () => {
  const { desktopDevLog } = loadTs('src/main/computer/devLog.ts');
  const lines = [];
  const orig = console.log;
  const previous = process.env.ELECTRON_RENDERER_URL;
  console.log = (line) => { lines.push(line); };
  try {
    delete process.env.ELECTRON_RENDERER_URL;
    desktopDevLog('hidden');
    process.env.ELECTRON_RENDERER_URL = 'http://localhost:5173';
    desktopDevLog('visible');
  } finally {
    console.log = orig;
    if (previous === undefined) delete process.env.ELECTRON_RENDERER_URL;
    else process.env.ELECTRON_RENDERER_URL = previous;
  }
  assert.deepEqual(lines, ['[desktop] visible']);
});

test('desktops boot through Micro Sandbox', () => {
  const root = path.join(__dirname, '..');
  const index = fs.readFileSync(path.join(root, 'src/main/index.ts'), 'utf8');
  const provider = fs.readFileSync(path.join(root, 'src/main/computer/msbProvider.ts'), 'utf8');
  const rules = fs.readFileSync(path.join(root, 'src/shared/agentDesktop.ts'), 'utf8');
  assert.match(index, /new MicroSandbox\(\)/);
  assert.doesNotMatch(index, /new DockerSandbox\(\)/);
  assert.match(provider, /ensureRuntime/);
  assert.match(provider, /DESKTOP_GUEST_IMAGE/);
  assert.match(rules, /debian:trixie-slim/);
  assert.doesNotMatch(provider, /execFile\('docker'/);
});

function runNode(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
    child.on('error', reject);
  });
}

test('skills CLI lists and gets a playbook', async () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const id = 'sk-open-mail-1';
    fs.mkdirSync(path.join(dir, 'skills'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'skills', `${id}.json`), JSON.stringify({
      id, agentId: 'oscar', title: 'Open mail', whenToUse: 'When the inbox is needed',
      steps: ['Click at 1, 2'], actions: [], checks: ['done'], createdAt: '2026-12-08T00:00:00.000Z'
    }));
    const cli = path.join(__dirname, '..', 'resources', 'skills.cjs');
    const listed = await runNode([cli, 'list'], { HIVE_ROOT: dir });
    assert.equal(listed.code, 0);
    assert.match(listed.stdout, /Open mail/);
    const got = await runNode([cli, 'get', id], { HIVE_ROOT: dir });
    assert.equal(got.code, 0);
    assert.match(got.stdout, /computer replay sk-open-mail-1/);
  } finally {
    cleanup();
  }
});

test('computer CLI round-trips a file request', async () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const cli = path.join(__dirname, '..', 'resources', 'computer.cjs');
    const pending = runNode([cli, 'status'], { HIVE_ROOT: dir, AGENT_ID: 'amy', COMPUTER_RPC_TIMEOUT_MS: '4000' });
    const inDir = path.join(dir, 'agents', 'amy', 'computer', 'rpc', 'in');
    let file = '';
    for (let i = 0; i < 40 && file.length === 0; i += 1) {
      if (fs.existsSync(inDir)) {
        const names = fs.readdirSync(inDir).filter((name) => name.endsWith('.json') && !name.includes('.tmp'));
        if (names.length > 0) file = names[0];
      }
      if (file.length === 0) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(file);
    const req = JSON.parse(fs.readFileSync(path.join(inDir, file), 'utf8'));
    assert.equal(req.op, 'status');
    const outDir = path.join(dir, 'agents', 'amy', 'computer', 'rpc', 'out');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${req.id}.json`), JSON.stringify({
      id: req.id, ok: true, code: 0, detail: 'running: Desktop is running.', stdout: '', stderr: ''
    }));
    const result = await pending;
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Desktop is running/);
  } finally {
    cleanup();
  }
});
