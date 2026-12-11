'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function freshRun(body) {
  const script = `
    const mem = {};
    const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
    globalThis.window = { localStorage: storage, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
    globalThis.localStorage = storage;
    const store = require(${JSON.stringify(path.join(__dirname, 'load-ts.cjs'))})('src/renderer/src/store/store.ts').useStore;
    const out = (() => { ${body} })();
    process.stdout.write(JSON.stringify(out));`;
  return JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: root, encoding: 'utf8' }));
}

test('openLounge opens the lounge column with center claim', () => {
  const r = freshRun(`
    const s = () => store.getState();
    s().openLounge();
    return { column: s().rightColumn, claim: s().centerClaim, min: s().columnMinimized };`);
  assert.equal(r.column, 'lounge');
  assert.equal(r.claim, 'column');
  assert.equal(r.min, false);
});

test('RightColumn and panel source pins', () => {
  const storeSrc = read('src/renderer/src/store/store.ts');
  assert.match(storeSrc, /export type RightColumn = 'closed' \| 'board' \| 'person' \| 'lounge'/);
  assert.match(storeSrc, /openLounge:/);
  const panel = read('src/renderer/src/components/LoungePanel.tsx');
  assert.match(panel, /loungeSeatedIds/);
  assert.match(panel, /NeedsYouStrip/);
  assert.match(panel, /window\.cth\.lounge/);
  assert.match(panel, /aria-expanded/);
  assert.match(panel, /briefing\.role/);
  assert.match(panel, /briefing\.sources/);
  assert.match(panel, /briefingWhen/);
  assert.match(panel, /Research & privacy/);
  const stage = read('src/renderer/src/scene/studio/StudioStage.tsx');
  assert.match(stage, /openLounge/);
  assert.match(stage, /plan\.compact[\s\S]*?aria-label="Lounge"/);
  const preload = read('src/preload/index.ts');
  assert.match(preload, /lounge:/);
  assert.match(preload, /'lounge:list'/);
});