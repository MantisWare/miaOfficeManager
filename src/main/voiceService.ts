/**
 * Voice IPC for Mia. The speech key never leaves this process.
 * One session owns the microphone, Whisper, and playback.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow, type IpcMain } from 'electron';
import {
  speechModelIds, voiceConfigOf, voiceConfigured, voicesFor, whisperModel,
  type VoiceConfig, type VoiceProgress, type VoicePublicStatus
} from '../shared/voiceCatalog';
import { gateTranscript, setupAccepted, whisperReady, type HeardTranscript } from '../shared/voiceGates';
import {
  claimSend, conversationOn, dropStale, idleTurn, playbackBegan, playbackEnded, preemptSend, sampleAllowed,
  startListening, startSpeaking, type VoiceTurn
} from '../shared/voiceSession';
import { readConfig, writeConfig } from './config';
import { deleteSecret, getSecret, hasSecret, setSecret } from './integrations';
import { playWav, stopPlayback } from './voicePlayback';
import {
  SPEECH_SECRET, chooseSpeechToken, codexSpeechToken, credentialAfterProbe,
  listSpeechModels, synthesizeSpeech, type SpeechChoice, type SpeechFetch
} from './voiceSpeech';
import { summarizeForSpeech } from './voiceSummary';
import {
  captureContentsId, closeCapture, createSegmenter, registerCaptureIpc, setPcmHandler, startCaptureWindow,
  stopCaptureTracks, type CaptureOpen
} from './voiceCapture';
import { installWhisper, stopWhisper, transcribeWav, whisperInstallState, type WhisperError } from './voiceWhisper';

type ListenMode = 'conversation' | 'dictation' | 'setup';
type SetupResult = 'ok' | 'setup' | 'permission' | 'busy' | 'missing' | 'engine' | 'transcribe';

export interface VoiceHost {
  fileOwnerAsk: (text: string) => { ok: true; id: string; workOrder: string } | { ok: false };
}

let turn: VoiceTurn = idleTurn();
let listedModels: string[] = [];
let probedFor: string | null = null;
let listenTimer: ReturnType<typeof setTimeout> | null = null;
let epoch = 0;
let segmenter: { push: (pcm: Int16Array) => void } | null = null;
let voiceHost: VoiceHost | null = null;
let setupWait: ((result: SetupResult) => void) | null = null;

const fetchFn: SpeechFetch = (url, init) => fetch(url, init);

function readCodexToken(): string | null {
  const file = join(homedir(), '.codex', 'auth.json');
  if (!existsSync(file)) return null;
  try {
    return codexSpeechToken(JSON.parse(readFileSync(file, 'utf8')) as unknown);
  } catch {
    return null;
  }
}

function speechChoice(): SpeechChoice | null {
  return chooseSpeechToken(getSecret(SPEECH_SECRET) ?? null, readCodexToken());
}

function markOf(choice: SpeechChoice): string {
  return `${choice.source}:${createHash('sha256').update(choice.token).digest('hex')}`;
}

function rememberCredential(credential: 'none' | 'accepted' | 'unable'): void {
  const saved = voiceConfigOf(readConfig().voice);
  const speak = credential === 'accepted' ? saved.speak : false;
  if (saved.credential === credential && saved.speak === speak) return;
  writeConfig({ voice: { ...saved, credential, speak } });
  if (saved.speak === true && speak !== true) stopVoiceSession();
}

async function probe(): Promise<void> {
  const choice = speechChoice();
  if (!choice) {
    listedModels = [];
    probedFor = null;
    rememberCredential('none');
    return;
  }
  const mark = markOf(choice);
  const saved = voiceConfigOf(readConfig().voice);
  if (probedFor === mark && saved.credential === 'accepted') return;
  const listed = await listSpeechModels(fetchFn, choice.token);
  if (listed.ok) {
    listedModels = listed.models;
    rememberCredential('accepted');
    probedFor = mark;
    return;
  }
  if (credentialAfterProbe(listed) === 'unable') {
    rememberCredential('unable');
    probedFor = mark;
    return;
  }
}

function savedVoice(): Required<VoiceConfig> {
  return voiceConfigOf(readConfig().voice);
}

export function voiceStatus(): VoicePublicStatus {
  const saved = savedVoice();
  const disk = whisperInstallState(saved.whisperId);
  const installed = disk.manifest > 0 && disk.bytes === disk.manifest;
  let ready = saved.whisperReady;
  if (ready && !installed) {
    ready = false;
    writeConfig({ voice: { ...saved, whisperReady: false } });
  }
  const keySaved = hasSecret(SPEECH_SECRET);
  const codex = readCodexToken() !== null;
  const speechModel = saved.speechModel;
  const models = listedModels.length > 0 ? listedModels : speechModelIds([]);
  return {
    credential: saved.credential,
    source: keySaved ? 'key' : codex ? 'codex' : 'none',
    hasKey: keySaved,
    codexAvailable: codex,
    speechModel,
    voiceName: saved.voiceName,
    models,
    voices: voicesFor(speechModel.length > 0 ? speechModel : 'tts-1'),
    speak: saved.speak,
    configured: voiceConfigured({ credential: saved.credential, speechModel, voice: saved.voiceName }),
    listenPaused: saved.listenPaused,
    whisperId: saved.whisperId,
    whisperReady: ready,
    whisperInstalled: installed,
    phase: turn.phase
  };
}

function broadcast(channel: string, payload: unknown): void {
  const captureId = captureContentsId();
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.id === captureId) continue;
    try { win.webContents.send(channel, payload); } catch { /* closing */ }
  }
}

