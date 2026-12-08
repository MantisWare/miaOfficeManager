export interface SandboxProvider {
  detect(): Promise<{ ok: boolean; detail: string }>;
  ensureImage(): Promise<{ ok: boolean; detail: string }>;
  listRunning(): Promise<string[]>;
  start(agentId: string, homeDir: string): Promise<void>;
  stop(agentId: string): Promise<void>;
  frame(agentId: string): Promise<Buffer | null>;
  input(agentId: string, xdoArgs: string[]): Promise<void>;
  exec(agentId: string, command: string): Promise<{ code: number; stdout: string; stderr: string }>;
  openUrl(agentId: string, url: string): Promise<void>;
  shot(agentId: string, hostPng: string): Promise<void>;
}
