'use strict';

/**
 * Setup asks for Mia's engine and model. That model stays on Mia
 * (2026-12-09 hybrid design). The team command may switch with the engine;
 * workers use the role ladder or their own pick, never inherit the office model.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { teamDefaultsFromMia } = loadTs('src/renderer/src/store/config.ts');
const read = (rel) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

test('a Claude pick does not copy Mia onto every member', () => {
  const patch = teamDefaultsFromMia({ defaultCommand: 'claude --verbose' }, 'claude', 'claude-opus-5-5');
  assert.deepEqual(patch, {});
});

test('another engine switches the team command and leaves models alone', () => {
  const patch = teamDefaultsFromMia({ defaultCommand: 'claude', providerDefaultModels: { qwen: 'old' } }, 'codex', 'gpt-6');
  assert.equal(patch.defaultCommand, 'codex');
  assert.equal(patch.providerDefaultModels, undefined);
  assert.equal(patch.defaultModel, undefined);
});

test("the engine's own default model leaves the model alone", () => {
  assert.deepEqual(teamDefaultsFromMia({ defaultCommand: 'claude' }, 'claude', undefined), {});
});

test('setup saves the team defaults with Mia, and the starter team reads them', () => {
  const wizard = read('src/renderer/src/components/OnboardingWizard.tsx');
  assert.match(wizard, /\.\.\.teamDefaultsFromMia\(config, godProvider, godModel\)/);
  const hive = read('src/renderer/src/hooks/useHive.ts');
  assert.match(hive, /const model = isClaudeProvider\(provider\) \? undefined : engineDefaultModel\(config, provider\);/);
});