function publish(): void {
  broadcast('voice:state', voiceStatus());
}

function conversationNow(): boolean {
  const saved = savedVoice();
  return conversationOn({ speak: saved.speak, whisperReady: saved.whisperReady, listenPaused: saved.listenPaused });
}

function clearListenTimer(): void {
  if (listenTimer) clearTimeout(listenTimer);
  listenTimer = null;
}

function finishSetup(result: SetupResult): void {
  if (!setupWait) return;
  const wait = setupWait;
  setupWait = null;
  wait(result);
}

function closeMic(): void {
  epoch += 1;
  segmenter = null;
  stopCaptureTracks();
}

function releaseIfWaiting(): void {
  if (turn.phase !== 'thinking') return;
  turn = { ...turn, sending: false, phase: 'idle', playbackStarted: false };
  publish();
  if (conversationNow()) void openMic('conversation');
}

function finishPlayback(played: boolean, generation: number): void {
  if (dropStale(turn, generation)) return;
  clearListenTimer();
  const heard = played ? playbackBegan(turn) : turn;
  const ended = playbackEnded(heard, { conversation: conversationNow() });
  turn = ended.turn;
  publish();
  if (ended.listenAfterMs === null) return;
  const wait = ended.listenAfterMs;
  listenTimer = setTimeout(() => {
    listenTimer = null;
    if (turn.phase !== 'listening') return;
    if (!conversationNow()) {
      turn = { ...turn, phase: 'idle' };
      publish();
      return;
    }
    void openMic('conversation');
  }, wait);
}

async function openMic(next: ListenMode): Promise<CaptureOpen | 'busy'> {
  if (turn.phase === 'speaking' || turn.phase === 'thinking' || turn.phase === 'transcribing') return 'busy';
  closeMic();
  const mine = epoch;
  const started = startListening(turn);
  if (!started) return 'busy';
  turn = started;
  const gen = turn.generation;
  segmenter = createSegmenter({
    onUtterance: (wav) => { void handleAudio(next, mine, gen, wav); },
    onSilence: () => { handleQuiet(next, mine, gen); }
  });
  publish();
  const opened = await startCaptureWindow();
  if (epoch !== mine || dropStale(turn, gen)) return 'stopped';
  if (opened !== 'ok') {
    closeMic();
    turn = { ...turn, phase: 'idle', sending: false };
    if (opened === 'denied') {
      const saved = savedVoice();
      writeConfig({ voice: { ...saved, whisperReady: false } });
    }
    publish();
    return opened;
  }
  return 'ok';
}

function handleQuiet(next: ListenMode, mine: number, gen: number): void {
  if (epoch !== mine || dropStale(turn, gen)) return;
  if (next === 'conversation') return;
  closeMic();
  turn = { ...turn, phase: 'idle', sending: false };
  publish();
  if (next === 'setup') finishSetup('setup');
}

