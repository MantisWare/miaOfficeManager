'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const trace = loadTs('src/shared/localTrace.ts');

test('local console lines keep the words and drop picture bytes', () => {
  assert.equal(trace.localTraceInput('send the invoice', 0), 'send the invoice');
  assert.equal(trace.localTraceInput('look at this', 1), 'look at this (1 picture)');
  assert.equal(trace.localTraceInput('look at these', 2), 'look at these (2 pictures)');
  assert.equal(trace.clipTraceText(''), '');
  const long = 'a'.repeat(2001);
  assert.equal(trace.clipTraceText(long).length, 2001);
  const first = trace.pushLocalTrace([], 1, 'in', 'hello', 10);
  assert.equal(first.line.text, 'hello');
  assert.equal(first.id, 2);
  const blank = trace.pushLocalTrace(first.lines, first.id, 'engine', '   ', 11);
  assert.equal(blank.id, first.id);
  assert.equal(blank.lines.length, 1);
  let lines = [];
  let id = 1;
  for (let n = 0; n < trace.LOCAL_TRACE_LIMIT + 5; n += 1) {
    const next = trace.pushLocalTrace(lines, id, 'status', `line ${n}`, n);
    lines = next.lines;
    id = next.id;
  }
  assert.equal(lines.length, trace.LOCAL_TRACE_LIMIT);
  assert.equal(lines[0].text, 'line 5');
});

test('each console tab keeps its own lines, and speed is an average', () => {
  assert.equal(trace.tokensPerSecond(20, 1000), 20);
  assert.equal(trace.tokensPerSecond(0, 1000), null);
  assert.equal(trace.tokensPerSecond(10, 0), null);
  assert.equal(trace.averageTokensPerSecond([10, 30]), 20);
  assert.equal(trace.averageTokensPerSecond([]), null);
  let state = trace.emptyConsole();
  state = trace.pushConsole(state, 'local', 'in', 'hello', 1, null).state;
  for (let n = 0; n < trace.LOCAL_TRACE_LIMIT + 5; n += 1) {
    state = trace.pushConsole(state, 'system', 'engine', `engine ${n}`, n, null).state;
  }
  const local = state.lines.filter((row) => row.tab === 'local');
  assert.equal(local.length, 1);
  assert.equal(local[0].text, 'hello');
  assert.equal(state.lines.filter((row) => row.tab === 'system').length, trace.LOCAL_TRACE_LIMIT);
  const rated = trace.pushConsole(state, 'local', 'status', '   ', 9, 12);
  assert.equal(rated.line, null);
  assert.equal(trace.consoleRates(rated.state).local, 12);
  assert.equal(trace.consoleRates(rated.state).cloud, null);
  assert.equal(trace.decodeTokensPerSecond('prefill=3.0 tok/s decode=18.4 tok/s'), 18.4);
  assert.equal(trace.decodeTokensPerSecond('Decode completed: request=a generated_tokens=4 elapsed=0.200s rate=20.0 tok/s finish_reason=stop'), 20);
  assert.equal(trace.decodeTokensPerSecond('Prefill completed: rate=400.0 tok/s'), null);
  assert.equal(trace.decodeTokensPerSecond('decode=0.0 tok/s'), null);
});
