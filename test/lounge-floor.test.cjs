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
  assert.deepEqual(lounge.LOUNGE_COOLER_AT, [1.55, -4.35]);
  const decor = block(art, 'DECOR');
  assert.match(decor, /LOUNGE_COOLER_AT/);
  assert.match(art, /export function LoungeFurniture/);
  assert.match(art, /export \{ LOUNGE_COOLER_AT \}/);
});

test('lounge stays on the platform and clear of the finance pod', () => {
  const L = loadTs('src/renderer/src/scene/studio/layout.ts');
  const [cx, cy] = lounge.LOUNGE_COOLER_AT;
  const points = [[cx, cy], ...lounge.loungeSeats(lounge.LOUNGE_COOLER_AT)];
  for (const [gx, gy] of points) {
    assert.ok(Math.abs(gx) <= 4.7 && Math.abs(gy) <= 4.7, `lounge point ${gx},${gy} spills off the floor`);
  }
  const finance = { id: 'fin', description: 'Finance' };
  const plan = L.planStudio([finance]);
  const pod = plan.pods.find((p) => p.dept === 'finance');
  assert.ok(pod);
  const hw = 0.8;
  const hd = 0.8;
  for (const [gx, gy] of points) {
    const inside = Math.abs(gx - pod.grid[0]) < hw && Math.abs(gy - pod.grid[1]) < hd;
    assert.ok(!inside, `lounge point ${gx},${gy} sits on finance`);
  }
  assert.ok(Math.hypot(cx - pod.grid[0], cy - pod.grid[1]) >= 1.35, 'cooler too close to finance');
});