'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('lounge hive paths stay under lounge/', () => {
  const pins = [
    ['src/main/loungeStore.ts', /const LOUNGE_DIR = 'lounge'/],
    ['src/main/loungeStore.ts', /`\$\{LOUNGE_DIR\}\/index\.md`/],
    ['src/main/loungeStore.ts', /`\$\{LOUNGE_DIR\}\/inbox\.md`/],
    ['src/main/loungeCli.ts', /const INDEX_REL = 'lounge\/index\.md'/],
    ['src/main/loungeJobs.ts', /const STATE_REL = 'lounge\/state\.json'/],
    ['src/main/lounge-core.cjs', /const INDEX_REL = 'lounge\/index\.md'/],
    ['src/shared/loungeBriefings.ts', /lounge\/index\.md/],
    ['src/shared/loungeBriefings.ts', /lounge\/inbox\.md/],
    ['src/main/hive.ts', /lounge\/inbox\.md only/],
  ];
  for (const [rel, re] of pins) {
    assert.match(read(rel), re, rel);
  }
});

test('lounge job body forbids Needs you and the task board', () => {
  const src = read('src/shared/loungeJobs.ts');
  assert.match(src, /export function loungeJobBody/);
  assert.match(src, /Do \*\*not\*\* create Needs you cards, board cards/);
});

test('loungeJobEligible requires researchOn in source', () => {
  const src = read('src/shared/lounge.ts');
  assert.match(src, /researchOn: boolean/);
  assert.match(src, /if \(!input\.researchOn\) return \{ ok: false, reason: 'research-off' \}/);
});

test('company knowledge CLI unchanged beside lounge briefings', () => {
  assert.ok(fs.existsSync(path.join(root, 'resources', 'kg.cjs')));
  const hive = read('src/main/hive.ts');
  assert.match(hive, /export function companyKnowledgeLine/);
  assert.match(hive, /"\$\{cli\}" search "<words>"/);
  assert.match(hive, /export function loungeBriefingsLine/);
  assert.match(hive, /loungeBriefingsLine\(hiveNode, loungeCli/);
  const builder = read('electron-builder.yml');
  assert.match(builder, /resources\/kg\.cjs/);
  assert.match(builder, /resources\/lounge\.cjs/);
});