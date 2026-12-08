'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const LB = loadTs('src/shared/loungeBriefings.ts');
const { readHiveText } = loadTs('src/main/hiveFile.ts');
const { LoungeStore } = loadTs('src/main/loungeStore.ts');

const inboxBlock = `---
agent: oscar
role: Finance
department: finance
topic: Rates watch
- Bullet one
- Bullet two
source: Fed summary | https://example.com | 2026-12-08
---
`;

const hiveRoot = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lounge-store-'));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
};

test('ensure creates lounge folder and index marker', () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const store = new LoungeStore(() => dir);
    store.ensure();
    const indexPath = path.join(dir, 'lounge', 'index.md');
    const inboxPath = path.join(dir, 'lounge', 'inbox.md');
    assert.ok(fs.existsSync(indexPath));
    assert.ok(fs.existsSync(inboxPath));
    const indexText = readHiveText(indexPath) ?? '';
    assert.match(indexText, new RegExp(LB.LOUNGE_INDEX_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.deepEqual(store.list(), []);
  } finally {
    cleanup();
  }
});

test('null hive root yields empty list and safe no-ops', () => {
  const store = new LoungeStore(() => null);
  assert.deepEqual(store.list(), []);
  store.ensure();
  store.appendInbox(inboxBlock);
  assert.deepEqual(store.tidyInbox(), { added: 0 });
  assert.equal(store.delete('l1'), false);
  assert.equal(store.prune(7), 0);
});

test('appendInbox and tidyInbox merge into index and clear inbox', () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const store = new LoungeStore(() => dir);
    store.ensure();
    store.appendInbox(inboxBlock);
    const { added } = store.tidyInbox();
    assert.equal(added, 1);
    const items = store.list();
    assert.equal(items.length, 1);
    assert.equal(items[0].id, 'l1');
    assert.equal(items[0].agentId, 'oscar');
    assert.equal(items[0].topic, 'Rates watch');
    assert.match(items[0].createdAt, /^\d{4}-\d{2}-\d{2}T/);
    const inboxText = (readHiveText(path.join(dir, 'lounge', 'inbox.md')) ?? '').trim();
    assert.equal(inboxText, '');
  } finally {
    cleanup();
  }
});

test('tidyInbox assigns sequential ids from existing index', () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const store = new LoungeStore(() => dir);
    store.ensure();
    store.appendInbox(inboxBlock);
    store.tidyInbox();
    const block2 = inboxBlock.replace('Rates watch', 'Hiring signals').replace('oscar', 'mia');
    store.appendInbox(block2);
    assert.deepEqual(store.tidyInbox(), { added: 1 });
    const ids = store.list().map((b) => b.id).sort();
    assert.deepEqual(ids, ['l1', 'l2']);
  } finally {
    cleanup();
  }
});

test('delete removes a briefing by id', () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const store = new LoungeStore(() => dir);
    store.ensure();
    store.appendInbox(inboxBlock);
    store.tidyInbox();
    assert.equal(store.delete('l1'), true);
    assert.deepEqual(store.list(), []);
    assert.equal(store.delete('l1'), false);
  } finally {
    cleanup();
  }
});

test('prune drops briefings older than cutoff days', () => {
  const { dir, cleanup } = hiveRoot();
  try {
    const store = new LoungeStore(() => dir);
    store.ensure();
    const now = Date.parse('2026-12-08T12:00:00.000Z');
    const items = [
      {
        id: 'l1',
        agentId: 'oscar',
        role: 'Finance',
        department: 'finance',
        createdAt: '2026-11-01T10:00:00.000Z',
        topic: 'Old',
        bullets: ['a'],
        sources: []
      },
      {
        id: 'l2',
        agentId: 'mia',
        role: 'People',
        department: 'people',
        createdAt: '2026-12-07T10:00:00.000Z',
        topic: 'Fresh',
        bullets: ['b'],
        sources: []
      }
    ];
    const { writeHiveFile } = loadTs('src/main/hiveFile.ts');
    writeHiveFile(dir, path.join(dir, 'lounge', 'index.md'), LB.renderLoungeIndex(items));
    const removed = store.prune(7, now);
    assert.equal(removed, 1);
    assert.equal(store.list().length, 1);
    assert.equal(store.list()[0].id, 'l2');
  } finally {
    cleanup();
  }
});