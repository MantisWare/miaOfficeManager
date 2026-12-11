'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const grade = loadTs('src/shared/hybridGrade.ts');
const catalog = loadTs('src/shared/localCatalog.ts');
const chat = loadTs('src/shared/localChat.ts');
const control = loadTs('src/shared/localControl.ts');
const desk = loadTs('src/shared/localDesk.ts');
const tiers = loadTs('src/shared/modelTiers.ts');
const { engineDefaultModel } = loadTs('src/renderer/src/store/config.ts');

const GiB = 1024 * 1024 * 1024;

test('workers use Sonnet or Haiku, not the office Opus', () => {
  assert.equal(tiers.workerModelForRole('bookkeeper'), tiers.MODEL_WORKER);
  assert.equal(tiers.workerModelForRole('triage'), tiers.MODEL_HELPER);
  assert.equal(engineDefaultModel({ defaultModel: 'claude-opus-4-8' }, 'claude'), tiers.MODEL_WORKER);
  assert.equal(engineDefaultModel({ officeDefaultShared: true, godProvider: 'claude', defaultModel: 'claude-opus-4-8' }, 'claude'), 'claude-opus-4-8');
  assert.equal(engineDefaultModel({ defaultModel: 'claude-opus-4-8' }, 'claude', { role: 'triage clerk' }), tiers.MODEL_HELPER);
  assert.equal(tiers.uncoupleWorkerModel('claude-opus-4-8', false, 'claude-opus-4-8', tiers.MODEL_WORKER), tiers.MODEL_WORKER);
  assert.equal(tiers.uncoupleWorkerModel('claude-opus-4-8', true, 'claude-opus-4-8', tiers.MODEL_WORKER), 'claude-opus-4-8');
  assert.equal(tiers.uncoupleWorkerModel('claude-sonnet-4-6', false, 'claude-opus-4-8', tiers.MODEL_WORKER), 'claude-sonnet-4-6');
  assert.equal(tiers.uncoupleWorkerModel('claude-opus-4-8', false, 'claude-opus-4-8', tiers.MODEL_WORKER, 'claude-opus-4-8'), 'claude-opus-4-8');
  const settings = require('fs').readFileSync(require('path').join(__dirname, '..', 'src/renderer/src/components/SettingsModal.tsx'), 'utf8');
  assert.match(settings, /officeDefaultShared: true/);
  assert.match(settings, /onMakeDefault=\{makeOfficeDefault\}/);
});

