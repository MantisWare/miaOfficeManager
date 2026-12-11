'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const spoken = loadTs('src/shared/spokenText.ts');

test('a long summary is capped at 400 characters', () => {
  const summary = 'word '.repeat(120);
  const out = spoken.spokenFrom('ignored', summary);
  assert.equal(out.length <= 400, true);
  assert.equal(out.length > 300, true);
});

test('an empty summary keeps the first two plain sentences', () => {
  assert.equal(spoken.spokenFrom('One. Two. Three.', ''), 'One. Two.');
  assert.equal(spoken.spokenFrom('One. Two. Three.', null), 'One. Two.');
  assert.equal(spoken.plainSentences('**One.** [Two](file:///tmp/a.md). Three.'), 'One. Two.');
});

test('the prompt asks for a short spoken version', () => {
  const prompt = spoken.spokenPrompt('The full reply.');
  assert.match(prompt, /one to three short sentences/);
  assert.match(prompt, /The full reply\./);
});
