'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const gates = loadTs('src/shared/voiceGates.ts');

test('short, empty, and repeated transcripts are dropped and yes is kept', () => {
  assert.equal(gates.gateTranscript({ text: '' }), null);
  assert.equal(gates.gateTranscript({ text: 'a' }), null);
  assert.equal(gates.gateTranscript({ text: 'thanks thanks thanks' }), null);
  assert.equal(gates.gateTranscript({ text: 'yes' }), 'yes');
  assert.equal(gates.gateTranscript({ text: 'hello there', noSpeechProb: 0.5 }), null);
  assert.equal(gates.gateTranscript({ text: 'hello there', confidence: 0.29 }), null);
  assert.equal(gates.gateTranscript({ text: 'hello there', noSpeechProb: 0.49, confidence: 0.3 }), 'hello there');
});

test('the microphone check wants a real phrase', () => {
  assert.equal(gates.setupAccepted('yes'), false);
  assert.equal(gates.setupAccepted('Mia test'), true);
  assert.equal(gates.setupAccepted('okay'), true);
  assert.equal(gates.setupAccepted('no no no'), false);
});

test('a whisper file is ready only when the sizes match and the check passed', () => {
  assert.equal(gates.whisperReady(100, 40, true), false);
  assert.equal(gates.whisperReady(0, 0, true), false);
  assert.equal(gates.whisperReady(100, 100, false), false);
  assert.equal(gates.whisperReady(100, 100, true), true);
});

test('whisper json uses the same gates', () => {
  const repeated = JSON.stringify({
    transcription: [{ text: ' thanks thanks thanks', tokens: [{ text: ' thanks', p: 0.9 }] }]
  });
  assert.equal(gates.gateTranscript(gates.readWhisperResult(repeated)), null);
  const yes = JSON.stringify({
    transcription: [{ text: ' yes', no_speech_prob: 0.2, tokens: [{ text: ' yes', p: 0.8 }] }]
  });
  assert.equal(gates.gateTranscript(gates.readWhisperResult(yes)), 'yes');
  assert.equal(gates.readWhisperResult('{'), null);
});

test('the chat window does not receive the microphone', () => {
  assert.equal(gates.mediaAllowed(1, 'media', 0), false);
  assert.equal(gates.mediaAllowed(1, 'media', 2), false);
  assert.equal(gates.mediaAllowed(2, 'media', 2), true);
  assert.equal(gates.mediaAllowed(1, 'clipboard-read', 0), true);
});
