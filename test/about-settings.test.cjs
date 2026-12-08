'use strict';

/**
 * Settings → About and the app-menu About dialog share a branded card with
 * lockup, slogan and MantisWare credits; Star on GitHub opens this repo
 * (owner, 2026-12-08).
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
  assert.match(read('src/renderer/src/components/AboutBrandCard.tsx'), /REPO_URL/);
});

test('Settings About and About dialog share the branded card', () => {
  const modal = read('src/renderer/src/components/SettingsModal.tsx');
  assert.match(modal, /'About'/);
  assert.match(modal, /AboutSettings/);
  assert.match(read('src/renderer/src/components/AboutSettings.tsx'), /AboutBrandCard/);
  assert.match(read('src/renderer/src/components/AboutModal.tsx'), /AboutBrandCard/);
  assert.match(read('src/renderer/src/App.tsx'), /AboutModal/);
  const card = read('src/renderer/src/components/AboutBrandCard.tsx');
  assert.match(card, /SLOGAN/);
  assert.match(card, /TAGLINE/);
  assert.match(card, /mark-light\.svg/);
  assert.match(card, /miaofficemanager-lockup-horizontal/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  assert.equal(en.settings.nav.about, 'About');
  assert.ok(en.settings.about.productBy.includes('{{house}}'));
});

test('app menu About opens the in-app dialog, not the system panel', () => {
  const main = read('src/main/index.ts');
  assert.match(main, /webContents\.send\('app:about'\)/);
  assert.doesNotMatch(main, /role: 'about'/);
  assert.doesNotMatch(main, /setAboutPanelOptions/);
  assert.match(read('src/preload/index.ts'), /onAbout:/);
  const names = loadTs('src/shared/appName.ts');
  assert.equal(names.SLOGAN, 'Your office, in view.');
  assert.equal(names.TAGLINE, 'Mia runs the office. You run the business.');
  assert.equal(names.CREDITS, 'A MantisWare product by Waldo Marais');
  assert.equal(names.PROGRAM_MARK, 'MantisWare');
});
