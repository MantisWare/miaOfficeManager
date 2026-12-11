'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const R = loadTs('src/shared/research.ts');

test('a mix pass is local on 25 point steps', () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => R.researchPassIsLocal('mix', 25, i)), [true, false, false, false]);
  assert.deepEqual([0, 1, 2, 3].map((i) => R.researchPassIsLocal('mix', 50, i)), [true, true, false, false]);
  assert.deepEqual([0, 1, 2, 3].map((i) => R.researchPassIsLocal('mix', 75, i)), [true, true, true, false]);
  assert.equal(R.researchPassIsLocal('cloud', 75, 0), false);
  assert.equal(R.researchPassIsLocal('local', 25, 3), true);
});

test('cloud research stops once the daily amount is reached', () => {
  assert.equal(R.researchBudgetUsd(undefined), null);
  assert.equal(R.researchBudgetUsd({ budgetUsd: 0 }), null);
  assert.equal(R.researchBudgetUsd({ budgetUsd: 2 }), 2);
  assert.equal(R.researchPassPlan({ route: 'cloud', localShare: 50, index: 0, spentUsd: 2, capUsd: 2 }), 'stop');
  assert.equal(R.researchPassPlan({ route: 'cloud', localShare: 50, index: 0, spentUsd: 1, capUsd: 2 }), 'cloud');
  assert.equal(R.researchPassPlan({ route: 'local', localShare: 50, index: 1, spentUsd: 9, capUsd: 2 }), 'local');
  assert.equal(R.researchPassPlan({ route: 'mix', localShare: 25, index: 1, spentUsd: 2, capUsd: 2 }), 'stop');
});

test('spend uses telemetry when it is ahead of the charged floor', () => {
  assert.deepEqual(R.researchSpentToday({ nowUsd: 3, baselineUsd: 1, chargedUsd: 0.25 }), { spent: 2, baselineUsd: 1 });
  assert.deepEqual(R.researchSpentToday({ nowUsd: 1, baselineUsd: 1, chargedUsd: 0.5 }), { spent: 0.5, baselineUsd: 1 });
  assert.equal(R.researchSpentToday({ nowUsd: 0.2, baselineUsd: 4, chargedUsd: 0 }).baselineUsd, 0.2);
});

test('settings offer the dollar limit and the three research routes', () => {
  const ui = fs.readFileSync(path.resolve(__dirname, '../src/renderer/src/components/ResearchPrivacySettings.tsx'), 'utf8');
  const en = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../src/renderer/src/i18n/locales/en.json'), 'utf8'));
  assert.match(ui, /t\('research\.budget'\)/);
  assert.match(ui, /min=\{25\}\s*\n\s*max=\{75\}\s*\n\s*step=\{25\}/);
  assert.match(ui, /value: 'cloud'/);
  assert.match(ui, /value: 'mix'/);
  assert.match(ui, /value: 'local'/);
  assert.equal(en.research.routeCloud, 'Cloud models only');
  assert.equal(en.research.routeMix, 'Mix of cloud and local');
  assert.equal(en.research.routeLocal, 'Local model only');
  assert.equal(en.research.localShareValue, '{{local}}% local, {{cloud}}% cloud');
});
