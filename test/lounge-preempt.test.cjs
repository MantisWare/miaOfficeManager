'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const indexSrc = fs.readFileSync(path.resolve(__dirname, '../src/main/index.ts'), 'utf8');

test('index.ts preempts lounge on real hive sends', () => {
  assert.match(indexSrc, /preemptLoungeIfRealWork/);
  assert.match(indexSrc, /LOUNGE_JOB_SUBJECT/);
  assert.match(indexSrc, /loungeJobs\.preempt\(/);
  assert.match(indexSrc, /hiveSendBound/);
  assert.match(
    indexSrc,
  /preemptLoungeIfRealWork\(partial\.to, partial\.subject\)/,
  'hive.send wrapper calls preempt before delivery',
  );
});