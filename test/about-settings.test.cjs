'use strict';

/**
 * Settings → About and the macOS About panel credit MantisWare, and Star on
 * GitHub opens this repo (owner, 2026-12-08).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const read = (rel) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

test('Star on GitHub and updates point at MantisWare/miaOfficeManager', () => {
  const { REPO, REPO_URL } = loadTs('src/shared/updateState.ts');
  assert.equal(REPO, 'MantisWare/miaOfficeManager');
  assert.equal(REPO_URL, 'https://github.com/MantisWare/miaOfficeManager');
  assert.match(read('src/renderer/src/components/SettingsHeroCard.tsx'), /REPO_URL/);
  assert.match(read('src/renderer/src/components/AboutSettings.tsx'), /REPO_URL/);
});

test('Settings has an About tab with MantisWare credits', () => {
  const modal = read('src/renderer/src/components/SettingsModal.tsx');
  assert.match(modal, /'About'/);
  assert.match(modal, /AboutSettings/);
  assert.match(modal, /settings\.nav\.about/);
  const about = read('src/renderer/src/components/AboutSettings.tsx');
  assert.match(about, /CREDITS/);
  assert.match(about, /COPYRIGHT/);
  assert.match(about, /PROGRAM_URL/);
  assert.match(about, /PRODUCT_URL/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  assert.equal(en.settings.nav.about, 'About');
  assert.ok(en.settings.about.license.includes('MantisWare'));
});

test('macOS About panel uses the same MantisWare credits', () => {
  const main = read('src/main/index.ts');
  assert.match(main, /setAboutPanelOptions\(/);
  assert.match(main, /copyright: COPYRIGHT/);
  assert.match(main, /credits: `\$\{CREDITS\}/);
  const names = loadTs('src/shared/appName.ts');
  assert.equal(names.CREDITS, 'A MantisWare product by Waldo Marais');
  assert.equal(names.COPYRIGHT, 'Copyright © 2026 MantisWare');
  assert.equal(names.PROGRAM_MARK, 'MantisWare');
});
