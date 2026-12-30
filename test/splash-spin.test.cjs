'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');

test('the splash ring turns on its own layer and restarts once the window is visible', () => {
  const html = read('src/renderer/index.html');
  assert.match(html, /will-change: transform/);
  assert.match(html, /from \{ transform: rotate\(0deg\); \}/);
  assert.match(html, /to \{ transform: rotate\(360deg\); \}/);
  const spin = html.indexOf('./src/splashSpin.ts');
  const app = html.indexOf('./src/main.tsx');
  assert.ok(spin !== -1 && app !== -1 && spin < app);
  const starter = read('src/renderer/src/splashSpin.ts');
  assert.match(starter, /visibilityState === 'visible'/);
  assert.match(starter, /removeProperty\('animation'\)/);
});