test('only text-and-vision models are offered, and the suggestion follows free memory', () => {
  assert.equal(catalog.weightKind('darwin', 'arm64'), 'mlx');
  assert.equal(catalog.weightKind('darwin', 'x64'), 'gguf');
  assert.equal(catalog.weightKind('win32', 'x64'), 'gguf');
  assert.equal(catalog.offerRepo(catalog.VISION_OFFERS[0], 'mlx'), 'mlx-community/Qwen3.5-0.8B-MLX-4bit');
  assert.deepEqual([...catalog.ggufFiles(catalog.VISION_OFFERS[0])], [
    'Qwen3.5-0.8B-Q4_K_M.gguf',
    'mmproj-Qwen3.5-0.8B-BF16.gguf'
  ]);
  assert.equal(catalog.ggufFiles(catalog.visionOffer('qwen4-35a3b')).length, 4);
  assert.match(catalog.engineArchive('mlx', 'darwin', 'arm64').url, /uv-aarch64-apple-darwin/);
  assert.match(catalog.engineArchive('gguf', 'win32', 'x64').url, /win-vulkan-x64/);
  assert.equal(catalog.engineArchive('gguf', 'darwin', 'arm64'), null);
  assert.equal(catalog.suggestVisionModel(1 * GiB).id, 'qwen35-0.8b');
  assert.equal(catalog.suggestVisionModel(2 * GiB).id, 'qwen35-0.8b');
  assert.equal(catalog.suggestVisionModel(9 * GiB).id, 'qwen35-4b');
  assert.equal(catalog.suggestVisionModel(16 * GiB).id, 'qwen35-9b');
  assert.equal(catalog.suggestVisionModel(32 * GiB).id, 'qwen38-27b');
  assert.equal(catalog.suggestVisionModel(40 * GiB).id, 'qwen4-35a3b');
  assert.equal(catalog.chooseLocalModel(2 * GiB, ['qwen35-4b']), null);
  assert.equal(catalog.chooseLocalModel(9 * GiB, ['qwen3:0.6b']), null);
  assert.deepEqual(catalog.chooseLocalModel(9 * GiB, ['qwen35-4b', 'qwen35-9b']), { id: 'qwen35-4b', vision: true });
  assert.deepEqual(catalog.chooseLocalModel(16 * GiB, ['qwen35-4b', 'qwen35-9b']), { id: 'qwen35-9b', vision: true });
  assert.deepEqual(catalog.chooseLocalModel(40 * GiB, ['qwen35-4b', 'qwen35-9b'], 'qwen35-4b'), { id: 'qwen35-4b', vision: true });
  assert.equal(catalog.chooseLocalModel(16 * GiB, ['qwen35-9b'], 'qwen4-35a3b'), null);
  assert.equal(catalog.filesReady([{ name: 'a', size: 2 }], [{ name: 'a', size: 3 }]), false);
  assert.equal(catalog.filesReady([{ name: 'a', size: 3 }], [{ name: 'a', size: 3 }]), true);
  assert.equal(catalog.resumeRange(0), null);
  assert.equal(catalog.resumeRange(12), 'bytes=12-');
  assert.equal(catalog.pullPercent(0, 0), null);
  assert.equal(catalog.pullPercent(0, 10), 0);
  assert.equal(catalog.pullPercent(5, 10), 50);
  assert.equal(catalog.pullPercent(15, 10), 100);
  const mlx = catalog.serverLaunch('mlx', { port: 9, bin: 'mlx', weightsDir: '/w', gguf: '', mmproj: '' });
  const llama = catalog.serverLaunch('gguf', { port: 9, bin: 'llama-server', weightsDir: '/w', gguf: '/m.gguf', mmproj: '/mm.gguf' });
  assert.equal(mlx.args.includes('127.0.0.1'), true);
  assert.equal(mlx.args.includes('11434'), false);
  assert.equal(llama.args.includes('--mmproj'), true);
  assert.equal(llama.args.includes('11434'), false);
});

