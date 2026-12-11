'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const speech = loadTs('src/main/voiceSpeech.ts');

test('an API key is used before a Codex token', () => {
  const chosen = speech.chooseSpeechToken('sk-office', 'codex-token');
  assert.equal(chosen.source, 'key');
  assert.equal(chosen.token, 'sk-office');
  assert.equal(speech.chooseSpeechToken('  ', 'codex-token').source, 'codex');
  assert.equal(speech.chooseSpeechToken('', ''), null);
});

test('Codex speech token is one field, never the whole file', () => {
  assert.equal(speech.codexSpeechToken({ OPENAI_API_KEY: 'sk-from-file' }), 'sk-from-file');
  assert.equal(speech.codexSpeechToken({ tokens: { access_token: 'oa-access' } }), 'oa-access');
  assert.equal(speech.codexSpeechToken({ tokens: { refresh_token: 'refresh' } }), null);
  assert.equal(speech.codexSpeechToken(null), null);
});

test('a models request that succeeds marks the credential accepted', async () => {
  const result = await speech.listSpeechModels(async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/models');
    assert.equal(init.headers.Authorization, 'Bearer sk-office');
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ id: 'gpt-4o' }, { id: 'tts-1' }] })
    };
  }, 'sk-office');
  assert.equal(result.ok, true);
  assert.equal(result.models.includes('gpt-4o'), false);
  assert.equal(result.models.includes('tts-1'), true);
  assert.equal(speech.credentialAfterProbe(result), 'accepted');
});

test('speech 401 is unable and the result does not contain the key', async () => {
  let body = null;
  const result = await speech.synthesizeSpeech(async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/audio/speech');
    body = JSON.parse(init.body);
    return { ok: false, status: 401, text: async () => 'unauthorized sk-secret' };
  }, 'sk-secret', { model: 'tts-1', voice: 'alloy', input: 'Hi' });
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.equal(result.unable, true);
  assert.equal(JSON.stringify(result).includes('sk-secret'), false);
  assert.deepEqual(body, { model: 'tts-1', voice: 'alloy', input: 'Hi', response_format: 'wav' });
  assert.equal(speech.credentialAfterProbe(result), 'unable');
});

test('an unknown speech model is unable, and a network failure is not', async () => {
  const unknown = await speech.synthesizeSpeech(async () => ({
    ok: false,
    status: 404,
    text: async () => '{"error":{"code":"model_not_found"}}'
  }), 'sk-office', { model: 'tts-missing', voice: 'alloy', input: 'Hi' });
  assert.equal(unknown.unable, true);
  const down = await speech.listSpeechModels(async () => { throw new Error('offline'); }, 'sk-office');
  assert.equal(down.ok, false);
  assert.equal(down.unable, false);
  assert.equal(speech.credentialAfterProbe(down), 'none');
});
