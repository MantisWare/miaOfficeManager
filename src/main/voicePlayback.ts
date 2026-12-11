/**
 * Plays one WAV from the main process. The chat window never receives the bytes.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let child: ChildProcess | null = null;
let folder: string | null = null;

export function stopPlayback(): void {
  if (child && child.exitCode === null && !child.killed) child.kill();
  child = null;
  if (folder) {
    const gone = folder;
    folder = null;
    try { rmSync(gone, { recursive: true, force: true }); } catch { /* already gone */ }
  }
}

function player(file: string, platform: NodeJS.Platform): { cmd: string; args: string[] } | null {
  if (platform === 'darwin') return { cmd: '/usr/bin/afplay', args: [file] };
  if (platform === 'win32') {
    const quoted = file.replace(/'/g, "''");
    return {
      cmd: 'powershell.exe',
      args: ['-NoProfile', '-Command', `(New-Object System.Media.SoundPlayer '${quoted}').PlaySync()`]
    };
  }
  if (existsSync('/usr/bin/paplay')) return { cmd: '/usr/bin/paplay', args: [file] };
  if (existsSync('/usr/bin/aplay')) return { cmd: '/usr/bin/aplay', args: [file] };
  return null;
}

/** Resolves true when the player exits 0. A missing player resolves false. */
export function playWav(wav: Buffer, platform: NodeJS.Platform = process.platform): Promise<boolean> {
  stopPlayback();
  const dir = mkdtempSync(join(tmpdir(), 'mia-voice-'));
  folder = dir;
  const file = join(dir, 'mia.wav');
  writeFileSync(file, wav);
  const spec = player(file, platform);
  if (!spec) {
    stopPlayback();
    return Promise.resolve(false);
  }
  const started = spawn(spec.cmd, spec.args, { stdio: 'ignore' });
  child = started;
  return new Promise((resolve) => {
    const finish = (ok: boolean): void => {
      if (child === started) child = null;
      if (folder === dir) {
        folder = null;
        try { rmSync(dir, { recursive: true, force: true }); } catch { /* already gone */ }
      }
      resolve(ok);
    };
    started.on('error', () => finish(false));
    started.on('close', (code) => finish(code === 0));
  });
}
