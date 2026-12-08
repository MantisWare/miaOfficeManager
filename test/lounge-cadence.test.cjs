'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const L = loadTs('src/shared/lounge.ts');

test('default and cadence tables', () => {
  assert.equal(L.LOUNGE_RESEARCH_DEFAULT, 'occasional');
  assert.equal(L.loungeCadence('off'), null);
  assert.deepEqual(L.loungeCadence('rare'), { maxPerDay: 1, minGapMs: 6 * 3600_000 });
  assert.deepEqual(L.loungeCadence('occasional'), { maxPerDay: 3, minGapMs: 2 * 3600_000 });
  assert.deepEqual(L.loungeCadence('steady'), { maxPerDay: 6, minGapMs: 45 * 60_000 });
});

test('eligibility gates', () => {
  const base = {
    preset: 'occasional', officeOpen: true, agentIdle: true, researchOn: true,
    passesToday: 0, lastPassAt: null, now: 1_000_000, concurrentRunning: 0
  };
  assert.equal(L.loungeJobEligible(base).ok, true);
  assert.equal(L.loungeJobEligible({ ...base, preset: 'off' }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, officeOpen: false }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, agentIdle: false }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, researchOn: false }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, passesToday: 3 }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, lastPassAt: 1_000_000 - 60_000 }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, concurrentRunning: 1 }).ok, false);
});