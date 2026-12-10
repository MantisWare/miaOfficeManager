'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const shared = loadTs('src/shared/providerModels.ts');
const main = loadTs('src/main/accountModels.ts');

test('Anthropic and Codex model lists keep only real rows', () => {
  const page = shared.readAnthropicModelPage({
    data: [
      { id: 'claude-opus', display_name: 'Claude Opus' },
      { id: '  ', display_name: 'Blank' },
      { id: 'claude opus', display_name: 'Spaced' },
      { id: 'claude-sonnet' }
    ],
    has_more: true,
    last_id: 'claude-sonnet'
  });
  assert.deepEqual(page.models, [
    { id: 'claude-opus', label: 'Claude Opus' },
    { id: 'claude-sonnet', label: 'claude-sonnet' }
  ]);
  assert.equal(page.hasMore, true);
  assert.equal(page.lastId, 'claude-sonnet');
  assert.deepEqual(shared.readCodexModels({
    models: [
      { slug: 'gpt-6-astra', display_name: 'GPT-6-Astra', visibility: 'list' },
      { slug: 'hidden', display_name: 'Hidden', visibility: 'hide' },
      { slug: 'gpt 6', display_name: 'Bad', visibility: 'list' }
    ]
  }), [{ id: 'gpt-6-astra', label: 'GPT-6-Astra' }]);
  assert.equal(shared.readClaudeOauthToken({ claudeAiOauth: { accessToken: 'sk-ant-oat01-example-token' } }), 'sk-ant-oat01-example-token');
  assert.equal(shared.readClaudeOauthToken({ claudeAiOauth: { accessToken: 'short' } }), null);
});

test('Anthropic pages are followed until the list ends', async () => {
  const seen = [];
  const fetchFn = async (url) => {
    seen.push(url);
    if (!url.includes('after_id=')) {
      return { ok: true, json: async () => ({ data: [{ id: 'claude-a', display_name: 'A' }], has_more: true, last_id: 'claude-a' }) };
    }
    return { ok: true, json: async () => ({ data: [{ id: 'claude-b', display_name: 'B' }], has_more: false, last_id: 'claude-b' }) };
  };
  const models = await main.listAnthropicModels('sk-ant-api-example-token-value', 'apiKey', fetchFn);
  assert.equal(seen.length, 2);
  assert.match(seen[1], /after_id=claude-a/);
  assert.deepEqual(models.map((m) => m.id), ['claude-a', 'claude-b']);
});

test('the account modal waits for sign in and asks the provider for models', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/renderer/src/components/EngineAccounts.tsx'), 'utf8');
  const search = fs.readFileSync(path.resolve(__dirname, '../src/renderer/src/components/ModelChoice.tsx'), 'utf8');
  assert.match(src, /connected\[provider\] \? \(/);
  assert.equal(main.claudeCanListModels({ apiKeyMethod: true, hasKey: false, oauth: true, gateway: true, cliSignedIn: true }), false);
  assert.equal(main.claudeCanListModels({ apiKeyMethod: false, hasKey: false, oauth: false, gateway: false, cliSignedIn: false }), false);
  assert.equal(main.claudeCanListModels({ apiKeyMethod: false, hasKey: false, oauth: false, gateway: false, cliSignedIn: true }), true);
  assert.equal(main.claudeCanListModels({ apiKeyMethod: false, hasKey: false, oauth: true, gateway: false, cliSignedIn: false }), true);
  assert.equal(main.claudeCanListModels({ apiKeyMethod: false, hasKey: false, oauth: false, gateway: true, cliSignedIn: false }), true);
  assert.equal(main.claudeCanListModels({ apiKeyMethod: true, hasKey: true, oauth: false, gateway: false, cliSignedIn: false }), true);
  assert.match(src, /engineSetupUseCliAccount/);
  assert.match(src, /ORDER\.filter\(\(id\) => signedIn\[id\]\)/);
  assert.match(src, /engineSetupRemoveAccount\(provider\)/);
  assert.match(src, /accountModels\(provider\)/);
  assert.doesNotMatch(src, /modelsForProvider\(provider\)\.map/);
  assert.match(search, /settings\.accounts\.refreshModels/);
});

test('Claude settings name the models, and a gateway that will not list still keeps them', async () => {
  const account = shared.readClaudeSettingsAccount({
    env: {
      ANTHROPIC_BASE_URL: 'https://example.snowflakecomputing.com/api/v2/cortex',
      ANTHROPIC_AUTH_TOKEN: 'this-is-a-long-enough-token-value',
      ANTHROPIC_DEFAULT_OPUS_MODEL: 'claude-opus-4-8',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-4-6'
    },
    modelSettings: { 'claude-opus-4-8': { effortLevel: 'xhigh' } }
  });
  assert.equal(account.baseUrl, 'https://example.snowflakecomputing.com/api/v2/cortex');
  assert.equal(account.token, 'this-is-a-long-enough-token-value');
  assert.deepEqual(account.models.map((m) => m.id), ['claude-opus-4-8', 'claude-sonnet-4-6']);
  assert.equal(shared.readClaudeSettingsAccount({ env: { ANTHROPIC_BASE_URL: 'http://insecure.example/api' } }).baseUrl, null);
  const fetchFn = async (url) => {
    if (url.includes('/v1/models')) return { ok: false, json: async () => ({}) };
    if (url.endsWith('/models')) return { ok: true, json: async () => ({ models: ['claude-opus-4-8', 'openai-gpt-5'] }) };
    return { ok: false, json: async () => ({}) };
  };
  const listed = await main.listClaudeGatewayModels(account, fetchFn);
  assert.equal(listed.failed, false);
  assert.deepEqual(listed.models.map((m) => m.id), ['claude-opus-4-8', 'openai-gpt-5', 'claude-sonnet-4-6']);
  const missed = await main.listClaudeGatewayModels(account, async () => { throw new Error('down'); });
  assert.equal(missed.failed, false);
  assert.deepEqual(missed.models.map((m) => m.id), ['claude-opus-4-8', 'claude-sonnet-4-6']);
});
