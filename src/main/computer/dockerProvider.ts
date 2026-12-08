import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { COMPUTER_IMAGE, DOCKER_MISSING, containerName, dockerRunArgs, imageMissingDetail, isAgentId } from '../../shared/agentDesktop';
import type { SandboxProvider } from './provider';

function run(args: string[], opts?: { timeout?: number; maxBuffer?: number; encoding?: BufferEncoding | 'buffer' }): Promise<{ stdout: string | Buffer; stderr: string; code: number }> {
  const encoding = opts?.encoding ?? 'utf8';
  return new Promise((resolve, reject) => {
    execFile('docker', args, {
      timeout: opts?.timeout ?? 20000,
      maxBuffer: opts?.maxBuffer ?? 1024 * 1024,
      encoding: encoding === 'buffer' ? 'buffer' : encoding
    }, (err, stdout, stderr) => {
      const code = typeof err?.code === 'number' ? err.code : (err ? 1 : 0);
      if (err && (stdout === undefined || (typeof stdout === 'string' && stdout.length === 0) || (Buffer.isBuffer(stdout) && stdout.length === 0))) {
        reject(err);
        return;
      }
      resolve({ stdout, stderr: String(stderr ?? ''), code });
    });
  });
}

async function inspectState(name: string): Promise<'missing' | 'running' | 'stopped'> {
  try {
    const res = await run(['inspect', '-f', '{{.State.Running}}', name], { timeout: 8000 });
    return String(res.stdout).trim() === 'true' ? 'running' : 'stopped';
  } catch {
    return 'missing';
  }
}

export class DockerSandbox implements SandboxProvider {
  async detect(): Promise<{ ok: boolean; detail: string }> {
    try {
      await run(['version', '--format', '{{.Server.Version}}'], { timeout: 4000 });
      return { ok: true, detail: 'Docker is available.' };
    } catch {
      return { ok: false, detail: DOCKER_MISSING };
    }
  }

  async ensureImage(): Promise<{ ok: boolean; detail: string }> {
    try {
      await run(['image', 'inspect', COMPUTER_IMAGE], { timeout: 8000 });
      return { ok: true, detail: '' };
    } catch {
      return { ok: false, detail: imageMissingDetail() };
    }
  }

  async listRunning(): Promise<string[]> {
    try {
      const res = await run(['ps', '--filter', 'label=miaofficemanager.desktop=1', '--format', '{{.Names}}'], { timeout: 8000 });
      return String(res.stdout).split('\n').map((line) => line.trim()).flatMap((name) => {
        if (!name.startsWith('mom-desk-')) return [];
        const id = name.slice('mom-desk-'.length);
        return isAgentId(id) ? [id] : [];
      });
    } catch {
      return [];
    }
  }

  async start(agentId: string, homeDir: string): Promise<void> {
    mkdirSync(homeDir, { recursive: true });
    const name = containerName(agentId);
    const state = await inspectState(name);
    if (state === 'missing') {
      await run(dockerRunArgs(agentId, homeDir), { timeout: 60000 });
    } else if (state === 'stopped') {
      await run(['start', name], { timeout: 30000 });
    }
    let ready = false;
    for (let i = 0; i < 25; i += 1) {
      try {
        await run(['exec', name, 'test', '-f', '/tmp/desktop-ready'], { timeout: 4000 });
        ready = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    if (ready !== true) throw new Error('The desktop started, but its screen was not ready.');
  }

  async stop(agentId: string): Promise<void> {
    try {
      await run(['stop', '-t', '8', containerName(agentId)], { timeout: 20000 });
    } catch {
      /* already gone */
    }
  }

  async frame(agentId: string): Promise<Buffer | null> {
    const name = containerName(agentId);
    try {
      await run(['exec', '-e', 'DISPLAY=:1', name, 'scrot', '-o', '/tmp/mom-frame.png'], { timeout: 8000 });
      const res = await run(['exec', name, 'cat', '/tmp/mom-frame.png'], { timeout: 8000, encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 });
      const buf = Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(res.stdout);
      if (buf.length < 8 || buf[0] !== 0x89) return null;
      return buf;
    } catch {
      return null;
    }
  }

  async input(agentId: string, xdoArgs: string[]): Promise<void> {
    await run(['exec', '-e', 'DISPLAY=:1', containerName(agentId), 'xdotool', ...xdoArgs], { timeout: 8000 });
  }

  async exec(agentId: string, command: string): Promise<{ code: number; stdout: string; stderr: string }> {
    try {
      const res = await run(
        ['exec', '-e', 'DISPLAY=:1', '-w', '/home/agent', containerName(agentId), 'bash', '-lc', command],
        { timeout: 30000, maxBuffer: 1024 * 1024 }
      );
      return { code: res.code, stdout: String(res.stdout), stderr: res.stderr };
    } catch (err) {
      const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
      return {
        code: typeof e.code === 'number' ? e.code : 1,
        stdout: typeof e.stdout === 'string' ? e.stdout : '',
        stderr: typeof e.stderr === 'string' && e.stderr.length > 0 ? e.stderr : (e.message ?? 'command failed')
      };
    }
  }

  async openUrl(agentId: string, url: string): Promise<void> {
    await run([
      'exec', '-d', '-e', 'DISPLAY=:1', containerName(agentId),
      'chromium', '--no-sandbox', '--disable-gpu', '--user-data-dir=/home/agent/chrome', '--new-window', url
    ], { timeout: 8000 });
  }

  async shot(agentId: string, _hostPng: string): Promise<void> {
    await run(['exec', '-e', 'DISPLAY=:1', containerName(agentId), 'scrot', '-o', '/home/agent/last-shot.png'], { timeout: 8000 });
  }
}
