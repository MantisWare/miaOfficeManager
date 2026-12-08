'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { assignLoungeSeats } = loadTs('src/renderer/src/scene/studio/loungePresence.ts');

const DWELL = 45_000;
const NOW = 100_000;

test('assignLoungeSeats respects dwell and excludes closing', () => {
  const closingIds = new Set(['gone']);
  const idleSince = { a: NOW - DWELL, b: NOW - DWELL - 1, c: NOW - 1000, gone: NOW - DWELL };
  const { seated, overflow } = assignLoungeSeats({
    idleIds: ['a', 'b', 'c', 'gone'],
    seatCount: 2,
    now: NOW,
    idleSince,
    dwellMs: DWELL,
    closingIds
  });
  assert.deepEqual(seated, [{ id: 'b', seatIndex: 0 }, { id: 'a', seatIndex: 1 }]);
  assert.deepEqual(overflow, []);
  assert.ok(!seated.some((s) => s.id === 'c'));
  assert.ok(!seated.some((s) => s.id === 'gone'));
});

test('assignLoungeSeats overflows when seats are full', () => {
  const idleSince = {
    a: NOW - DWELL,
    b: NOW - DWELL - 500,
    c: NOW - DWELL - 1000,
    d: NOW - DWELL - 2000
  };
  const { seated, overflow } = assignLoungeSeats({
    idleIds: ['a', 'b', 'c', 'd'],
    seatCount: 2,
    now: NOW,
    idleSince,
    dwellMs: DWELL,
    closingIds: new Set()
  });
  assert.deepEqual(seated.map((s) => s.id), ['d', 'c']);
  assert.deepEqual(overflow, ['b', 'a']);
});

test('assignLoungeSeats keeps stable seat order for the same idle times', () => {
  const idleSince = { x: 10, y: 20, z: 30 };
  const first = assignLoungeSeats({
    idleIds: ['x', 'y', 'z'],
    seatCount: 3,
    now: 50,
    idleSince,
    dwellMs: 0,
    closingIds: new Set()
  });
  const second = assignLoungeSeats({
    idleIds: ['z', 'y', 'x'],
    seatCount: 3,
    now: 50,
    idleSince,
    dwellMs: 0,
    closingIds: new Set()
  });
  assert.deepEqual(first.seated, second.seated);
  assert.deepEqual(first.seated.map((s) => s.seatIndex), [0, 1, 2]);
});