'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const session = loadTs('src/shared/voiceSession.ts');
const catalog = loadTs('src/shared/voiceCatalog.ts');

test('speaking starts quiet and a stale generation is dropped', () => {
  const speaking = session.startSpeaking(session.idleTurn());
  assert.equal(speaking.phase, 'speaking');
  assert.equal(speaking.playbackStarted, false);
  const began = session.playbackBegan(speaking);
  assert.equal(session.dropStale(began, 0), false);
  const preempted = session.preemptSend(began);
  assert.equal(session.dropStale(preempted, 0), true);
  assert.equal(preempted.generation, 1);
});

test('speak-only does not listen, and conversation waits only after audio', () => {
  const speaking = session.playbackBegan(session.startSpeaking(session.idleTurn()));
  assert.equal(session.playbackEnded(speaking, { conversation: false }).listenAfterMs, null);
  assert.equal(session.playbackEnded(speaking, { conversation: true }).listenAfterMs, 300);
  const silent = session.startSpeaking(session.idleTurn());
  assert.equal(session.playbackEnded(silent, { conversation: true }).listenAfterMs, 0);
});

test('a sample is refused while thinking or speaking', () => {
  assert.equal(session.sampleAllowed('idle'), true);
  assert.equal(session.sampleAllowed('listening'), true);
  assert.equal(session.sampleAllowed('transcribing'), false);
  assert.equal(session.sampleAllowed('thinking'), false);
  assert.equal(session.sampleAllowed('speaking'), false);
});

test('listening waits out speech, and only one send is in flight', () => {
  const speaking = session.startSpeaking(session.idleTurn());
  assert.equal(session.startListening(speaking), null);
  assert.equal(session.startListening({ ...session.idleTurn(), phase: 'transcribing' }), null);
  const listening = session.startListening(session.idleTurn());
  assert.equal(listening.phase, 'listening');
  const claimed = session.claimSend(listening);
  assert.ok(claimed);
  assert.equal(session.claimSend(claimed), null);
  const preempted = session.preemptSend(claimed);
  assert.equal(preempted.generation, listening.generation + 1);
  assert.equal(session.dropStale(preempted, listening.generation), true);
  assert.equal(preempted.phase, 'thinking');
});

test('conversation needs speaking, whisper, and an open microphone', () => {
  const ready = { speak: true, whisperReady: true, listenPaused: false };
  assert.equal(session.conversationOn(ready), true);
  assert.equal(session.conversationOn({ ...ready, listenPaused: true }), false);
  assert.equal(session.conversationOn({ ...ready, whisperReady: false }), false);
  assert.equal(session.conversationOn({ ...ready, speak: false }), false);
  const speaking = session.playbackBegan(session.startSpeaking(session.idleTurn()));
  assert.equal(session.playbackEnded(speaking, { conversation: true }).listenAfterMs, 300);
  assert.equal(session.playbackEnded(speaking, { conversation: false }).listenAfterMs, null);
});

test('speak stays off until voice is configured', () => {
  const saved = catalog.voiceConfigOf({ speak: true, credential: 'none', speechModel: 'tts-1', voiceName: 'nova' });
  assert.equal(saved.speak, false);
  assert.equal(catalog.voiceConfigured({ credential: 'none', speechModel: 'tts-1', voice: 'nova' }), false);
});