test('the footer pauses without killing, and stop or quit kills', () => {
  assert.equal(control.localPhase({ mode: 'auto', hold: 'run', starting: false, alive: false, installed: true }), 'ready');
  assert.deepEqual(control.localActions('ready', true), ['start']);
  assert.equal(control.localPhase({ mode: 'auto', hold: 'paused', starting: false, alive: true, installed: true }), 'paused');
  assert.equal(control.localReady('paused'), false);
  assert.deepEqual(control.applyLocalAction('pause'), { hold: 'paused', kill: false, start: false });
  assert.deepEqual(control.applyLocalAction('stop'), { hold: 'stopped', kill: true, start: false });
  assert.deepEqual(control.applyLocalAction('restart'), { hold: 'run', kill: true, start: true });
  assert.deepEqual(control.applyLocalAction('shutdown'), { hold: 'run', kill: true, start: false });
  assert.deepEqual(control.localActions('off', true), []);
  assert.equal(control.localPhase({ mode: 'off', hold: 'run', starting: false, alive: true, installed: true }), 'off');
  assert.deepEqual(control.localActions('running', true), ['pause', 'stop', 'restart']);
  assert.deepEqual(control.localActions('stopped', true), ['start']);
  assert.deepEqual(control.localActions('stopped', false), []);
  assert.equal(control.shouldBootLocal({ mode: 'off', engineReady: true, selectedId: 'qwen35-9b', installed: ['qwen35-9b'] }), false);
  assert.equal(control.shouldBootLocal({ mode: 'auto', engineReady: false, selectedId: 'qwen35-9b', installed: ['qwen35-9b'] }), true);
  assert.equal(control.shouldBootLocal({ mode: 'auto', engineReady: true, selectedId: null, installed: ['qwen35-9b'] }), true);
  assert.equal(control.shouldBootLocal({ mode: 'auto', engineReady: true, selectedId: 'qwen35-9b', installed: ['qwen35-4b'] }), true);
  assert.equal(control.shouldBootLocal({ mode: 'auto', engineReady: true, selectedId: null, installed: [] }), false);
  assert.equal(control.shouldBootLocal({ mode: 'on', engineReady: true, selectedId: 'qwen35-9b', installed: ['qwen35-4b', 'qwen35-9b'] }), true);
  const body = JSON.parse(chat.openAiChatBody('local', [{ role: 'user', content: 'look', images: ['aaaa'] }], 20));
  assert.equal(body.messages[0].content[1].type, 'image_url');
  assert.equal(chat.chatPath(), '/v1/chat/completions');
  assert.equal(chat.startupStillLoading(null), true);
  assert.equal(chat.startupStillLoading(503), true);
  assert.equal(chat.startupStillLoading(200), false);
  assert.equal(chat.startupStillLoading(400), false);
});

test('Ollama chat disables thinking and only a finished answer counts', () => {
  const body = JSON.parse(chat.ollamaChatBody('qwen3:0.6b', [{ role: 'user', content: 'ping' }], 40));
  assert.equal(body.think, false);
  assert.equal(body.stream, false);
  assert.equal(chat.readChatText({ done: false, message: { content: 'Pong' } }, 'ollama'), '');
  assert.equal(chat.readChatText({ done: true, message: { content: 'Pong.' } }, 'ollama'), 'Pong.');
  assert.equal(chat.readChatText({ choices: [{ message: { content: 'ok' } }] }, 'openai'), 'ok');
  assert.equal(chat.readChatUsage({ usage: { completion_tokens: 12 } }), 12);
  assert.equal(chat.readChatUsage({ choices: [] }), null);
  assert.equal(chat.readChatUsage({ usage: { completion_tokens: 0 } }), null);
  assert.equal(chat.readGenerationSpeed({ timings: { predicted_per_second: 18.4 }, usage: { completion_tokens: 4 } }).perSecond, 18.4);
  assert.equal(chat.readGenerationSpeed({ usage: { output_tokens: 3 } }).tokens, 3);
  assert.equal(chat.readGenerationSpeed({}).perSecond, null);
});

test('simple inbox mail can be answered locally; mail, Mia, and long work cannot', () => {
  const note = { id: 'm1', act: 'inform', subject: 'Hours', body: 'We open at 9.' };
  assert.equal(grade.gradeBatch({ isGod: false, ready: true, vision: false, messages: [note] }).ok, true);
  assert.equal(grade.gradeBatch({ isGod: true, ready: true, vision: false, messages: [note] }).reason, 'mia');
  assert.equal(grade.gradeBatch({ isGod: false, ready: false, vision: false, messages: [note] }).reason, 'local-not-ready');
  assert.equal(grade.gradeBatch({ isGod: false, ready: true, vision: false, messages: [{ ...note, act: 'request', body: 'Please send the invoice.' }] }).ok, false);
  assert.equal(grade.gradeBatch({ isGod: false, ready: true, vision: false, messages: [{ ...note, body: 'x'.repeat(1300) }] }).reason, 'long');
  assert.equal(grade.gradeBatch({
    isGod: false, ready: true, vision: false,
    messages: [{ ...note, body: 'A new file landed in the shared folder.' }]
  }).reason, 'side-effect');
});