async function afterMiss(next: ListenMode): Promise<void> {
  if (next === 'conversation' && conversationNow() && turn.phase !== 'speaking' && turn.phase !== 'thinking') {
    await openMic('conversation');
    return;
  }
  if (turn.phase === 'transcribing') {
    turn = { ...turn, phase: 'idle', sending: false };
    publish();
  }
}

function finishCheck(heard: HeardTranscript | null): void {
  const saved = savedVoice();
  const state = whisperInstallState(saved.whisperId);
  const accepted = heard !== null && setupAccepted(heard.text);
  const ready = whisperReady(state.manifest, state.bytes, accepted);
  writeConfig({ voice: { ...saved, whisperReady: ready } });
  turn = { ...turn, phase: 'idle', sending: false };
  publish();
  if (heard === null) finishSetup('transcribe');
  else if (ready) finishSetup('ok');
  else finishSetup(state.manifest > 0 && state.bytes === state.manifest ? 'setup' : 'missing');
  if (ready && conversationNow()) void openMic('conversation');
}

async function fileUtterance(text: string, gen: number): Promise<void> {
  const claimed = claimSend(turn);
  if (!claimed || dropStale(claimed, gen)) {
    await afterMiss('conversation');
    return;
  }
  turn = { ...claimed, phase: 'thinking' };
  publish();
  const filed = voiceHost?.fileOwnerAsk(text.slice(0, 20_000)) ?? { ok: false as const };
  if (dropStale(turn, gen)) return;
  if (filed.ok !== true) {
    turn = { ...turn, sending: false, phase: 'idle' };
    publish();
    if (conversationNow()) await openMic('conversation');
    return;
  }
  broadcast('voice:asked', { id: filed.id, text, workOrder: filed.workOrder });
}

async function handleAudio(next: ListenMode, mine: number, gen: number, wav: Buffer): Promise<void> {
  if (epoch !== mine || dropStale(turn, gen)) return;
  closeMic();
  turn = { ...turn, phase: 'transcribing', sending: false, playbackStarted: false };
  publish();
  const id = savedVoice().whisperId;
  let heard: HeardTranscript | null = null;
  try { heard = await transcribeWav(id, wav); } catch { heard = null; }
  if (epoch !== mine || dropStale(turn, gen)) return;
  if (next === 'setup') {
    finishCheck(heard);
    return;
  }
  const gated = heard ? gateTranscript(heard) : null;
  if (!gated) {
    await afterMiss(next);
    return;
  }
  if (next === 'dictation') {
    broadcast('voice:dictation', gated);
    turn = { ...turn, phase: 'idle', sending: false };
    publish();
    if (conversationNow()) await openMic('conversation');
    return;
  }
  await fileUtterance(gated, gen);
}

export function stopVoiceSession(): void {
  finishSetup('busy');
  clearListenTimer();
  closeMic();
  closeCapture();
  stopPlayback();
  stopWhisper();
  turn = { ...idleTurn(), generation: turn.generation + 1 };
  publish();
}

function preemptVoice(): void {
  clearListenTimer();
  closeMic();
  stopPlayback();
  const next = preemptSend(turn);
  turn = savedVoice().speak === true ? next : { ...next, phase: 'idle', sending: false };
  publish();
}

/** Speak one new owner reply. Older replies and a newer question are skipped. */
export async function speakOwnerReply(input: {
  body: string;
  inReplyTo: string;
  latestOwnerId: string | null;
  writer?: 'local' | 'cloud';
}): Promise<void> {
  const generation = turn.generation;
  const writer = input.writer === 'local' ? 'local' : 'cloud';
  try {
    const saved = savedVoice();
    if (!saved.speak) {
      if (!dropStale(turn, generation)) releaseIfWaiting();
      return;
    }
    if (input.latestOwnerId && input.inReplyTo !== input.latestOwnerId) {
      if (!dropStale(turn, generation) && turn.phase === 'thinking') {
        turn = { ...turn, sending: false, phase: 'idle', playbackStarted: false };
        publish();
      }
      return;
    }
    const choice = speechChoice();
    if (!choice || saved.speechModel.length === 0 || saved.voiceName.length === 0) {
      releaseIfWaiting();
      return;
    }
    clearListenTimer();
    closeMic();
    turn = startSpeaking(turn);
    publish();
    const text = await summarizeForSpeech(input.body, writer);
    if (dropStale(turn, generation)) return;
    if (savedVoice().speak !== true) {
      finishPlayback(false, generation);
      return;
    }
    if (text.length === 0) {
      finishPlayback(false, generation);
      return;
    }
    const audio = await synthesizeSpeech(fetchFn, choice.token, {
      model: saved.speechModel,
      voice: saved.voiceName,
      input: text
    });
    if (dropStale(turn, generation)) return;
    if (!audio.ok) {
      if (audio.unable) {
        probedFor = null;
        rememberCredential('unable');
      }
      finishPlayback(false, generation);
      return;
    }
    const played = await playWav(audio.wav);
    finishPlayback(played, generation);
  } catch {
    finishPlayback(false, generation);
  }
}

