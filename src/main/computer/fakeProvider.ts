import { containerName } from '../../shared/agentDesktop';
import type { SandboxProvider } from './provider';

/** In-memory sandbox for tests. Never talks to Docker. */
export class FakeSandbox implements SandboxProvider {
  detectOk = true;
  imageOk = true;
  readonly running = new Set<string>();
  startCount = 0;
  readonly inputs: string[][] = [];
  readonly execs: string[] = [];
  readonly opened: string[] = [];
  readonly shots: string[] = [];
  execImpl: ((agentId: string, command: string) => Promise<{ code: number; stdout: string; stderr: string }>) | null = null;

  async detect(): Promise<{ ok: boolean; detail: string }> {
    return this.detectOk
      ? { ok: true, detail: 'Docker is available.' }
      : { ok: false, detail: 'Docker is not running. Install Docker Desktop and start it, then try again.' };
  }

  async ensureImage(): Promise<{ ok: boolean; detail: string }> {
    return this.imageOk
      ? { ok: true, detail: '' }
      : { ok: false, detail: 'Desktop image miaofficemanager-computer:local is not built. From the miaOfficeManager repo run: docker build -t miaofficemanager-computer:local infra/computer' };
  }

  async listRunning(): Promise<string[]> {
    return [...this.running];
  }

  async start(agentId: string): Promise<void> {
    this.startCount += 1;
    this.running.add(agentId);
  }

  async stop(agentId: string): Promise<void> {
    this.running.delete(agentId);
  }

  async frame(): Promise<Buffer | null> {
    return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  }

  async input(_agentId: string, xdoArgs: string[]): Promise<void> {
    this.inputs.push(xdoArgs);
  }

  async exec(agentId: string, command: string): Promise<{ code: number; stdout: string; stderr: string }> {
    this.execs.push(command);
    if (this.execImpl) return this.execImpl(agentId, command);
    return { code: 0, stdout: 'ok', stderr: '' };
  }

  async openUrl(_agentId: string, url: string): Promise<void> {
    this.opened.push(url);
  }

  async shot(_agentId: string, hostPng: string): Promise<void> {
    this.shots.push(hostPng);
  }

  name(agentId: string): string {
    return containerName(agentId);
  }
}