test('a valid local reply is handled and a bad one falls back, without nudging on busy', async () => {
  const messages = [{ id: 'm1', act: 'query', subject: 'Hours', body: 'When do we open?' }];
  const good = await desk.settleLocalInbox({
    isGod: false, ready: true, vision: false, busy: false, messages,
    complete: async () => '{"replies":[{"to":"mia","act":"inform","subject":"Hours","body":"We open at 9."}]}'
  });
  assert.equal(good.verdict, 'handled');
  assert.equal(good.replies[0].to, 'mia');
  const bad = await desk.settleLocalInbox({
    isGod: false, ready: true, vision: false, busy: false, messages,
    complete: async () => 'not json'
  });
  assert.equal(bad.verdict, 'cloud');
  assert.equal(bad.reason, 'bad-json');
  const busy = await desk.settleLocalInbox({
    isGod: false, ready: true, vision: false, busy: true, messages,
    complete: async () => { throw new Error('should not run'); }
  });
  assert.equal(busy.verdict, 'busy');
});

test('an empty reply is only accepted when nobody is waiting', () => {
  const replies = grade.parseLocalReplies('{"replies":[]}');
  assert.deepEqual(replies, []);
  assert.equal(grade.repliesFit([{ act: 'inform', requiresReply: false }], replies), true);
  assert.equal(grade.repliesFit([{ act: 'query', requiresReply: true }], replies), false);
  assert.equal(grade.parseLocalReplies('{"replies":[{"to":"mia","act":"request","subject":"x","body":"y"}]}'), null);
  const one = grade.parseLocalReplies('{"replies":[{"to":"mia","act":"inform","subject":"a","body":"b"}]}');
  assert.equal(grade.repliesFit([
    { act: 'query', requiresReply: true },
    { act: 'query', requiresReply: true }
  ], one), false);
  assert.equal(grade.repliesFit([{ act: 'query', requiresReply: true }], one), true);
});

test('a rejected local helper answer is local-cloud, not a local win', async () => {
  const route = loadTs('src/main/localRoute.ts');
  const hidden = loadTs('src/main/hiddenModel.ts');
  const samples = [];
  route.enableLocalRouter();
  route.setRouteRecorder((s) => samples.push(s));
  // Without a running sidecar, tryLocalHidden notes cloud and returns null.
  const miss = await route.tryLocalHidden('ping', { accept: () => false });
  assert.equal(miss, null);
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/hiddenModel.ts'), 'utf8');
  assert.match(src, /accept:\s*acceptLocal/);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/standingCheck.ts'), 'utf8'), /acceptLocal:/);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/hireCheck.ts'), 'utf8'), /acceptLocal:/);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/workStyleConvert.ts'), 'utf8'), /acceptLocal:/);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/memoryTidy.ts'), 'utf8'), /tidyOpsPresent/);
  const index = require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/index.ts'), 'utf8');
  assert.match(index, /parseCompare\(extractJson\(text\)\)/);
  assert.match(index, /parsed\.change|parsed\.why/);
  assert.match(index, /subtitle[\s\S]*about[\s\S]*why/);
  const runtime = require('fs').readFileSync(require('path').join(__dirname, '..', 'src/main/localRuntime.ts'), 'utf8');
  assert.match(runtime, /skipNextStart/);
  assert.match(runtime, /if \(next\.start\) skipNextStart = false/);
  void hidden;
});

test('run-compare accept needs a real change or why, not an empty changes list', () => {
  const compare = loadTs('src/shared/runCompare.ts');
  assert.equal(compare.parseCompare({ changes: [] }), null);
  assert.deepEqual(compare.parseCompare({ changes: [], why: 'same' }), { change: '', why: 'same' });
  assert.deepEqual(compare.parseCompare({ changes: ['fix the focus'], why: 'it helped' }), {
    change: 'fix the focus',
    why: 'it helped'
  });
});
