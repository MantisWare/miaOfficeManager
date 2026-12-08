'use strict';

/**
 * Provider pickers list only engines the office has configured, plus the
 * one the agent already runs on.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const ready = loadTs('src/shared/providerReadiness.ts');

const none = { claude: false, codex: false, openrouter: false, gemini: false };
const all = { claude: true, codex: true, openrouter: true, gemini: false };

function ids(list) {
  return list.map((p) => p.id);
}

test('codex is ready only when the login file is present', () => {
  assert.equal(ready.codexLoginReady(true), true);
  assert.equal(ready.codexLoginReady(false), false);
});

test('claude is ready when signed in, or when an API key is stored', () => {
  assert.equal(ready.claudeConfigured({ installed: false, signedIn: true, hasKey: false }), false);
  assert.equal(ready.claudeConfigured({ installed: true, method: 'account', signedIn: true, hasKey: false }), true);
  assert.equal(ready.claudeConfigured({ installed: true, method: 'account', signedIn: false, hasKey: false }), false);
  assert.equal(ready.claudeConfigured({ installed: true, method: 'account', signedIn: null, hasKey: false }), false);
  assert.equal(ready.claudeConfigured({ installed: true, method: 'apiKey', signedIn: false, hasKey: true }), true);
  assert.equal(ready.claudeConfigured({ installed: true, method: 'apiKey', signedIn: true, hasKey: false }), false);
});

test('the readiness map fills every provider', () => {
  assert.deepEqual(ready.engineReadinessMap({ claude: true, codex: false, openrouter: true }), {
    claude: true, codex: false, openrouter: true, gemini: false
  });
});

test('until readiness loads, only the current engine is listed', () => {
  assert.deepEqual(ids(ready.selectableProviders(null, { current: 'claude' })), ['claude']);
  assert.deepEqual(ids(ready.selectableProviders(null)), []);
});

test('an unready current engine stays listed', () => {
  assert.deepEqual(ids(ready.selectableProviders(none, { current: 'openrouter' })), ['openrouter']);
});

test('only ready engines are offered, plus the current one', () => {
  const map = { ...none, claude: true };
  assert.deepEqual(ids(ready.selectableProviders(map, { current: 'claude' })), ['claude']);
  assert.deepEqual(ids(ready.selectableProviders({ ...all }, { current: 'claude' })), ['claude', 'codex', 'openrouter']);
});

test('research stays on Claude even when other engines are ready', () => {
  assert.deepEqual(ids(ready.selectableProviders(all, { current: 'claude', researchClaudeOnly: true })), ['claude']);
});

test('codex and openrouter need the CLI plus their login or key', () => {
  const dots = ready.agentEngineDots({
    claude: true,
    codexCli: false,
    codexLogin: true,
    openRouterKey: true
  });
  assert.equal(dots.codex, false);
  assert.equal(dots.openrouter, false);
  const on = ready.agentEngineDots({
    claude: true,
    codexCli: true,
    codexLogin: true,
    openRouterKey: true
  });
  assert.equal(on.codex, true);
  assert.equal(on.openrouter, true);
  assert.equal(ready.claudeReadyDot({ installed: true, method: 'account', signedIn: null, hasKey: false }), true);
  assert.equal(ready.claudeConfigured({ installed: true, method: 'account', signedIn: null, hasKey: false }), false);
});

test('missing providers are the build engines that are not ready', () => {
  assert.deepEqual(ready.missingProviders(null), []);
  assert.deepEqual(ready.missingProviders({ ...none, claude: true }), ['codex', 'openrouter']);
  assert.deepEqual(ready.missingProviders(all), []);
});
