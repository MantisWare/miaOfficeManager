import { mkdirSync } from 'node:fs';
import type { ExecOutput, Sandbox } from 'microsandbox';
import { DESKTOP_GUEST_IMAGE, containerName, isAgentId } from '../../shared/agentDesktop';
import type { SandboxProvider } from './provider';

const INSTALL_DESKTOP = `
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends xvfb x11-utils xterm fluxbox scrot xdotool ca-certificates fonts-dejavu-core passwd
if apt-get install -y --no-install-recommends chromium; then
  cat > /usr/local/bin/mom-browser << 'EOF'
#!/bin/sh
exec chromium --no-sandbox --disable-gpu --user-data-dir=/home/agent/chrome --new-window "$@"
EOF
else
  apt-get install -y --no-install-recommends firefox-esr
  cat > /usr/local/bin/mom-browser << 'EOF'
#!/bin/sh
if [ "$(id -u)" -eq 0 ]; then
  exec runuser -u agent -- env DISPLAY="\${DISPLAY:-:1}" HOME=/home/agent firefox-esr --no-remote --new-window "$@"
fi
exec firefox-esr --no-remote --new-window "$@"
EOF
  id agent >/dev/null 2>&1 || useradd -M -d /home/agent -s /bin/sh agent
fi
chmod 755 /usr/local/bin/mom-browser
`.trim();

const DISPLAY_LOOP = `
set -eu
export DISPLAY=:1
mkdir -p /tmp /home/agent
Xvfb :1 -screen 0 1280x800x24 -ac >/tmp/xvfb.log 2>&1 &
i=0
while [ "$i" -lt 50 ]; do
  if xdpyinfo >/dev/null 2>&1; then
    break
  fi
  i=$((i + 1))
  sleep 0.2
done
fluxbox >/tmp/fluxbox.log 2>&1 &
xterm -geometry 80x24+32+32 -title "Agent desktop" >/tmp/xterm.log 2>&1 &
touch /tmp/desktop-ready
while true; do
  sleep 3600
done
`.trim();

type MsbModule = typeof import('microsandbox');

let loaded: Promise<MsbModule> | null = null;

const sdk = (): Promise<MsbModule> => {
  loaded ??= import('microsandbox');
  return loaded;
};

function tail(stderr: string, stdout: string, fallback: string): string {
  const err = stderr.trim();
  const out = stdout.trim();
  const text = err.length > 0 ? err : out;
  if (text.length === 0) return fallback;
  return text.length > 600 ? text.slice(text.length - 600) : text;
}

function failed(output: ExecOutput, fallback: string): Error {
  return new Error(tail(output.stderr(), output.stdout(), fallback));
}

/**
 * One microVM per agent. The guest is Debian with a virtual screen, a terminal,
 * and a browser. The agent's home is a bind mount. Nothing is published on a host port.
 */
