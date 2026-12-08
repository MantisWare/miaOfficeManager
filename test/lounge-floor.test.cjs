'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const L = loadTs('src/shared/lounge.ts');
const lounge = loadTs('src/renderer/src/scene/studio/loungeLayout.ts');
const art = read('src/renderer/src/scene/studio/StudioArt.tsx');

const block = (src, name) => src.slice(src.indexOf(`export const ${name}`), src.indexOf('\n];', src.indexOf(`export const ${name}`)) + 2);

test('lounge seats match capacity and sit off the cooler center', () => {
  const seats = lounge.loungeSeats(lounge.LOUNGE_COOLER_AT);
  assert.equal(seats.length, L.LOUNGE_SEAT_COUNT);
  const [cx, cy] = lounge.LOUNGE_COOLER_AT;
  for (const [sx, sy] of seats) {
    assert.ok(Math.hypot(sx - cx, sy - cy) > 0.4, `seat ${sx},${sy} is on the cooler center`);
  }
});

test('lounge hit rect contains the cooler on the grid', () => {
  const rect = lounge.loungeHitRect(lounge.LOUNGE_COOLER_AT);
  const [cx, cy] = lounge.LOUNGE_COOLER_AT;
  assert.ok(lounge.loungeContainsGrid(rect, cx, cy));
  for (const [sx, sy] of lounge.loungeSeats(lounge.LOUNGE_COOLER_AT)) {
    assert.ok(lounge.loungeContainsGrid(rect, sx, sy), `seat ${sx},${sy} outside hit rect`);
  }
});

test('cooler anchor is wired in floor art', () => {
  assert.deepEqual(lounge.LOUNGE_COOLER_AT, [4.45, -4.45]);
  const decor = block(art, 'DECOR');
  assert.match(decor, /LOUNGE_COOLER_AT/);
  assert.match(art, /export function LoungeFurniture/);
  assert.match(art, /export \{ LOUNGE_COOLER_AT \}/);
});