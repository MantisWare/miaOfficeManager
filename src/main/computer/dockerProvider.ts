import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { COMPUTER_IMAGE, DOCKER_MISSING, containerName, containerPresence, dockerRunArgs, imageInspectPresent, imageMissingDetail, isAgentId } from '../../shared/agentDesktop';
import type { SandboxProvider } from './provider';

function run(args: string[], opts?: { timeout?: number; maxBuffer?: number; encoding?: BufferEncoding | 'buffer' }): Promise<{ stdout: string | Buffer; stderr: string; code: number }> {
  const encoding = opts?.encoding ?? 'utf8';
  return new Promise((resolve, reject) => {
    execFile('docker', args, {
      timeout: opts?.timeout ?? 20000,
      maxBuffer: opts?.maxBuffer ?? 1024 * 1024,
      encoding: encoding === 'buffer' ? 'buffer' : encoding
    }, (err, stdout, stderr) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({ stdout, stderr: String(stderr ?? ''), code: 0 });
    });
  });
}

function exitCode(err: unknown): number {
  const code = (err as { code?: unknown }).code;
  return typeof code === 'number' ? code : 1;
}

function exitStdout(err: unknown): string {
  const stdout = (err as { stdout?: unknown }).stdout;
  if (typeof stdout === 'string') return stdout;
  if (Buffer.isBuffer(stdout)) return stdout.toString('utf8');
  return '';
}

async function inspectState(name: string): Promise<'missing' | 'running' | 'stopped'> {
  try {
    const res = await run(['inspect', '-f', '{{.State.Running}}', name], { timeout: 8000 });
    return containerPresence(res.code, String(res.stdout));
  } catch (err) {
    return containerPresence(exitCode(err), exitStdout(err));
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
      const res = await run(['image', 'inspect', COMPUTER_IMAGE], { timeout: 8000 });
      if (imageInspectPresent(res.code) !== true) return { ok: false, detail: imageMissingDetail(COMPUTER_IMAGE) };
      return { ok: true, detail: '' };
    } catch {
      return { ok: false, detail: imageMissingDetail(COMPUTER_IMAGE) };
    }
  }

  private async create(agentId: string, homeDir: string): Promise<void> {
    try {
      await run(dockerRunArgs(agentId, homeDir), { timeout: 60000 });
    } catch (err) {
      const text = `${(err as { message?: string }).message ?? ''}\n${(err as { stderr?: string }).stderr ?? ''}`;
      if (/no such image|unable to find image|pull access denied/i.test(text)) throw new Error(imageMissingDetail(COMPUTER_IMAGE));
      throw err;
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
      await this.create(agentId, homeDir);
    } else if (state === 'stopped') {
      try {
        await run(['start', name], { timeout: 30000 });
      } catch (err) {
        const missing = /no such container|no such object/i.test(`${(err as { message?: string }).message ?? ''}\n${(err as { stderr?: string }).stderr ?? ''}`);
        if (missing !== true) throw err;
        await this.create(agentId, homeDir);
      }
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