async function checkMicrophone(): Promise<{ ok: boolean; error?: SetupResult; status: VoicePublicStatus }> {
  if (setupWait || turn.phase === 'speaking' || turn.phase === 'thinking' || turn.phase === 'transcribing') {
    return { ok: false, error: 'busy', status: voiceStatus() };
  }
  const saved = savedVoice();
  const state = whisperInstallState(saved.whisperId);
  if (state.manifest <= 0 || state.bytes !== state.manifest) return { ok: false, error: 'missing', status: voiceStatus() };
  if (state.engine !== true) return { ok: false, error: 'engine', status: voiceStatus() };
  const result = await new Promise<SetupResult>((resolve) => {
    setupWait = resolve;
    void openMic('setup').then((opened) => {
      if (opened === 'ok') return;
      finishSetup(opened === 'denied' ? 'permission' : 'busy');
    });
  });
  return { ok: result === 'ok', ...(result === 'ok' ? {} : { error: result }), status: voiceStatus() };
}

async function toggleDictation(): Promise<{ ok: boolean; error?: 'permission' | 'busy'; status: VoicePublicStatus }> {
  const saved = savedVoice();
  if (saved.speak === true || saved.whisperReady !== true) return { ok: false, status: voiceStatus() };
  if (turn.phase === 'listening') {
    closeMic();
    turn = { ...idleTurn(), generation: turn.generation + 1 };
    publish();
    return { ok: true, status: voiceStatus() };
  }
  if (turn.phase === 'transcribing' || turn.phase === 'speaking' || turn.phase === 'thinking') {
    return { ok: false, error: 'busy', status: voiceStatus() };
  }
  const opened = await openMic('dictation');
  if (opened === 'denied') return { ok: false, error: 'permission', status: voiceStatus() };
  return { ok: opened === 'ok', status: voiceStatus() };
}

async function setListening(on: boolean): Promise<{ ok: true; status: VoicePublicStatus }> {
  const saved = savedVoice();
  writeConfig({ voice: { ...saved, listenPaused: on !== true } });
  if (on !== true) {
    clearListenTimer();
    if (turn.phase === 'listening' || turn.phase === 'transcribing') {
      closeMic();
      turn = { ...idleTurn(), generation: turn.generation + 1 };
    }
    publish();
    return { ok: true, status: voiceStatus() };
  }
  if (conversationNow()) await openMic('conversation');
  publish();
  return { ok: true, status: voiceStatus() };
}

