'use strict';

/**
 * Reporting trees: who is inside a manager's team, and who takes their
 * reports when that manager is left off the team or removed.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const {
  managerOf, directReports, subtreeOf, isInSubtree, reparentPicks, reparentAfterRemoval, validateOrgTree
} = loadTs('src/shared/orgTree.ts');

const team = [
  { id: 'nick' },
  { id: 'creed', reportsTo: 'nick' },
  { id: 'sadiq', reportsTo: 'nick' },
  { id: 'lila' },
  { id: 'oscar', reportsTo: 'mia' }
];

test('a missing manager, mia, and god all report to Mia', () => {
  assert.equal(managerOf('nick', team), 'god');
  assert.equal(managerOf('oscar', team), 'god');
  assert.equal(managerOf('ghost', team), 'god');
});

test('direct reports and the subtree stay inside the manager', () => {
  assert.deepEqual(directReports('nick', team), ['creed', 'sadiq']);
  assert.deepEqual(directReports('god', team).sort(), ['lila', 'nick', 'oscar']);
  assert.deepEqual(subtreeOf('nick', team).sort(), ['creed', 'sadiq']);
  assert.equal(isInSubtree('nick', 'creed', team), true);
  assert.equal(isInSubtree('nick', 'lila', team), false);
  assert.equal(isInSubtree('creed', 'nick', team), false);
  assert.equal(isInSubtree('nick', 'nick', team), false);
});

test('unchecking a manager moves their reports up to Mia', () => {
  const picked = new Set(['creed', 'sadiq', 'lila']);
  assert.deepEqual(reparentPicks(team, picked), [
    { id: 'creed' },
    { id: 'sadiq' },
    { id: 'lila' }
  ]);
});

test('unchecking a middle manager moves reports to the manager above', () => {
  const deep = [
    { id: 'noah' },
    { id: 'dwight', reportsTo: 'noah' },
    { id: 'andre', reportsTo: 'dwight' }
  ];
  assert.deepEqual(reparentPicks(deep, new Set(['noah', 'andre'])), [
    { id: 'noah' },
    { id: 'andre', reportsTo: 'noah' }
  ]);
});

test('removing a manager reparents only their direct reports', () => {
  const deep = [
    { id: 'noah' },
    { id: 'dwight', reportsTo: 'noah' },
    { id: 'andre', reportsTo: 'dwight' },
    { id: 'lila' }
  ];
  assert.deepEqual(reparentAfterRemoval(deep, 'dwight'), [
    { id: 'noah' },
    { id: 'andre', reportsTo: 'noah' },
    { id: 'lila' }
  ]);
  assert.deepEqual(reparentAfterRemoval(deep, 'noah'), [
    { id: 'dwight' },
    { id: 'andre', reportsTo: 'dwight' },
    { id: 'lila' }
  ]);
});

test('a cycle and a manager who is not on the team are refused', () => {
  assert.ok(validateOrgTree([
    { id: 'a', reportsTo: 'b' },
    { id: 'b', reportsTo: 'a' }
  ]).some((e) => e.includes('loops')));
  assert.ok(validateOrgTree([{ id: 'a', reportsTo: 'ghost' }]).some((e) => e.includes('not on this team')));
  assert.deepEqual(validateOrgTree(team), []);
});

test('a reporting loop resolves to Mia instead of spinning', () => {
  const loop = [{ id: 'a', reportsTo: 'b' }, { id: 'b', reportsTo: 'a' }];
  assert.deepEqual(reparentPicks(loop, new Set(['a'])), [{ id: 'a' }]);
  assert.equal(isInSubtree('a', 'b', loop), true);
  assert.equal(subtreeOf('a', loop).includes('a'), false);
});
