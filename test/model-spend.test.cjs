'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const M = loadTs('src/shared/modelSpend.ts');

test('spendByModel folds running totals into per-model increments', () => {
  // Value: protects=Pulse Spend by model buckets cost deltas by model; fails_when=a restart is double-counted, a seed is ignored, or unknown models are dropped; why_new=multi-provider Pulse; seam=none
  const samples = [
    { at: 100, key: 'a\ts1', usd: 1.0, model: 'claude-sonnet-4' },
    { at: 200, key: 'a\ts1', usd: 1.5, model: 'claude-sonnet-4' },
    { at: 300, key: 'b\ts1', usd: 2.0, model: 'gpt-5' },
    { at: 400, key: 'a\ts1', usd: 0.2, model: 'claude-opus-4' }, // restart
    { at: 500, key: 'c\ts1', usd: 0.4, model: null }
  ];
  const rows = M.spendByModel(samples, {}, 0, 1000);
  assert.deepEqual(rows.map((r) => [r.model, Number(r.usd.toFixed(2))]), [
    ['gpt-5', 2],
    ['claude-sonnet-4', 1.5],
    ['', 0.4],
    ['claude-opus-4', 0.2]
  ]);
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.share, 0) - 1) < 1e-9);
});

test('spendByModel uses seed for the first in-window delta and ignores out-of-range samples', () => {
  const samples = [
    { at: 50, key: 'a\ts1', usd: 3.0, model: 'm1' },
    { at: 150, key: 'a\ts1', usd: 4.0, model: 'm1' },
    { at: 250, key: 'a\ts1', usd: 5.0, model: 'm2' }
  ];
  const rows = M.spendByModel(samples, { 'a\ts1': 3.0 }, 100, 200);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].model, 'm1');
  assert.equal(rows[0].usd, 1.0);
});

test('stripModelVariant and scaleModelSpend keep buckets aligned', () => {
  assert.equal(M.stripModelVariant('claude-opus-4-8[1m]'), 'claude-opus-4-8');
  const scaled = M.scaleModelSpend([{ model: 'x', usd: 2, share: 1 }], 0.5);
  assert.equal(scaled[0].usd, 1);
  assert.equal(scaled[0].share, 1);
});
