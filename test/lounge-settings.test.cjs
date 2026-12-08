'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const loadTs = require('./load-ts.cjs');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const L = loadTs('src/shared/lounge.ts');

test('loungeResearchOf defaults to occasional', () => {
  assert.equal(L.loungeResearchOf({}), 'occasional');
  assert.equal(L.loungeResearchOf({ loungeResearch: undefined }), 'occasional');
});

test('loungeResearchOf keeps an explicit preset', () => {
  for (const v of ['off', 'rare', 'occasional', 'steady']) {
    assert.equal(L.loungeResearchOf({ loungeResearch: v }), v);
  }
});

test('loungeResearch persists per office and Settings binds the select', () => {
  const keys = read('src/main/officeKeys.ts');
  assert.match(keys, /'loungeResearch'/);

  const mainCfg = read('src/main/config.ts');
  assert.match(mainCfg, /loungeResearch\?: LoungeResearch/);

  const ui = read('src/renderer/src/components/ResearchPrivacySettings.tsx');
  const modal = read('src/renderer/src/components/SettingsModal.tsx');
  assert.match(ui, /<select[^>]*className="cth-input"[^>]*value=\{loungePreset\}/);
  assert.match(ui, /onChange=\{\(e\) => onLoungeResearchChange\(e\.target\.value as LoungeResearch\)\}/);
  assert.match(ui, /LOUNGE_PRESETS\.map\(\(v\) => <option key=\{v\} value=\{v\}>/);
  for (const v of ['off', 'rare', 'occasional', 'steady']) {
    assert.match(ui, new RegExp(`lounge\\.preset\\.\\$\\{v\\}|lounge\\.preset\\.${v}`));
  }
  assert.match(modal, /loungeResearch=\{pending\.loungeResearch \?\? config\.loungeResearch\}/);
  assert.match(modal, /onLoungeResearchChange=\{\(next\) => stage\(\{ loungeResearch: next \}/);

  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  assert.ok(en.lounge.title && en.lounge.tip);
  for (const v of ['off', 'rare', 'occasional', 'steady']) {
    assert.ok(en.lounge.preset[v], v);
  }
});