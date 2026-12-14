/**
 * The local model is a process this app starts. Apple Silicon runs MLX.
 * Windows and Intel Macs run llama.cpp. Quit stops the process tree.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { createServer } from 'node:net';
import { freemem } from 'node:os';
import { join } from 'node:path';
import { readConfig, writeConfig } from './config';
import { engineBin, installLocalEngine, installLocalModel, setLocalDataDir, weightsPath, weightsReady } from './localDisk';
import { hardKillTree } from './procKill';
import { chatPath, openAiChatBody, readChatText, readGenerationSpeed, startupStillLoading, type LocalTurn } from '../shared/localChat';
import {
  chooseLocalModel, engineArchive, serverLaunch, suggestVisionModel, VISION_OFFERS, visionOffer, weightKind,
  type LocalAiMode, type WeightKind
} from '../shared/localCatalog';
import { applyLocalAction, localActions, localPhase, localReady, shouldBootLocal, type LocalAction, type LocalHold, type LocalPhase } from '../shared/localControl';
import { decodeTokensPerSecond, localTraceInput, tokensPerSecond, type ConsoleLine, type LocalTraceKind, type LocalTraceLine } from '../shared/localTrace';
import { consoleSnapshot, noteConsole } from './consoleFeed';

const TEXT_MS = 8_000;
const VISION_MS = 20_000;
const CPU_TEXT_MS = 60_000;
const CPU_VISION_MS = 90_000;
/** Qwen3.5's single token conv eval crashes Metal, and the GPU stays failed
 *  until the Mac restarts. The ordinary convolution does the same step. When
 *  Metal is already dead, the process runs on the CPU instead. */
const QWEN35_CONV_PATCH = [
  'try:',
  '    import mlx_vlm.models.qwen3_5.language as language',
  '    language.Qwen3_5GatedDeltaNet._causal_conv1d_decode = lambda self, conv_input: self.conv1d(conv_input)',
  'except Exception:',
  '    pass',
  'from mlx_vlm.server import main',
  'raise SystemExit(main())'
].join('\n');
const QWEN35_CPU_PATCH = [
  'import mlx.core as mx',
  'mx.set_default_device(mx.cpu)',
  QWEN35_CONV_PATCH
].join('\n');
const STARTUP_MS = 120_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export interface LocalStatus {
  mode: LocalAiMode;
  ready: boolean;
  vision: boolean;
  model: string | null;
  reason: string;
  phase: LocalPhase;
  actions: LocalAction[];
  format: 'MLX' | 'GGUF';
  pull: 'idle' | 'pulling' | 'done' | 'error';
  pullingId: string | null;
  pullError: string | null;
  pullReceived: number;
  pullTotal: number;
  /** What the current pull is doing. Null when nothing is installing. */
  pullTarget: 'engine' | 'model' | null;
  engineReady: boolean;
  engineSupported: boolean;
  freeBytes: number;
  suggestedId: string;
  selectedId: string | null;
  offers: Array<{
    id: string;
    label: string;
    repo: string;
    format: 'MLX' | 'GGUF';
    minFreeGb: number;
    suggested: boolean;
    installed: boolean;
    selected: boolean;
    fits: boolean;
  }>;
}

let hold: LocalHold = 'run';
let starting = false;
let child: { pid: number; port: number; modelId: string; modelPath: string; proc: ChildProcess } | null = null;
let pullState: LocalStatus['pull'] = 'idle';
let pullingId: string | null = null;
let pullError: string | null = null;
let pullReceived = 0;
let pullTotal = 0;
let pullTarget: LocalStatus['pullTarget'] = null;
let boot: Promise<boolean> | null = null;
/** After a failed call kills the sidecar, the next start is skipped so cloud
 *  is not blocked behind a fresh 120s ping. */
let skipNextStart = false;
let startGen = 0;
/** Metal rejected a tiny command, so the running model is on the CPU. */
let metalDown = false;
export function localTrace(): LocalTraceLine[] {
  return consoleSnapshot().lines.flatMap((line) => localLine(line));
}

function localLine(line: ConsoleLine): LocalTraceLine[] {
  if (line.tab !== 'local' || line.kind === 'log') return [];
  return [{ id: line.id, at: line.at, kind: line.kind, text: line.text }];
}

function trace(kind: LocalTraceKind, text: string, rate: number | null = null): void {
  noteConsole('local', kind, text, rate);
}

function replyRate(raw: unknown, started: number): number | null {
  const speed = readGenerationSpeed(raw);
  if (speed.perSecond !== null) return speed.perSecond;
  if (speed.tokens === null) return null;
  return tokensPerSecond(speed.tokens, Date.now() - started);
}

