'use strict';

/**
 * GPT and OpenRouter share the Codex CLI. OpenRouter is a per-agent config
 * and one office key on the process, never a ChatGPT login and never a key
 * in a file. Codex tool names go through the same mail, web and folder gates.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FAKE_HOME = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-codex-home-')));
process.env.HOME = FAKE_HOME;
process.env.USERPROFILE = FAKE_HOME;
process.on('exit', () => fs.rmSync(FAKE_HOME, { recursive: true, force: true }));

const loadTs = require('./load-ts.cjs');

const office = loadTs('src/shared/codexOffice.ts');
const { HiveManager } = loadTs('src/main/hive.ts');
const { HookServer } = loadTs('src/main/hooks.ts');
const { nextTier } = loadTs('src/shared/teamAdvice.ts');
const { buildSpawnCommand, modelsForProvider, officeEngine, engineDefaultModel } = loadTs('src/renderer/src/store/config.ts');
const { bridgeOf, providerPreset } = loadTs('src/shared/agentProvider.ts');
const { WEB_TOOLS, webAccess } = loadTs('src/shared/webAccess.ts');
const { eraseMemoryTargets, codexLocalHistory, exposedCodexHistory } = loadTs('src/main/memoryReset.ts');
const catalog = require('../src/shared/modelCatalog.json');
const published = require('../docs/model-catalog.json');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const SECRET = 'sk-chatgpt-should-not-leak';

test('GLM 5.3 Flash is the OpenRouter default, and a slug the list does not have has no tier', () => {
  const flash = catalog.providers.openrouter.find((m) => m.id === 'z-ai/glm-5.3-flashx');
  assert.equal(flash?.label, 'GLM 5.3 Flash');
  assert.equal(flash?.tier, 'middle');
  assert.ok(catalog.providers.openrouter.some((m) => m.id === 'z-ai/glm-5.3'));
  assert.deepEqual(published.providers.openrouter, catalog.providers.openrouter);
  assert.equal(providerPreset('codex').recommendedOrchestratorModel, 'gpt-6-astra');
  assert.equal(providerPreset('openrouter').recommendedOrchestratorModel, 'z-ai/glm-5.3-flashx');
  assert.ok(catalog.providers.codex.some((m) => m.id === 'gpt-6-astra'));
  const ladder = catalog.providers.openrouter.filter((m) => m.id).map((m) => ({ provider: 'openrouter', id: m.id, tier: m.tier }));
  assert.equal(nextTier(ladder, 'openrouter', 'not/in-the-list', -1), null);
  assert.equal(nextTier(ladder, 'openrouter', 'z-ai/glm-5.3', -1)?.tier, 'middle');
  assert.equal(
    buildSpawnCommand({ autoMode: true, defaultCommand: 'claude' }, 'z-ai/glm-5.3-flashx', 'openrouter'),
    'codex --model z-ai/glm-5.3-flashx -a never -s workspace-write'
  );
  assert.equal(officeEngine({ godProvider: 'openrouter', defaultCommand: 'claude' }), 'openrouter');
  assert.equal(engineDefaultModel({}, 'openrouter'), 'z-ai/glm-5.3-flashx');
  assert.equal(modelsForProvider('openrouter').some((m) => m.id === 'vendor/new-model'), false);
});

test('a custom OpenRouter slug rejects empty text, spaces and newlines, and does not have to contain a slash', () => {
  assert.equal(office.openRouterSlugOk('moonshotai/kimi-k3'), true);
  assert.equal(office.openRouterSlugOk('glm'), true);
  assert.equal(office.openRouterSlugOk(''), false);
  assert.equal(office.openRouterSlugOk(' z-ai/glm-5.3'), false);
  assert.equal(office.openRouterSlugOk('z-ai/glm 5.3'), false);
  assert.equal(office.openRouterSlugOk('z-ai/glm-5.3\n'), false);
  assert.equal(office.openRouterSlugOk('a'.repeat(121)), false);
});

test('extra workspace roots stay in the sandbox table with the network off', () => {
  const toml = office.withWritableRoots(office.withNetworkOff(''), ['/hive/agents/mia', '/hive']);
  assert.match(toml, /\[sandbox_workspace_write\]/);
  assert.match(toml, /network_access = false/);
  assert.match(toml, /writable_roots = \["\/hive\/agents\/mia","\/hive"\]/);
  const again = office.withWritableRoots(toml, ['/hive/lounge']);
  assert.equal((again.match(/writable_roots/g) ?? []).length, 1);
  assert.match(again, /"\/hive\/agents\/mia"/);
  assert.match(again, /"\/hive\/lounge"/);
  assert.match(again, /network_access = false/);
  assert.equal(office.withWritableRoots(again, []), again);
});

test('OpenRouter config names the provider and never the key, and the sandbox network stays off', () => {
  const key = 'sk-or-office-key-value';
  const toml = office.withOpenRouterProvider(office.withNetworkOff('model_provider = "openai"\nnetwork_access = true\n'));
  assert.match(toml, /model_provider = "openrouter"/);
  assert.match(toml, /base_url = "https:\/\/openrouter\.ai\/api\/v1"/);
  assert.match(toml, /env_key = "OPENROUTER_API_KEY"/);
  assert.match(toml, /wire_api = "responses"/);
  assert.match(toml, /network_access = false/);
  assert.equal((toml.match(/OPENROUTER_API_KEY/g) ?? []).length, 1);
  assert.equal(toml.includes(key), false);
  assert.equal(toml.includes('model_provider = "openai"'), false);
  assert.deepEqual(office.openRouterProcessEnv(key), { OPENROUTER_API_KEY: key });
  assert.deepEqual(office.openRouterProcessEnv(undefined), {});
  assert.ok(office.openRouterConfigArgs().includes('model_providers.openrouter.wire_api="responses"'));
});

test('Codex MCP tables carry the same servers, and an HTTP bearer stays an env var', () => {
  const token = 'broker-token-not-for-toml-http';
  const servers = office.codexMcpFrom({
    'md-mail': { command: 'node', args: ['mail.js'], env: { MD_BROKER_TOKEN: 'stdio-token', MD_BROKER_URL: 'http://127.0.0.1:9' } },
    slack: { type: 'http', url: 'http://127.0.0.1:9/mcp/slack', headers: { Authorization: `Bearer ${token}` } }
  });
  const toml = office.withCodexMcp(office.withOpenRouterProvider(''), servers);
  assert.match(toml, /\[mcp_servers\."md-mail"\]/);
  assert.match(toml, /command = "node"/);
  assert.match(toml, /MD_BROKER_TOKEN = "stdio-token"/);
  assert.match(toml, /\[mcp_servers\."slack"\]/);
  assert.match(toml, /url = "http:\/\/127\.0\.0\.1:9\/mcp\/slack"/);
  assert.match(toml, /bearer_token_env_var = "MD_BROKER_TOKEN"/);
  assert.equal(toml.includes(token), false);
  assert.equal(toml.includes('Authorization'), false);
  assert.equal(office.withCodexMcp(toml, []).includes('mcp_servers'), false);
  assert.equal(office.codexMcpName('mcp_tool_call', { server: 'md-mail', tool: 'send' }), 'mcp__md-mail__send');
  assert.equal(office.codexMcpName('mcp_tool_call', { server: 'a__b', tool: 'send' }), null);
});

test('apply_patch paths are edits, a patch with no file is refused, and web_search is a web tool', () => {
  const file = path.join('/biz', 'Pam', 'notes.txt');
  assert.deepEqual(
    office.codexFolderCalls('apply_patch', { patch: `*** Update File: ${file}\n` }, { reads: new Set(), writes: new Set() }),
    [{ tool: 'Edit', input: { file_path: file } }]
  );
  assert.equal(office.codexFolderCalls('apply_patch', { patch: 'no file line\n' }, { reads: new Set(), writes: new Set() }), 'unchecked');
  assert.equal(office.codexFolderCalls('shell', { command: 'cat /etc/passwd' }, { reads: new Set(), writes: new Set() }), null);
  assert.equal(WEB_TOOLS.has('web_search'), true);
  assert.equal(webAccess(false, true, 'web_search').ok, false);
  assert.equal(webAccess(true, true, 'web_search').ok, true);
});

test('OpenRouter does not link ChatGPT auth, and GPT still does', async (t) => {
  assert.equal(os.homedir(), FAKE_HOME, 'this test must not write the real home');
  const user = path.join(FAKE_HOME, '.codex');
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(path.join(user, 'auth.json'), `{"token":"${SECRET}"}\n`);
  fs.writeFileSync(path.join(user, 'config.toml'), 'model_provider = "openai"\nnetwork_access = true\n');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'md-codex-agent-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const hive = new HiveManager(() => path.join(base, 'home'));
  const business = path.join(base, 'biz');
  fs.mkdirSync(business, { recursive: true });
  const gpt = await hive.ensureAgent({ id: 'gpt1', name: 'Gpt', provider: 'codex', cwd: business });
  const router = await hive.ensureAgent({ id: 'or1', name: 'Router', provider: 'openrouter', cwd: business });
  const gptConfig = fs.readFileSync(path.join(gpt.env.CODEX_HOME, 'config.toml'), 'utf8');
  const routerConfig = fs.readFileSync(path.join(router.env.CODEX_HOME, 'config.toml'), 'utf8');
  assert.equal(fs.existsSync(path.join(gpt.env.CODEX_HOME, 'auth.json')), true);
  assert.equal(fs.existsSync(path.join(router.env.CODEX_HOME, 'auth.json')), false);
  assert.match(gptConfig, /model_provider = "openai"/);
  assert.match(routerConfig, /model_provider = "openrouter"/);
  assert.equal(routerConfig.includes(SECRET), false);
  assert.equal(routerConfig.includes('model_provider = "openai"'), false);
  assert.match(routerConfig, /network_access = false/);
  assert.equal(bridgeOf('openrouter')?.shim, bridgeOf('codex')?.shim);
});

test('a Codex member cannot read another folder, write outside, or call a connector it was not given', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'md-codex-wall-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const home = path.join(base, 'home');
  const business = path.join(base, 'biz');
  const pam = path.join(business, 'Pam');
  const kelly = path.join(business, 'Kelly');
  fs.mkdirSync(pam, { recursive: true });
  fs.mkdirSync(kelly, { recursive: true });
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'pam', name: 'Pam', provider: 'openrouter', cwd: pam });
  await hive.ensureAgent({ id: 'kelly', name: 'Kelly', provider: 'codex', cwd: kelly });
  const hook = new HookServer(hive, () => null, () => ({
    harnessHome: home,
    businessFolder: business,
    agentCapabilities: {}
  }));
  const call = (tool_name, tool_input) => hook.handle({
    agent_id: 'pam', session_id: 's1', hook_event_name: 'PreToolUse', tool_name, tool_input, cwd: pam
  });
  const decision = async (tool_name, tool_input) => (await call(tool_name, tool_input))?.hookSpecificOutput?.permissionDecision;
  const patch = (file) => ({ patch: `*** Update File: ${file}\n` });
  assert.equal(await decision('apply_patch', patch(path.join(kelly, 'notes.txt'))), 'deny');
  assert.equal(await decision('apply_patch', patch(path.join(base, 'outside.txt'))), 'deny');
  assert.equal(await decision('apply_patch', patch(path.join(home, 'private', 'mail-token'))), 'deny');
  assert.equal(await decision('apply_patch', { patch: 'not a file\n' }), 'deny');
  assert.notEqual(await decision('apply_patch', patch(path.join(pam, 'own.txt'))), 'deny');
  assert.equal(await decision('web_search', {}), 'deny');
  assert.equal(await decision('mcp_tool_call', { server: 'slack', tool: 'post', arguments: {} }), 'deny');
  const mail = await call('mcp_tool_call', { server: 'md-mail', tool: 'send', arguments: { to: 'a@b.com' } });
  assert.equal(mail?.hookSpecificOutput?.permissionDecision, 'deny');
});

test('a memory reset removes Codex history and leaves the login and the office key store alone', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'md-codex-memory-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const hiveRoot = path.join(base, 'hive');
  const userCodex = path.join(base, 'user-codex');
  const agent = path.join(hiveRoot, 'agents', 'pam', '.codex');
  const scan = path.join(userCodex, 'sessions', 'munder-difflin');
  const moved = path.join(scan, 'pam');
  const outside = path.join(base, 'elsewhere');
  fs.mkdirSync(path.join(agent), { recursive: true });
  fs.mkdirSync(moved, { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(agent, 'auth.json'), `{"token":"${SECRET}"}\n`);
  fs.writeFileSync(path.join(agent, 'config.toml'), 'model_provider = "openrouter"\n');
  fs.writeFileSync(path.join(agent, 'state_5.sqlite'), 'sessions');
  fs.writeFileSync(path.join(moved, 'rollout.jsonl'), 'history');
  fs.writeFileSync(path.join(outside, 'keep.txt'), 'keep');
  fs.symlinkSync(moved, path.join(agent, 'sessions'));
  fs.mkdirSync(path.join(hiveRoot, 'agents', 'dwight', '.codex'), { recursive: true });
  fs.symlinkSync(outside, path.join(hiveRoot, 'agents', 'dwight', '.codex', 'sessions'));
  const exposed = exposedCodexHistory(hiveRoot, userCodex);
  assert.ok(exposed.targets.includes(fs.realpathSync(moved)));
  assert.equal(exposed.targets.some((p) => p.includes('elsewhere')), false);
  assert.equal(office.CODEX_LOCAL_HISTORY.includes('auth.json'), false);
  const targets = [...codexLocalHistory(hiveRoot, ['pam', 'dwight']), ...exposed.targets];
  const result = eraseMemoryTargets(targets, [hiveRoot, ...exposed.roots]);
  assert.equal(result.failed.length, 0);
  assert.equal(fs.existsSync(path.join(agent, 'auth.json')), true);
  assert.equal(fs.existsSync(path.join(agent, 'config.toml')), true);
  assert.equal(fs.existsSync(path.join(agent, 'state_5.sqlite')), false);
  assert.equal(fs.existsSync(moved), false);
  assert.equal(fs.existsSync(path.join(outside, 'keep.txt')), true);
});

test('spawn reads the office key into the environment and does not start Codex Remote for OpenRouter', () => {
  const main = read('src/main/index.ts');
  assert.match(main, /integrations\.getSecret\(OPENROUTER_SECRET\)/);
  assert.match(main, /openRouterProcessEnv\(key\)/);
  assert.match(main, /setSecret\(OPENROUTER_SECRET, key\)/);
  assert.match(main, /if \(provider === 'codex' && opts\.hive\?\.id\)/);
  assert.doesNotMatch(main.slice(main.indexOf("if (p === 'openrouter')"), main.indexOf("if (p === 'openrouter')") + 400), /checkAnthropicKey/);
  const save = main.slice(main.indexOf('engineSetup:saveOpenRouterKey'), main.indexOf("The team's Claude sign in changed"));
  assert.doesNotMatch(save, /checkAnthropicKey|writeConfig\(\{ claudeAuth/);
  assert.match(main, /codexLocalHistory\(hiveRoot, memberIds\)/);
  assert.match(main, /exposedCodexHistory\(hiveRoot, join\(homedir\(\), '\.codex'\)\)/);
  assert.match(main, /eraseMemoryTargets\(resetTargets, \[hiveRoot, claudeProjectsRoot\(\), \.\.\.codexHistory\.roots\]\)/);
  assert.match(read('src/main/hooks.ts'), /officeToolView\(raw\)/);
  assert.match(main, /function clearCodexMcp/);
  assert.match(main, /hive\.writeCodexMcp\(home, \[\]\)/);
  assert.match(read('src/renderer/src/components/AddAgentModal.tsx'), /<ModelChoice/);
  assert.match(read('src/renderer/src/components/EditAgentModal.tsx'), /<ModelChoice/);
  assert.match(read('src/renderer/src/components/EngineAccounts.tsx'), /<OpenRouterKeyForm/);
  assert.match(read('src/main/index.ts'), /engineSetup:codexSignIn/);
  assert.match(read('src/renderer/src/components/GetMiaReady.tsx'), /provider === 'openrouter' \|\| s\?\.openRouter/);
});
