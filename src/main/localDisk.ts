/**
 * Weights and the engine live in the app's data folder. A file is installed
 * only when the manifest size matches the bytes on disk.
 */
import { execFile } from 'node:child_process';
import { chmodSync, createWriteStream, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  engineArchive, filesReady, ggufFiles, MLX_VLM_VERSION, offerRepo, resumeRange, type ListedFile, type VisionOffer, type WeightKind
} from '../shared/localCatalog';

let rootDir = '';

export function setLocalDataDir(dir: string): void {
  rootDir = dir;
}

function root(): string {
  return rootDir || join(tmpdir(), 'miaoffice-local');
}

function weightsDir(id: string, kind: WeightKind): string {
  return join(root(), 'local-models', id, kind);
}

function engineDir(): string {
  return join(root(), 'local-engine');
}

interface EngineStamp {
  kind: WeightKind;
  version: string;
  bin: string;
}

function readStamp(): EngineStamp | null {
  try {
    const parsed = JSON.parse(readFileSync(join(engineDir(), 'ready.json'), 'utf8')) as Partial<EngineStamp>;
    if (parsed.kind !== 'mlx' && parsed.kind !== 'gguf') return null;
    if (typeof parsed.version !== 'string' || typeof parsed.bin !== 'string') return null;
    return { kind: parsed.kind, version: parsed.version, bin: parsed.bin };
  } catch {
    return null;
  }
}

export function engineReady(kind: WeightKind): boolean {
  const stamp = readStamp();
  const expected = engineArchive(kind, process.platform, process.arch);
  if (!stamp || !expected || stamp.kind !== kind || stamp.version !== expected.version) return false;
  try {
    return statSync(stamp.bin).isFile();
  } catch {
    return false;
  }
}

export function engineBin(kind: WeightKind): string | null {
  return engineReady(kind) ? readStamp()?.bin ?? null : null;
}

function manifestOf(dir: string): ListedFile[] {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { files?: ListedFile[] };
    return Array.isArray(parsed.files) ? parsed.files.filter((file) => typeof file.name === 'string' && typeof file.size === 'number') : [];
  } catch {
    return [];
  }
}

function diskFiles(dir: string, wanted: readonly ListedFile[]): ListedFile[] {
  return wanted.map((file) => {
    try {
      return { name: file.name, size: statSync(join(dir, file.name)).size };
    } catch {
      return { name: file.name, size: 0 };
    }
  });
}

export function weightsReady(id: string, kind: WeightKind): boolean {
  const dir = weightsDir(id, kind);
  const wanted = manifestOf(dir);
  return filesReady(diskFiles(dir, wanted), wanted);
}

async function readBody(res: Response): Promise<void> {
  const reader = res.body?.getReader();
  if (!reader) return;
  while (true) {
    const step = await reader.read();
    if (step.done) return;
  }
}

function responseTotal(res: Response, already: number): number {
  const length = Number(res.headers.get('content-length'));
  if (!Number.isFinite(length) || length < 0) return 0;
  return res.status === 206 ? already + length : length;
}

export async function downloadTo(
  url: string,
  dest: string,
  onBytes?: (written: number, fileTotal: number) => void
): Promise<number> {
  try {
    const size = statSync(dest).size;
    if (size > 0) {
      onBytes?.(size, size);
      return size;
    }
  } catch { /* not here yet */ }
  const partial = `${dest}.partial`;
  let have = 0;
  try { have = statSync(partial).size; } catch { have = 0; }
  const headers: Record<string, string> = { 'User-Agent': 'MiaOfficeManager' };
  const range = resumeRange(have);
  if (range) headers.Range = range;
  const res = await fetch(url, { headers });
  if (res.status === 416 && have > 0) {
    renameSync(partial, dest);
    onBytes?.(have, have);
    return have;
  }
  if (!res.ok && res.status !== 206) {
    await readBody(res);
    throw new Error('weights');
  }
  const append = res.status === 206 && have > 0;
  if (!append && have > 0) {
    try { unlinkSync(partial); } catch { /* rewrite */ }
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error('weights');
  const fileTotal = responseTotal(res, append ? have : 0);
  let written = append ? have : 0;
  onBytes?.(written, fileTotal);
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(partial, { flags: append ? 'a' : 'w' });
    const fail = (error: unknown): void => { out.destroy(); reject(error instanceof Error ? error : new Error('weights')); };
    const pump = (): void => {
      reader.read().then((step) => {
        if (step.done) { out.end(() => resolve()); return; }
        written += step.value.byteLength;
        onBytes?.(written, fileTotal);
        if (!out.write(Buffer.from(step.value))) { out.once('drain', pump); return; }
        pump();
      }).catch(fail);
    };
    out.on('error', fail);
    pump();
  });
  const size = statSync(partial).size;
  renameSync(partial, dest);
  onBytes?.(size, fileTotal > 0 ? fileTotal : size);
  return size;
}

function huggingfaceUrl(repo: string, file: string): string {
  const path = file.split('/').map((part) => encodeURIComponent(part)).join('/');
  return `https://huggingface.co/${repo}/resolve/main/${path}`;
}

