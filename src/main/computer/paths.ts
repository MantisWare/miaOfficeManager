import { join } from 'node:path';

export function computerHome(hiveRoot: string, agentId: string): string {
  return join(hiveRoot, 'agents', agentId, 'computer', 'home');
}

export function rpcInDir(hiveRoot: string, agentId: string): string {
  return join(hiveRoot, 'agents', agentId, 'computer', 'rpc', 'in');
}

export function rpcOutDir(hiveRoot: string, agentId: string): string {
  return join(hiveRoot, 'agents', agentId, 'computer', 'rpc', 'out');
}

export function skillsDir(hiveRoot: string): string {
  return join(hiveRoot, 'skills');
}

export function skillFile(hiveRoot: string, skillId: string): string {
  return join(skillsDir(hiveRoot), `${skillId}.json`);
}
