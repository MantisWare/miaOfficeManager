/**
 * Agent spawn paths for the lounge briefings CLI (read-only index search).
 */
import { app } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLoungeIndex } from '../shared/loungeBriefings';

const INDEX_REL = 'lounge/index.md';

export function loungeIndexPath(hiveRoot: string): string {
  return join(hiveRoot, INDEX_REL);
}

export function loungeHasBriefings(hiveRoot: string): boolean {
  const p = loungeIndexPath(hiveRoot);
  if (!existsSync(p)) return false;
  try {
    return parseLoungeIndex(readFileSync(p, 'utf8')).length > 0;
  } catch {
    return false;
  }
}

function loungeCliPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'lounge.cjs')
    : join(app.getAppPath(), 'resources', 'lounge.cjs');
}

function loungeCorePath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'lounge-core.cjs')
    : join(app.getAppPath(), 'src', 'main', 'lounge-core.cjs');
}

/** Env merged into each agent spawn when a hive root exists. */
export function loungeEnv(hiveRoot: string): Record<string, string> {
  return {
    LOUNGE_ROOT: hiveRoot,
    LOUNGE_CLI: loungeCliPath(),
    LOUNGE_CORE: loungeCorePath()
  };
}