function watchEngine(stream: Readable | null): void {
  if (!stream) return;
  let pending = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    pending += chunk;
    const parts = pending.split('\n');
    pending = parts.pop() ?? '';
    for (const line of parts) {
      noteConsole('system', 'engine', line);
      const speed = decodeTokensPerSecond(line);
      if (speed !== null) noteConsole('local', 'status', '', speed);
    }
  });
}

export { setLocalDataDir };

function kind(): WeightKind {
  return weightKind(process.platform, process.arch);
}

function formatLabel(): LocalStatus['format'] {
  return kind() === 'mlx' ? 'MLX' : 'GGUF';
}

function modeOf(): LocalAiMode {
  try {
    const mode = readConfig().localAi?.mode;
    if (mode === 'off' || mode === 'on' || mode === 'auto') return mode;
  } catch { /* config not ready */ }
  return 'auto';
}

function selectedId(): string | null {
  try {
    const id = readConfig().localAi?.model;
    return visionOffer(id) ? id ?? null : null;
  } catch {
    return null;
  }
}

function downloadedIds(): string[] {
  const current = kind();
  return VISION_OFFERS.filter((offer) => weightsReady(offer.id, current)).map((offer) => offer.id);
}

function installedIds(): string[] {
  if (engineBin(kind()) === null) return [];
  return downloadedIds();
}

function alive(): boolean {
  if (!child) return false;
  try {
    process.kill(child.pid, 0);
    return true;
  } catch {
    child = null;
    return false;
  }
}

/** The running local model, when its process is still alive. */
export function localEngineProcess(): { pid: number; modelId: string } | null {
  if (!alive() || child === null) return null;
  return { pid: child.pid, modelId: child.modelId };
}

function killChild(): void {
  startGen += 1;
  boot = null;
  const pid = child?.pid;
  child = null;
  if (!pid) return;
  trace('status', 'The model stopped.');
  hardKillTree(pid);
}

function killChildFromFailure(): void {
  killChild();
  skipNextStart = true;
}

function phaseNow(installed: boolean): LocalPhase {
  return localPhase({ mode: modeOf(), hold, starting, alive: alive(), installed });
}

export function localStatus(): LocalStatus {
  const freeBytes = freemem();
  const suggested = suggestVisionModel(freeBytes);
  const chosen = selectedId();
  const installed = installedIds();
  const current = kind();
  const pick = chooseLocalModel(freeBytes, installed, chosen ?? undefined);
  const onDisk = chosen !== null && installed.includes(chosen);
  const phase = phaseNow(pick !== null);
  const running = phase === 'running' ? child?.modelId ?? null : null;
  return {
    mode: modeOf(),
    ready: localReady(phase) && running !== null,
    vision: localReady(phase) && running !== null,
    model: running,
    reason: phase,
    phase,
    actions: localActions(phase, pick !== null || onDisk || phase === 'running' || phase === 'paused'),
    format: formatLabel(),
    pull: pullState,
    pullingId,
    pullError,
    pullReceived,
    pullTotal,
    pullTarget,
    engineReady: engineBin(current) !== null,
    engineSupported: engineArchive(current, process.platform, process.arch) !== null,
    freeBytes,
    suggestedId: suggested.id,
    selectedId: chosen,
    offers: VISION_OFFERS.map((offer) => ({
      id: offer.id,
      label: offer.label,
      repo: current === 'mlx' ? offer.mlxRepo : offer.ggufRepo,
      format: formatLabel(),
      minFreeGb: Math.round(offer.minFreeBytes / (1024 * 1024 * 1024)),
      suggested: offer.id === suggested.id,
      installed: installed.includes(offer.id),
      selected: offer.id === chosen,
      fits: freeBytes >= offer.minFreeBytes
    }))
  };
}

export function setLocalMode(mode: LocalAiMode): LocalAiMode {
  const current = readConfig().localAi ?? {};
  writeConfig({ localAi: { ...current, mode } });
  if (mode === 'off') killChild();
  return mode;
}

/** Remember which vision model the owner picked. A different choice stops the running process. */
export function setLocalModel(id: string): boolean {
  const offer = visionOffer(id);
  if (!offer) return false;
  const previous = selectedId();
  const current = readConfig().localAi ?? {};
  writeConfig({ localAi: { ...current, model: id } });
  if (previous !== id) killChild();
  return true;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when a tiny Metal command succeeds. A dead GPU fails this and stays dead until restart. */
function metalAlive(python: string): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(python, ['-c', 'import mlx.core as mx\nmx.eval(mx.ones((2, 2)))\n'], {
      stdio: ['ignore', 'ignore', 'ignore'],
      windowsHide: true,
      env: { ...process.env, PYTHONUNBUFFERED: '1' }
    });
    const timer = setTimeout(() => { proc.kill(); resolve(false); }, 15_000);
    proc.once('error', () => { clearTimeout(timer); resolve(false); });
    proc.once('exit', (code) => { clearTimeout(timer); resolve(code === 0); });
  });
}