async function repoFiles(repo: string): Promise<ListedFile[]> {
  const res = await fetch(`https://huggingface.co/api/models/${repo}`, { headers: { 'User-Agent': 'MiaOfficeManager' } });
  if (!res.ok) throw new Error('weights');
  const body = await res.json() as { siblings?: Array<{ rfilename?: string; size?: number }> };
  const files = (body.siblings ?? [])
    .filter((row): row is { rfilename: string; size?: number } => (
      typeof row.rfilename === 'string'
      && row.rfilename !== '.gitattributes'
      && !row.rfilename.endsWith('/')
      && !row.rfilename.split('/').includes('..')
    ))
    .map((row) => ({ name: row.rfilename, size: typeof row.size === 'number' && row.size > 0 ? row.size : 0 }));
  if (files.length === 0) throw new Error('weights');
  return files;
}

async function downloadWeights(
  offer: VisionOffer,
  kind: WeightKind,
  onProgress?: (received: number, total: number) => void
): Promise<void> {
  const dir = weightsDir(offer.id, kind);
  mkdirSync(dir, { recursive: true });
  const repo = offerRepo(offer, kind);
  const listed = await repoFiles(repo);
  const wanted = kind === 'mlx'
    ? listed
    : ggufFiles(offer).map((name) => listed.find((file) => file.name === name) ?? { name, size: 0 });
  const planned = wanted.map((file) => file.size);
  let completed = 0;
  const files: ListedFile[] = [];
  const publish = (extra: number): void => {
    const total = planned.reduce((sum, size) => sum + size, 0);
    onProgress?.(completed + extra, total);
  };
  publish(0);
  for (let index = 0; index < wanted.length; index += 1) {
    const name = wanted[index].name;
    const nested = join(dir, name);
    mkdirSync(join(nested, '..'), { recursive: true });
    const size = await downloadTo(huggingfaceUrl(repo, name), nested, (written, fileTotal) => {
      if (fileTotal > 0) planned[index] = fileTotal;
      publish(written);
    });
    if (size > 0) planned[index] = size;
    completed += size;
    publish(0);
    files.push({ name, size });
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ files }));
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd, env, timeout: 600_000 }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function findNamed(dir: string, name: string, depth = 0): string | null {
  if (depth > 4) return null;
  let entries: Array<{ name: string; isDirectory: () => boolean }> = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findNamed(full, name, depth + 1);
      if (nested) return nested;
    } else if (entry.name === name) return full;
  }
  return null;
}

async function installEngine(kind: WeightKind): Promise<string> {
  const plan = engineArchive(kind, process.platform, process.arch);
  if (!plan) throw new Error('unsupported');
  const dir = engineDir();
  mkdirSync(dir, { recursive: true });
  const archive = join(dir, kind === 'mlx' ? 'uv.tar.gz' : 'llama.tar');
  await downloadTo(plan.url, archive);
  const unpacked = join(dir, 'unpacked');
  mkdirSync(unpacked, { recursive: true });
  await run('tar', ['-xf', archive, '-C', unpacked], dir, process.env);
  if (kind === 'gguf') {
    const name = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
    const bin = findNamed(unpacked, name);
    if (!bin) throw new Error('engine');
    if (process.platform !== 'win32') chmodSync(bin, 0o755);
    writeFileSync(join(dir, 'ready.json'), JSON.stringify({ kind, version: plan.version, bin }));
    return bin;
  }
  const uv = findNamed(unpacked, 'uv');
  if (!uv) throw new Error('engine');
  chmodSync(uv, 0o755);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    UV_PYTHON_INSTALL_DIR: join(dir, 'python'),
    UV_CACHE_DIR: join(dir, 'cache'),
    // uv's bundled trust store rejected this machine's issuer, so Python never
    // downloaded. The OS store is the one the rest of the app already uses.
    UV_SYSTEM_CERTS: '1'
  };
  await run(uv, ['python', 'install', '3.12'], dir, env);
  const venv = join(dir, 'venv');
  await run(uv, ['venv', venv, '--python', '3.12'], dir, env);
  const python = join(venv, 'bin', 'python');
  await run(uv, ['pip', 'install', '--python', python, `mlx-vlm==${MLX_VLM_VERSION}`], dir, env);
  const bin = join(venv, 'bin', 'mlx_vlm.server');
  if (!statSync(bin).isFile()) throw new Error('engine');
  writeFileSync(join(dir, 'ready.json'), JSON.stringify({ kind, version: plan.version, bin }));
  return bin;
}

/** Install the runtime for this computer. Apple Silicon gets MLX. Other machines get llama.cpp. */
export async function installLocalEngine(kind: WeightKind): Promise<void> {
  if (!engineArchive(kind, process.platform, process.arch)) throw new Error('unsupported');
  if (!engineReady(kind)) await installEngine(kind);
}

/** Download the engine when it is missing, then the weights for this offer. */
export async function installLocalModel(
  offer: VisionOffer,
  kind: WeightKind,
  onProgress?: (received: number, total: number) => void
): Promise<void> {
  if (!engineReady(kind)) await installLocalEngine(kind);
  if (!weightsReady(offer.id, kind)) await downloadWeights(offer, kind, onProgress);
}

export function weightsPath(id: string, kind: WeightKind): string {
  return weightsDir(id, kind);
}