export class MicroSandbox implements SandboxProvider {
  async detect(): Promise<{ ok: boolean; detail: string }> {
    try {
      const { isRuntimeInstalled } = await sdk();
      if (isRuntimeInstalled()) return { ok: true, detail: 'Micro Sandbox is available.' };
      return { ok: true, detail: 'Micro Sandbox will be set up when a desktop starts.' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Micro Sandbox is not available on this computer.';
      return { ok: false, detail: message };
    }
  }

  async ensureImage(): Promise<{ ok: boolean; detail: string }> {
    const runtime = await this.detect();
    if (runtime.ok !== true) return { ok: false, detail: runtime.detail };
    return { ok: true, detail: '' };
  }

  async listRunning(): Promise<string[]> {
    try {
      const { Sandbox } = await sdk();
      const page = await Sandbox.listWith((list) => list.label('miaofficemanager.desktop', '1').limit(20));
      const ids: string[] = [];
      for (const sb of page.sandboxes) {
        const status = await sb.status();
        if (status !== 'running') continue;
        if (!sb.name.startsWith('mom-desk-')) continue;
        const id = sb.name.slice('mom-desk-'.length);
        if (isAgentId(id)) ids.push(id);
      }
      return ids;
    } catch {
      return [];
    }
  }

  async start(agentId: string, homeDir: string): Promise<void> {
    mkdirSync(homeDir, { recursive: true });
    const { Sandbox, ensureRuntime } = await sdk();
    await ensureRuntime();
    const created = await Sandbox.builder(containerName(agentId))
      .image(DESKTOP_GUEST_IMAGE)
      .memory(2048)
      .cpus(1)
      .rootDisk(8192)
      .detached(true)
      .workdir('/home/agent')
      .env('DISPLAY', ':1')
      .env('DEBIAN_FRONTEND', 'noninteractive')
      .label('miaofficemanager.desktop', '1')
      .volume('/home/agent', (mount) => mount.bind(homeDir))
      .connectOrCreate();
    await created.detach();
    const sb = await Sandbox.getRunning(containerName(agentId));
    await this.prepareDesktop(sb);
  }

  async stop(agentId: string): Promise<void> {
    const { Sandbox } = await sdk();
    try {
      const sb = await Sandbox.get(containerName(agentId));
      await sb.stopWithTimeout(8000);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      const message = err instanceof Error ? err.message : '';
      if (name === 'SandboxNotFoundError' || /not found/i.test(message)) return;
      throw err;
    }
  }

  async frame(agentId: string): Promise<Buffer | null> {
    try {
      const sb = await this.running(agentId);
      const shot = await this.run(sb, 'scrot -o /tmp/mom-frame.png', 8000);
      if (shot.code !== 0) return null;
      const bytes = await sb.fs().read('/tmp/mom-frame.png');
      const buf = Buffer.from(bytes);
      if (buf.length < 8 || buf[0] !== 0x89) return null;
      return buf;
    } catch {
      return null;
    }
  }

  async input(agentId: string, xdoArgs: string[]): Promise<void> {
    const sb = await this.running(agentId);
    const output = await sb.execWith('xdotool', (options) => options
      .args(xdoArgs)
      .env('DISPLAY', ':1')
      .timeoutMilliseconds(8000));
    if (output.code !== 0) throw failed(output, 'The desktop did not take that input.');
  }

  async exec(agentId: string, command: string): Promise<{ code: number; stdout: string; stderr: string }> {
    try {
      const sb = await this.running(agentId);
      return await this.run(sb, command, 30000);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'command failed';
      return { code: 1, stdout: '', stderr: message };
    }
  }

  async openUrl(agentId: string, url: string): Promise<void> {
    const sb = await this.running(agentId);
    await sb.execDetachedWith('mom-browser', (options) => options
      .arg(url)
      .env('DISPLAY', ':1')
      .cwd('/home/agent'));
  }

  async shot(agentId: string, _hostPng: string): Promise<void> {
    const sb = await this.running(agentId);
    const output = await this.run(sb, 'scrot -o /home/agent/last-shot.png', 8000);
    if (output.code !== 0) throw new Error(tail(output.stderr, output.stdout, 'Could not take a screenshot.'));
  }

  private async running(agentId: string): Promise<Sandbox> {
    const { Sandbox } = await sdk();
    return Sandbox.getRunning(containerName(agentId));
  }

  private async run(sb: Sandbox, script: string, timeoutMs: number): Promise<{ code: number; stdout: string; stderr: string }> {
    const output = await sb.execWith('sh', (options) => options
      .arg('-c')
      .arg(script)
      .env('DISPLAY', ':1')
      .cwd('/home/agent')
      .timeoutMilliseconds(timeoutMs));
    return { code: output.code, stdout: output.stdout(), stderr: output.stderr() };
  }

  private async prepareDesktop(sb: Sandbox): Promise<void> {
    const present = await this.run(sb, 'command -v Xvfb >/dev/null 2>&1 && echo yes || echo no', 15000);
    if (!present.stdout.includes('yes')) {
      const install = await this.run(sb, INSTALL_DESKTOP, 8 * 60 * 1000);
      if (install.code !== 0) throw new Error(tail(install.stderr, install.stdout, 'Could not install the desktop in the guest.'));
    }
    const ready = await this.run(sb, 'test -f /tmp/desktop-ready && echo yes || echo no', 8000);
    if (ready.stdout.includes('yes')) return;
    await sb.execDetached('sh', ['-c', DISPLAY_LOOP]);
    for (let i = 0; i < 40; i += 1) {
      const again = await sb.fs().exists('/tmp/desktop-ready').catch(() => false);
      if (again === true) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const log = await this.run(sb, 'cat /tmp/xvfb.log /tmp/fluxbox.log 2>/dev/null || true', 8000);
    throw new Error(tail(log.stderr, log.stdout, 'The desktop started, but its screen was not ready.'));
  }
}
