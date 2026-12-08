'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const LB = loadTs('src/shared/loungeBriefings.ts');

const sample = (overrides = {}) => ({
  id: 'l1',
  agentId: 'oscar',
  role: 'Finance',
  department: 'finance',
  createdAt: '2026-12-08T10:00:00.000Z',
  topic: 'Rates watch',
  bullets: ['Bullet one', 'Bullet two'],
  sources: [{ title: 'Fed summary', url: 'https://example.com', checkedAt: '2026-12-08' }],
  ...overrides
});

test('index round-trips through render and parse', () => {
  const items = [
    sample(),
    sample({
      id: 'l2',
      agentId: 'mia',
      topic: 'Hiring signals',
      bullets: ['One tip'],
      sources: [{ title: 'BLS note' }],
      createdAt: '2026-12-07T08:30:00.000Z'
    })
  ];
  const text = LB.renderLoungeIndex(items);
  assert.match(text, new RegExp(LB.LOUNGE_INDEX_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.deepEqual(LB.parseLoungeIndex(text), items);
});

test('parseLoungeInbox reads blocks; caps bullets; skips malformed', () => {
  const text = `noise before
---
agent: oscar
role: Finance
department: finance
topic: Rates watch
- Bullet one
- Bullet two
- three
- four
- five
- six
source: Fed summary | https://example.com | 2026-12-08
---
---
agent: broken
topic: only topic
---
garbage
`;
  const parsed = LB.parseLoungeInbox(text);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].agentId, 'oscar');
  assert.equal(parsed[0].role, 'Finance');
  assert.deepEqual(parsed[0].bullets, ['Bullet one', 'Bullet two', 'three', 'four', 'five']);
  assert.deepEqual(parsed[0].sources, [{ title: 'Fed summary', url: 'https://example.com', checkedAt: '2026-12-08' }]);
});

test('searchLoungeBriefings matches topic, bullets, metadata, and sources', () => {
  const items = [
    sample(),
    sample({ id: 'l2', agentId: 'mia', department: 'people', topic: 'Hiring', bullets: ['Remote trends'], sources: [{ title: 'Other' }] })
  ];
  assert.equal(LB.searchLoungeBriefings(items, 'rates').length, 1);
  assert.equal(LB.searchLoungeBriefings(items, 'BULLET TWO').length, 1);
  assert.equal(LB.searchLoungeBriefings(items, 'oscar').length, 1);
  assert.equal(LB.searchLoungeBriefings(items, 'example.com').length, 1);
  assert.equal(LB.searchLoungeBriefings(items, 'remote').length, 1);
  assert.deepEqual(LB.searchLoungeBriefings(items, ''), items);
});

test('pruneLoungeBriefings drops old and unparseable createdAt', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z');
  const day = 24 * 3_600_000;
  const items = [
    sample({ id: 'l1', createdAt: '2026-12-08T11:00:00.000Z' }),
    sample({ id: 'l2', createdAt: '2026-12-05T12:00:00.000Z' }),
    sample({ id: 'l3', createdAt: 'not-a-date' })
  ];
  const kept = LB.pruneLoungeBriefings(items, 2 * day, now);
  assert.deepEqual(kept.map((b) => b.id), ['l1']);
});

test('nextLoungeId increments max lN suffix', () => {
  assert.equal(LB.nextLoungeId([]), 'l1');
  assert.equal(LB.nextLoungeId([sample({ id: 'l1' }), sample({ id: 'l9' })]), 'l10');
  assert.equal(LB.nextLoungeId([sample({ id: 'l2' }), sample({ id: 'lx' })]), 'l3');
});