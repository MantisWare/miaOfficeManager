'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const S = loadTs('src/shared/openRouterModels.ts');
const M = loadTs('src/main/openRouterModels.ts');
const { providerPreset } = loadTs('src/shared/agentProvider.ts');
const { engineDefaultModel } = loadTs('src/renderer/src/store/config.ts');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('OpenRouter default is GLM 5.3 Flash', () => {
  assert.equal(providerPreset('openrouter').recommendedOrchestratorModel, 'z-ai/glm-5.3-flashx');
  assert.equal(engineDefaultModel({}, 'openrouter'), 'z-ai/glm-5.3-flashx');
  const baked = require('../src/shared/modelCatalog.json').providers.openrouter;
  assert.equal(baked[0].id, 'z-ai/glm-5.3-flashx');
  assert.equal(baked[0].label, 'GLM 5.3 Flash');
});

test('parseOpenRouterModels keeps valid ids and friendly names', () => {
  const rows = S.parseOpenRouterModels({
    data: [
      { id: 'z-ai/glm-5.3-flashx', name: 'Z.AI: GLM 5.3 Flash' },
      { id: 'bad id', name: 'Nope' },
      { id: 'openai/gpt-6.2-astra', name: 'GPT 6.2 Astra' },
      { id: 'openai/gpt-6.2-astra', name: 'Duplicate' },
      { id: '', name: 'Empty' },
      null
    ]
  });
  assert.deepEqual(rows.map((r) => r.id), ['z-ai/glm-5.3-flashx', 'openai/gpt-6.2-astra']);
  assert.equal(rows[0].label, 'Z.AI: GLM 5.3 Flash');
});

test('filterOpenRouterModels matches label or id and caps the page', () => {
  const models = [
    { id: 'z-ai/glm-5.3-flashx', label: 'GLM 5.3 Flash' },
    { id: 'z-ai/glm-5.3', label: 'GLM 5.3' },
    { id: 'openai/gpt-6.2-astra', label: 'GPT 6.2 Astra' }
  ];
  assert.deepEqual(S.filterOpenRouterModels(models, 'flash').map((r) => r.id), ['z-ai/glm-5.3-flashx']);
  assert.deepEqual(S.filterOpenRouterModels(models, 'openai/').map((r) => r.id), ['openai/gpt-6.2-astra']);
  assert.equal(S.filterOpenRouterModels(models, '', 2).length, 2);
});

test('loadOpenRouterModels caches the list and never writes the API key', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-or-models-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cache = path.join(dir, 'openrouter-models.json');
  const key = 'sk-or-should-not-appear-in-cache';
  M.setOpenRouterModelsKey(() => key);
  let fetches = 0;
  const fetch = async (_url, headers) => {
    fetches += 1;
    assert.equal(headers.Authorization, `Bearer ${key}`);
    return JSON.stringify({
      data: [
        { id: 'z-ai/glm-5.3-flashx', name: 'GLM 5.3 Flash' },
        { id: 'moonshotai/kimi-k3', name: 'Kimi K3' }
      ]
    });
  };
  const first = await M.loadOpenRouterModels(cache, { fetch });
  assert.equal(first.stale, false);
  assert.equal(first.models.length, 2);
  assert.equal(first.models[0].id, 'z-ai/glm-5.3-flashx');
  const onDisk = fs.readFileSync(cache, 'utf8');
  assert.equal(onDisk.includes(key), false);
  const again = await M.loadOpenRouterModels(cache, { fetch });
  assert.equal(fetches, 1, 'TTL cache must skip a second network hop');
  assert.deepEqual(again.models, first.models);
  M.setOpenRouterModelsKey(() => undefined);
});

test('the picker is searchable and never asks for a typed OpenRouter slug', () => {
  const choice = read('src/renderer/src/components/ModelChoice.tsx');
  assert.match(choice, /OpenRouterModelSearch/);
  assert.match(choice, /role="combobox"/);
  assert.match(choice, /openRouterModels/);
  assert.doesNotMatch(choice, /OTHER_MODEL|__other__/);
  assert.doesNotMatch(choice, /placeholder="z-ai\/glm/);
  const settings = read('src/renderer/src/components/SettingsModal.tsx');
  assert.match(settings, /office === 'openrouter'[\s\S]*?<ModelChoice/);
  assert.doesNotMatch(settings, /models\.other/);
  assert.match(read('src/main/index.ts'), /models:openRouter/);
  assert.match(read('src/preload/index.ts'), /openRouterModels:/);
  assert.match(read('src/renderer/src/hooks/useHive.ts'), /officeEngine\(config\)/);
});
