/**
 * Local Whisper weights and one pinned whisper.cpp CLI.
 * The owner's PATH is not searched for the CLI. The executable path is absolute.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { app } from 'electron';
import { readWhisperResult, type HeardTranscript } from '../shared/voiceGates';
import {
  WHISPER_CPP_TAG, WHISPER_REPO, whisperEnginePlan, whisperModel, type VoiceProgress, type WhisperEnginePlan
} from '../shared/voiceCatalog';
import { downloadTo } from './localDisk';

export interface WhisperInstallState {
  bytes: number;
  manifest: number;
  engine: boolean;
}

export type WhisperError = 'weights' | 'engine' | 'cmake' | 'unsupported';

let active: ChildProcess | null = null;

function voiceRoot(): string {
  return join(app.getPath('userData'), 'voice');
}

function modelFile(id: string): string {
  const model = whisperModel(id);
  return join(voiceRoot(), 'whisper', id, model?.file ?? 'missing.bin');
}

function manifestFile(id: string): string {
  return join(voiceRoot(), 'whisper', id, 'manifest.json');
}

function engineDir(): string {
  return join(voiceRoot(), 'engine', WHISPER_CPP_TAG);
}

function readyFile(): string {
  return join(engineDir(), 'ready.json');
}

export function engineBin(): string | null {
  try {
    const parsed = JSON.parse(readFileSync(readyFile(), 'utf8')) as { bin?: unknown };
    if (typeof parsed.bin !== 'string' || parsed.bin.length === 0) return null;
    const root = resolve(engineDir());
    const bin = resolve(parsed.bin);
    const rel = relative(root, bin);
    if (rel.length === 0 || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
    return statSync(bin).isFile() ? bin : null;
  } catch {
    return null;
  }
}

export function whisperInstallState(id: string): WhisperInstallState {
  let bytes = 0;
  let manifest = 0;
  try { bytes = statSync(modelFile(id)).size; } catch { bytes = 0; }
  try {
    const parsed = JSON.parse(readFileSync(manifestFile(id), 'utf8')) as { bytes?: unknown };
    manifest = typeof parsed.bytes === 'number' && parsed.bytes > 0 ? parsed.bytes : 0;
  } catch { manifest = 0; }
  return { bytes, manifest, engine: engineBin() !== null };
}

function weightUrl(file: string): string {
  return `https://huggingface.co/${WHISPER_REPO}/resolve/main/${encodeURIComponent(file)}`;
}

async function siblingBytes(file: string): Promise<number> {
  const res = await fetch(`https://huggingface.co/api/models/${WHISPER_REPO}`, {
    headers: { 'User-Agent': 'MiaOfficeManager' }
  });
  if (!res.ok) throw new Error('weights');
  const body = await res.json() as { siblings?: Array<{ rfilename?: string; size?: number }> };
  const row = body.siblings?.find((sibling) => sibling.rfilename === file);
  if (!row || typeof row.size !== 'number' || row.size <= 0) throw new Error('weights');
  return row.size;
}

function tarBin(): string {
  return existsSync('/usr/bin/tar') ? '/usr/bin/tar' : 'tar';
}

function cmakeBin(): string | null {
  const named = process.platform === 'win32' ? 'cmake.exe' : 'cmake';
  const fixed = process.platform === 'win32'
    ? ['C:\\Program Files\\CMake\\bin\\cmake.exe']
    : ['/opt/homebrew/bin/cmake', '/usr/local/bin/cmake', '/usr/bin/cmake'];
  const pathKey = process.platform === 'win32' ? 'Path' : 'PATH';
  const listed = (process.env[pathKey] ?? process.env.PATH ?? '').split(delimiter);
  const candidates = [...fixed];
  for (const dir of listed) {
    if (dir.length > 0) candidates.push(join(dir, named));
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function run(command: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'ignore' });
    const timer = setTimeout(() => { child.kill(); reject(new Error('engine')); }, 10 * 60 * 1000);
    child.on('error', () => { clearTimeout(timer); reject(new Error('engine')); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error('engine'));
    });
  });
}

function findNamed(dir: string, name: string, depth = 0): string | null {
  if (depth > 6) return null;
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return null; }
  for (const entry of entries) {
    const full = join(dir, entry);
    let info: { isFile: () => boolean; isDirectory: () => boolean };
    try { info = statSync(full); } catch { continue; }
    if (info.isFile() && entry === name) return full;
    if (info.isDirectory()) {
      const found = findNamed(full, name, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function firstDirectory(dir: string): string | null {
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return null; }
  for (const entry of entries) {
    const full = join(dir, entry);
    try {
      if (statSync(full).isDirectory()) return full;
    } catch { /* skip */ }
  }
  return null;
}

async function unpack(archive: string, dest: string): Promise<void> {
  mkdirSync(dest, { recursive: true });
  await run(tarBin(), ['-xf', archive, '-C', dest], dest);
}

function rememberBin(bin: string): void {
  if (process.platform !== 'win32') chmodSync(bin, 0o755);
  writeFileSync(readyFile(), JSON.stringify({ bin }));
}