async function ping(port: number, model: string): Promise<boolean> {
  const prompt = 'Reply with the single word pong.';
  const messages: LocalTurn[] = [{ role: 'user', content: prompt }];
  const deadline = Date.now() + (metalDown ? 180_000 : STARTUP_MS);
  let noted = false;
  let heard = false;
  while (Date.now() < deadline) {
    if (!alive()) return false;
    try {
      const started = Date.now();
      const res = await fetch(`http://127.0.0.1:${port}${chatPath()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: openAiChatBody(model, messages, 16),
        signal: AbortSignal.timeout(metalDown ? CPU_TEXT_MS : 15_000)
      });
      if (startupStillLoading(res.status)) {
        heard = true;
        await res.arrayBuffer().catch(() => undefined);
        if (!noted) {
          trace('status', 'The model is still loading.');
          noted = true;
        }
        await sleep(500);
        continue;
      }
      trace('in', prompt);
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        trace('out', detail.includes('METAL')
          ? 'Metal failed while running the model. Restart the Mac, then start it again.'
          : `The model did not answer (${res.status}).`);
        return false;
      }
      const raw: unknown = await res.json();
      const text = readChatText(raw, 'openai');
      trace('out', text.length > 0 ? text : 'The model sent an empty reply.', replyRate(raw, started));
      return text.length > 0;
    } catch {
      if (!alive()) return false;
      if (!noted) {
        trace('status', 'Waiting for the model to load.');
        noted = true;
      }
      await sleep(500);
    }
  }
  if (alive()) trace('out', heard ? 'The model took too long to load.' : 'The model was not listening.');
  return false;
}

async function ensureEngine(): Promise<boolean> {
  const current = kind();
  if (engineBin(current)) return true;
  if (!engineArchive(current, process.platform, process.arch)) return false;
  try {
    await installLocalEngine(current);
  } catch {
    return false;
  }
  return engineBin(current) !== null;
}

async function ensureStarted(force = false): Promise<boolean> {
  if (skipNextStart) {
    skipNextStart = false;
    return false;
  }
  if (boot) return boot;
  const gen = (startGen += 1);
  boot = (async () => {
    if (!await ensureEngine()) return false;
    const ok = await startIfAllowed(force);
    return gen === startGen ? ok : false;
  })().finally(() => { if (gen === startGen) boot = null; });
  return boot;
}

async function startIfAllowed(force = false): Promise<boolean> {
  const mode = modeOf();
  if (mode === 'off' || hold !== 'run') return false;
  const freeBytes = freemem();
  const installed = installedIds();
  const chosen = selectedId();
  const picked = chosen !== null && installed.includes(chosen) && force
    ? visionOffer(chosen)
    : null;
  const pick = picked ? { id: picked.id, vision: true as const } : chooseLocalModel(freeBytes, installed, chosen ?? undefined);
  if (!pick) return false;
  if (alive() && child?.modelId === pick.id) return true;
  killChild();
  const current = kind();
  const bin = engineBin(current);
  const offer = visionOffer(pick.id);
  if (!bin || !offer) return false;
  const weightsDir = weightsPath(pick.id, current);
  starting = true;
  try {
    const port = await freePort();
    if (port <= 0) return false;
    const launch = serverLaunch(current, {
      port,
      bin,
      weightsDir,
      gguf: join(weightsDir, offer.ggufFile),
      mmproj: join(weightsDir, offer.mmprojFile)
    });
    const python = join(launch.command, '..', 'python');
    const mlx = current === 'mlx';
    metalDown = mlx ? !(await metalAlive(python)) : false;
    if (metalDown) trace('status', 'Metal is not responding. This model is running on the CPU until the Mac is restarted.');
    const proc = spawn(
      mlx ? python : launch.command,
      mlx ? ['-c', metalDown ? QWEN35_CPU_PATCH : QWEN35_CONV_PATCH, ...launch.args] : launch.args,
      {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        env: { ...process.env, PYTHONUNBUFFERED: '1' }
      }
    );
    const pid = proc.pid;
    if (!pid) { proc.kill(); return false; }
    child = { pid, port, modelId: pick.id, modelPath: weightsDir, proc };
    watchEngine(proc.stdout);
    watchEngine(proc.stderr);
    trace('status', `Starting ${offer.label}`);
    proc.once('exit', () => {
      if (child?.pid !== pid) return;
      child = null;
      trace('status', 'The model stopped.');
    });
    const ok = await ping(port, weightsDir);
    if (!ok || !alive()) {
      killChild();
      return false;
    }
    trace('status', `${offer.label} is running.`);
    return true;
  } finally {
    starting = false;
  }
}

/** After a restart, install the engine when it is missing, then start a downloaded model. */
export function bootLocal(): void {
  const downloaded = downloadedIds();
  const chosen = selectedId();
  if (!shouldBootLocal({
    mode: modeOf(),
    engineReady: engineBin(kind()) !== null,
    selectedId: chosen,
    installed: downloaded
  })) return;
  const pick = chosen !== null && downloaded.includes(chosen) ? chosen : downloaded[downloaded.length - 1];
  if (pick && selectedId() !== pick) setLocalModel(pick);
  void ensureStarted(true);
}

/** Start the server when a task is allowed to use it. Status polls do not start it. */
export async function localPrepare(): Promise<LocalStatus> {
  await ensureStarted();
  return localStatus();
}

export async function localComplete(prompt: string, images?: string[], opts?: { keepAlive?: boolean }): Promise<string | null> {
  const started = await ensureStarted();
  if (!started || !child) return null;
  const port = child.port;
  const model = child.modelPath;
  const messages: LocalTurn[] = [{
    role: 'user',
    content: prompt,
    ...(images && images.length > 0 ? { images } : {})
  }];
  const ms = images && images.length > 0
    ? (metalDown ? CPU_VISION_MS : VISION_MS)
    : (metalDown ? CPU_TEXT_MS : TEXT_MS);
  trace('in', localTraceInput(prompt, images?.length ?? 0));
  const sentAt = Date.now();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${chatPath()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: openAiChatBody(model, messages, 400),
      signal: AbortSignal.timeout(ms)
    });
    if (!res.ok) {
      trace('out', 'The model did not answer.');
      if (opts?.keepAlive !== true) killChildFromFailure();
      return null;
    }
    const raw: unknown = await res.json();
    const text = readChatText(raw, 'openai');
    const rate = replyRate(raw, sentAt);
    if (text.length === 0) {
      trace('out', 'The model sent an empty reply.', rate);
      if (opts?.keepAlive !== true) killChildFromFailure();
      return null;
    }
    trace('out', text, rate);
    return text;
  } catch {
    trace('out', 'The model did not answer.');
    if (opts?.keepAlive !== true) killChildFromFailure();
    return null;
  }
}

function failPull(error: unknown): void {
  pullState = 'error';
  pullTarget = null;
  const message = error instanceof Error ? error.message : '';
  const stderr = error && typeof error === 'object' && 'stderr' in error
    ? String((error as { stderr?: unknown }).stderr ?? '')
    : '';
  console.error('[local] install failed', message, stderr.slice(0, 600));
  pullError = message === 'weights' || message === 'unsupported' ? message : 'engine';
}

/** Install only the runtime. Model weights stay on the Download button. */
export function startLocalEngine(): { ok: boolean; error?: string } {
  const current = kind();
  if (!engineArchive(current, process.platform, process.arch)) return { ok: false, error: 'unsupported' };
  if (pullState === 'pulling') return { ok: true };
  if (engineBin(current)) return { ok: true };
  pullState = 'pulling';
  pullingId = null;
  pullTarget = 'engine';
  pullError = null;
  pullReceived = 0;
  pullTotal = 0;
  void installLocalEngine(current).then(() => {
    pullState = 'done';
    pullTarget = null;
  }).catch(failPull);
  return { ok: true };
}

export function startLocalPull(id: string): { ok: boolean; model: string | null; error?: string } {
  const offer = visionOffer(id);
  if (!offer) return { ok: false, model: null, error: 'unknown' };
  if (pullState === 'pulling') return { ok: true, model: pullingId };
  const current = kind();
  if (!engineArchive(current, process.platform, process.arch)) return { ok: false, model: offer.id, error: 'unsupported' };
  if (!engineBin(current)) return { ok: false, model: offer.id, error: 'engine' };
  pullState = 'pulling';
  pullingId = offer.id;
  pullTarget = 'model';
  pullError = null;
  pullReceived = 0;
  pullTotal = 0;
  void installLocalModel(offer, current, (received, total) => {
    pullReceived = received;
    pullTotal = total;
  }).then(() => {
    pullState = 'done';
    pullingId = null;
    pullTarget = null;
  }).catch(failPull);
  return { ok: true, model: offer.id };
}

export async function localCommand(action: LocalAction): Promise<{ ok: boolean }> {
  const next = applyLocalAction(action);
  hold = next.hold;
  // Owner Start/Restart must not be swallowed by a post-failure skip.
  if (next.start) skipNextStart = false;
  if (next.kill) killChild();
  if (next.start) await ensureStarted(true);
  return { ok: true };
}

/** Quit. Safe to call more than once. The next launch follows Settings again. */
export function shutdownLocal(): void {
  applyLocalAction('shutdown');
  killChild();
}

export function readImageBase64(file: string): string | null {
  try {
    const buf = readFileSync(file);
    if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return null;
    return buf.toString('base64');
  } catch {
    return null;
  }
}
