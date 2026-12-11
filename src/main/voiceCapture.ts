/**
 * Hidden microphone window. The chat window never calls getUserMedia.
 * Tracks are stopped before Mia speaks. This file does not transcribe.
 */
import { BrowserWindow, type IpcMain, type IpcMainEvent } from 'electron';
import { join } from 'node:path';

const RATE = 16000;
const PRE_ROLL = Math.round(0.24 * RATE);
const SILENCE = Math.round(0.8 * RATE);
const MAX = 12 * RATE;
const LOUD = 800;

let captureWin: BrowserWindow | null = null;
let startSerial = 0;
let pending: { serial: number; resolve: (result: CaptureOpen) => void } | null = null;
let pcmHandler: ((pcm: Int16Array) => void) | null = null;

export type CaptureOpen = 'ok' | 'denied' | 'stopped';

export function captureContentsId(): number {
  if (!captureWin || captureWin.isDestroyed()) return 0;
  return captureWin.webContents.id;
}

export function setPcmHandler(handler: (pcm: Int16Array) => void): void {
  pcmHandler = handler;
}

function settle(result: CaptureOpen): void {
  if (!pending) return;
  const current = pending;
  pending = null;
  current.resolve(result);
}

function ensureWindow(): BrowserWindow {
  if (captureWin && !captureWin.isDestroyed()) return captureWin;
  const win = new BrowserWindow({
    show: false,
    focusable: false,
    skipTaskbar: true,
    width: 320,
    height: 240,
    webPreferences: {
      preload: join(__dirname, '../preload/capture.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  win.on('closed', () => {
    if (captureWin === win) captureWin = null;
  });
  win.webContents.on('did-fail-load', () => settle('denied'));
  void win.loadFile(join(__dirname, 'voice-capture.html'));
  captureWin = win;
  return win;
}

/** Opens the microphone. The page asks for permission only after this send. */
export function startCaptureWindow(): Promise<CaptureOpen> {
  const win = ensureWindow();
  const serial = ++startSerial;
  if (pending) settle('stopped');
  return new Promise((resolve) => {
    pending = { serial, resolve };
    const send = (): void => {
      if (!captureWin || captureWin.isDestroyed() || startSerial !== serial) {
        if (pending?.serial === serial) settle('stopped');
        return;
      }
      captureWin.webContents.send('voice:capture-cmd', 'start');
    };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
    else send();
    setTimeout(() => {
      if (pending?.serial !== serial) return;
      try { win.webContents.send('voice:capture-cmd', 'stop'); } catch { /* closing */ }
      settle('denied');
    }, 15_000);
  });
}

/** Stops the tracks. The window stays so the next listen does not reload the page. */
export function stopCaptureTracks(): void {
  startSerial += 1;
  if (pending) settle('stopped');
  if (!captureWin || captureWin.isDestroyed()) return;
  try { captureWin.webContents.send('voice:capture-cmd', 'stop'); } catch { /* closing */ }
}

export function closeCapture(): void {
  stopCaptureTracks();
  if (!captureWin || captureWin.isDestroyed()) return;
  captureWin.destroy();
  captureWin = null;
}

function fromCapture(event: IpcMainEvent): boolean {
  return event.sender.id === captureContentsId();
}

function toPcm(raw: unknown): Int16Array | null {
  if (raw instanceof ArrayBuffer) {
    const bytes = raw.byteLength - (raw.byteLength % 2);
    if (bytes <= 0) return null;
    return new Int16Array(raw.slice(0, bytes));
  }
  if (ArrayBuffer.isView(raw)) {
    const view = raw as ArrayBufferView;
    const bytes = view.byteLength - (view.byteLength % 2);
    if (bytes <= 0) return null;
    return new Int16Array(view.buffer.slice(view.byteOffset, view.byteOffset + bytes));
  }
  return null;
}

export function registerCaptureIpc(ipc: IpcMain): void {
  ipc.on('voice:pcm', (event, raw: unknown) => {
    if (!fromCapture(event)) return;
    const pcm = toPcm(raw);
    if (pcm && pcmHandler) pcmHandler(pcm);
  });
  ipc.on('voice:capture-ready', (event) => {
    if (!fromCapture(event)) return;
    settle('ok');
  });
  ipc.on('voice:capture-denied', (event) => {
    if (!fromCapture(event)) return;
    settle('denied');
  });
}

function frameLoud(pcm: Int16Array): boolean {
  if (pcm.length === 0) return false;
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 1) {
    const sample = pcm[i] ?? 0;
    sum += sample * sample;
  }
  return Math.sqrt(sum / pcm.length) >= LOUD;
}

function encodeWav(pcm: Int16Array): Buffer {
  const data = Buffer.from(new Int16Array(pcm).buffer);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export function createSegmenter(events: {
  onUtterance: (wav: Buffer) => void;
  onSilence: () => void;
}): { push: (pcm: Int16Array) => void } {
  let chunks: Int16Array[] = [];
  let samples = 0;
  let idle = 0;
  let speech = false;
  let quiet = 0;
  let done = false;

  const reset = (): void => {
    chunks = [];
    samples = 0;
    idle = 0;
    speech = false;
    quiet = 0;
  };

  const take = (): Buffer => {
    const pcm = new Int16Array(samples);
    let offset = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }
    reset();
    return encodeWav(pcm);
  };

  const trim = (): void => {
    while (samples > PRE_ROLL && chunks.length > 1) {
      const first = chunks[0];
      if (!first) break;
      if (samples - first.length < PRE_ROLL) break;
      chunks.shift();
      samples -= first.length;
    }
  };

  return {
    push: (pcm: Int16Array): void => {
      if (done || pcm.length === 0) return;
      chunks.push(pcm);
      samples += pcm.length;
      const loud = frameLoud(pcm);
      if (!speech) {
        if (loud) speech = true;
        else {
          idle += pcm.length;
          trim();
          if (idle >= MAX) {
            reset();
            events.onSilence();
          }
          return;
        }
      }
      if (loud) quiet = 0;
      else quiet += pcm.length;
      if (quiet >= SILENCE || samples >= MAX) {
        done = true;
        events.onUtterance(take());
      }
    }
  };
}