async function ensureEngine(plan: WhisperEnginePlan, onProgress: (progress: VoiceProgress) => void): Promise<void> {
  if (engineBin()) return;
  mkdirSync(engineDir(), { recursive: true });
  const archive = join(engineDir(), 'engine-archive');
  const unpacked = join(engineDir(), 'unpacked');
  let last = 0;
  await downloadTo(plan.url, archive, (written, total) => {
    const now = Date.now();
    if (written !== total && now - last < 250) return;
    last = now;
    onProgress({ phase: 'engine', written, total });
  });
  await unpack(archive, unpacked);
  if (plan.kind === 'archive') {
    const bin = findNamed(unpacked, plan.bin);
    if (!bin) {
      try { unlinkSync(archive); } catch { /* retry downloads it */ }
      throw new Error('engine');
    }
    rememberBin(bin);
    try { unlinkSync(archive); } catch { /* unpacked */ }
    return;
  }
  const cmake = cmakeBin();
  if (!cmake) throw new Error('cmake');
  const src = firstDirectory(unpacked);
  if (!src) throw new Error('engine');
  onProgress({ phase: 'engine', written: 0, total: 0 });
  const jobs = String(Math.max(1, availableParallelism()));
  await run(cmake, ['-B', 'build', '-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF', '-DWHISPER_BUILD_TESTS=OFF'], src);
  await run(cmake, ['--build', 'build', '--config', 'Release', '--parallel', jobs], src);
  const bin = findNamed(src, 'whisper-cli');
  if (!bin) throw new Error('engine');
  rememberBin(bin);
  try { unlinkSync(archive); } catch { /* source remains for a retry */ }
}

export async function installWhisper(
  id: string,
  onProgress: (progress: VoiceProgress) => void
): Promise<{ ok: true } | { ok: false; error: WhisperError }> {
  const model = whisperModel(id);
  const plan = whisperEnginePlan(process.platform, process.arch);
  if (!model || !plan) return { ok: false, error: 'unsupported' };
  if (plan.kind === 'source' && engineBin() === null && cmakeBin() === null) return { ok: false, error: 'cmake' };
  try {
    const expected = await siblingBytes(model.file);
    const dest = modelFile(id);
    mkdirSync(join(voiceRoot(), 'whisper', id), { recursive: true });
    let size = 0;
    try { size = statSync(dest).size; } catch { size = 0; }
    if (size !== expected) {
      if (size > 0) {
        try { unlinkSync(dest); } catch { /* rewrite */ }
      }
      let last = 0;
      size = await downloadTo(weightUrl(model.file), dest, (written, total) => {
        const now = Date.now();
        if (written !== total && now - last < 250) return;
        last = now;
        onProgress({ phase: 'weights', written, total: total > 0 ? total : expected });
      });
    }
    if (size !== expected) return { ok: false, error: 'weights' };
    writeFileSync(manifestFile(id), JSON.stringify({ bytes: expected }));
    await ensureEngine(plan, onProgress);
    return { ok: true };
  } catch (error) {
    const code = error instanceof Error ? error.message : 'weights';
    if (code === 'cmake' || code === 'engine' || code === 'unsupported') return { ok: false, error: code };
    return { ok: false, error: 'weights' };
  }
}

function childEnv(binDir: string): NodeJS.ProcessEnv {
  const pathKey = process.platform === 'win32' ? 'Path' : 'PATH';
  const current = process.env[pathKey] ?? process.env.PATH ?? '';
  const env: NodeJS.ProcessEnv = { ...process.env };
  env[pathKey] = `${binDir}${delimiter}${current}`;
  if (process.platform !== 'win32') {
    env.LD_LIBRARY_PATH = `${binDir}${delimiter}${process.env.LD_LIBRARY_PATH ?? ''}`;
    env.DYLD_LIBRARY_PATH = `${binDir}${delimiter}${process.env.DYLD_LIBRARY_PATH ?? ''}`;
  }
  return env;
}

function runWhisper(bin: string, args: string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd: dirname(bin), env: childEnv(dirname(bin)), stdio: ['ignore', 'ignore', 'ignore'] });
    active = child;
    const timer = setTimeout(() => { child.kill(); }, 120_000);
    const finish = (code: number): void => {
      clearTimeout(timer);
      if (active === child) active = null;
      resolve(code);
    };
    child.on('error', () => finish(1));
    child.on('exit', (code) => finish(code ?? 1));
  });
}

/** A non-zero exit returns null and leaves the installed model in place. */
export async function transcribeWav(id: string, wav: Buffer): Promise<HeardTranscript | null> {
  const bin = engineBin();
  const model = modelFile(id);
  if (!bin) return null;
  try {
    if (!statSync(model).isFile()) return null;
  } catch {
    return null;
  }
  const dir = mkdtempSync(join(tmpdir(), 'mia-voice-'));
  const wavPath = join(dir, 'in.wav');
  const outBase = join(dir, 'out');
  try {
    writeFileSync(wavPath, wav);
    const code = await runWhisper(bin, ['-m', model, '-f', wavPath, '-ojf', '-of', outBase, '-np']);
    if (code !== 0) return null;
    const jsonPath = `${outBase}.json`;
    if (!existsSync(jsonPath)) return null;
    return readWhisperResult(readFileSync(jsonPath, 'utf8'));
  } catch {
    return null;
  } finally {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* next quit */ }
  }
}

export function stopWhisper(): void {
  if (!active) return;
  active.kill();
  active = null;
}