export function registerVoiceIpc(ipc: IpcMain, host: VoiceHost): void {
  voiceHost = host;
  registerCaptureIpc(ipc);
  setPcmHandler((pcm) => {
    if (turn.phase !== 'listening' || !segmenter) return;
    segmenter.push(pcm);
  });

  ipc.handle('voice:status', async () => {
    await probe();
    return voiceStatus();
  });

  ipc.handle('voice:setKey', async (_evt, key: unknown) => {
    if (typeof key !== 'string' || key.trim().length < 8) return { ok: false as const };
    const saved = setSecret(SPEECH_SECRET, key.trim());
    if (!saved.ok) return { ok: false as const, error: saved.error };
    probedFor = null;
    await probe();
    publish();
    return { ok: true as const, status: voiceStatus() };
  });

  ipc.handle('voice:clearKey', async () => {
    deleteSecret(SPEECH_SECRET);
    probedFor = null;
    await probe();
    publish();
    return { ok: true as const, status: voiceStatus() };
  });

  ipc.handle('voice:setSpeech', (_evt, payload: unknown) => {
    const body = (payload ?? {}) as { speechModel?: unknown; voiceName?: unknown };
    const speechModel = typeof body.speechModel === 'string' ? body.speechModel.trim() : '';
    const voiceName = typeof body.voiceName === 'string' ? body.voiceName.trim() : '';
    const allowed = listedModels.length > 0 ? listedModels : speechModelIds([]);
    if (!allowed.includes(speechModel)) return { ok: false as const };
    if (!voicesFor(speechModel).includes(voiceName)) return { ok: false as const };
    const saved = savedVoice();
    writeConfig({ voice: { ...saved, speechModel, voiceName } });
    publish();
    return { ok: true as const, status: voiceStatus() };
  });

  ipc.handle('voice:setSpeak', (_evt, on: unknown) => {
    const saved = savedVoice();
    if (on !== true) {
      writeConfig({ voice: { ...saved, speak: false } });
      stopVoiceSession();
      return { ok: true as const, status: voiceStatus() };
    }
    if (!voiceConfigured({ credential: saved.credential, speechModel: saved.speechModel, voice: saved.voiceName })) {
      return { ok: false as const, status: voiceStatus() };
    }
    writeConfig({ voice: { ...saved, speak: true } });
    publish();
    if (conversationNow()) void openMic('conversation');
    return { ok: true as const, status: voiceStatus() };
  });

  ipc.handle('voice:sample', async (_evt, line: unknown) => {
    if (!sampleAllowed(turn.phase)) return { ok: false as const, error: 'busy' as const };
    const saved = savedVoice();
    const choice = speechChoice();
    const input = typeof line === 'string' ? line.trim().slice(0, 400) : '';
    if (!choice || saved.credential === 'unable' || saved.speechModel.length === 0 || saved.voiceName.length === 0 || input.length === 0) {
      return { ok: false as const, error: 'speech' as const };
    }
    clearListenTimer();
    closeMic();
    turn = startSpeaking({ ...turn, generation: turn.generation + 1 });
    const generation = turn.generation;
    publish();
    const audio = await synthesizeSpeech(fetchFn, choice.token, {
      model: saved.speechModel,
      voice: saved.voiceName,
      input
    });
    if (!audio.ok) {
      if (audio.unable) {
        probedFor = null;
        rememberCredential('unable');
      }
      finishPlayback(false, generation);
      return { ok: false as const, error: audio.unable ? 'unable' as const : 'speech' as const, status: voiceStatus() };
    }
    if (dropStale(turn, generation)) return { ok: false as const, error: 'busy' as const, status: voiceStatus() };
    const played = await playWav(audio.wav);
    finishPlayback(played, generation);
    return played
      ? { ok: true as const, status: voiceStatus() }
      : { ok: false as const, error: 'playback' as const, status: voiceStatus() };
  });

  ipc.handle('voice:setWhisper', (_evt, id: unknown) => {
    if (typeof id !== 'string' || !whisperModel(id)) return { ok: false as const, status: voiceStatus() };
    const saved = savedVoice();
    if (saved.whisperId === id) return { ok: true as const, status: voiceStatus() };
    if (turn.phase !== 'speaking') {
      closeMic();
      clearListenTimer();
      turn = { ...idleTurn(), generation: turn.generation + 1 };
    }
    writeConfig({ voice: { ...saved, whisperId: id, whisperReady: false } });
    publish();
    return { ok: true as const, status: voiceStatus() };
  });

  ipc.handle('voice:downloadWhisper', async (_evt, id: unknown) => {
    if (typeof id !== 'string' || !whisperModel(id)) return { ok: false as const, error: 'unsupported' as const, status: voiceStatus() };
    const saved = savedVoice();
    if (saved.whisperId !== id) writeConfig({ voice: { ...saved, whisperId: id, whisperReady: false } });
    const result = await installWhisper(id, (progress: VoiceProgress) => broadcast('voice:progress', progress));
    publish();
    return result.ok
      ? { ok: true as const, status: voiceStatus() }
      : { ok: false as const, error: result.error, status: voiceStatus() };
  });

  ipc.handle('voice:checkMic', () => checkMicrophone());

  ipc.handle('voice:dictate', () => toggleDictation());

  ipc.handle('voice:setListen', (_evt, on: unknown) => setListening(on === true));

  ipc.handle('voice:preempt', () => {
    preemptVoice();
    return { ok: true as const };
  });
}
