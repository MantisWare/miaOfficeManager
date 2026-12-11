'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const catalog = loadTs('src/shared/voiceCatalog.ts');

test('speech models are the named GPT voices plus listed tts ids', () => {
  const models = catalog.speechModelIds(['gpt-4o', 'tts-1', 'custom-tts-preview']);
  assert.deepEqual(models.slice(0, 3), ['tts-1', 'tts-1-hd', 'gpt-4o-mini-tts']);
  assert.equal(models.includes('gpt-4o'), false);
  assert.equal(models.includes('custom-tts-preview'), true);
  assert.equal(models.includes('tts-1-hd'), true);
});

test('voices follow the selected speech model', () => {
  assert.equal(catalog.voicesFor('gpt-4o-mini-tts').length, 11);
  assert.deepEqual(catalog.voicesFor('tts-1'), ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer']);
  assert.deepEqual(catalog.voicesFor('tts-1-hd'), catalog.voicesFor('tts-1'));
  assert.deepEqual(catalog.voicesFor('custom-tts-preview'), catalog.voicesFor('tts-1'));
});

test('speak is configured only with an accepted credential, a model, and a voice', () => {
  const ready = { credential: 'accepted', speechModel: 'tts-1', voice: 'nova' };
  assert.equal(catalog.voiceConfigured(ready), true);
  assert.equal(catalog.voiceConfigured({ ...ready, credential: 'unable' }), false);
  assert.equal(catalog.voiceConfigured({ ...ready, credential: 'none' }), false);
  assert.equal(catalog.voiceConfigured({ ...ready, speechModel: '' }), false);
  assert.equal(catalog.voiceConfigured({ ...ready, voice: '  ' }), false);
});

test('whisper catalog suggests small and lists the four multilingual files', () => {
  assert.equal(catalog.WHISPER_SUGGESTED, 'small');
  assert.deepEqual(catalog.WHISPER_MODELS.map((row) => row.file), [
    'ggml-tiny.bin', 'ggml-base.bin', 'ggml-small.bin', 'ggml-medium.bin'
  ]);
  assert.equal(catalog.whisperModel('small').file, 'ggml-small.bin');
  assert.equal(catalog.whisperModel('nope'), null);
});

test('the whisper CLI pin is a fixed tag, never latest', () => {
  const mac = catalog.whisperEnginePlan('darwin', 'arm64');
  assert.equal(mac.kind, 'source');
  assert.match(mac.url, /\/v1\.9\.6\.tar\.gz$/);
  assert.equal(mac.url.includes('latest'), false);
  const linux = catalog.whisperEnginePlan('linux', 'x64');
  assert.equal(linux.kind, 'archive');
  assert.match(linux.url, /\/b5907\/whisper-bin-ubuntu-x64\.tar\.gz$/);
  assert.equal(linux.bin, 'whisper-cli');
  const win = catalog.whisperEnginePlan('win32', 'x64');
  assert.equal(win.bin, 'whisper-cli.exe');
  assert.equal(catalog.whisperEnginePlan('linux', 'ia32'), null);
});
