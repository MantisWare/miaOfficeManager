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
  assert.match(src, /signedIn\[provider\] \? \(/);
  assert.match(src, /accountModels\(provider\)/);
  assert.doesNotMatch(src, /modelsForProvider\(provider\)\.map/);
});
