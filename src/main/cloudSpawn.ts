/**
 * Cloud / portable agent spawn — same harness door as the desktop
 * (`spawnAgentCore` in index.ts): wait for hooks, resolve cwd, provision hive,
 * start node-pty. Used by the office host so cloud members run the same CLIs.
 *
 * Intentionally smaller than the full Electron spawn path: no auto CLI install
 * (the image already has the binaries), no worktree isolation UI, FOSS engines.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  argsWithAutoModeFlag,
  inferAgentProvider,
  isAgentProvider,
  isClaudeProvider,
  providerPreset,
  type AgentProvider
} from '../shared/agentProvider';
import { expandTilde } from './fs';
import type { HiveManager, AgentMeta } from './hive';
import type { HookServer } from './hooks';
import type { PtyManager, SpawnOptions } from './pty';
import { buildPtyEnv } from './ptyEnv';
import { NEW_BUSINESS_ENGINES } from '../shared/cloudPlacement';

export interface CloudSpawnOptions {
  id: string;
  cwd: string;
  command?: string;
  args?: string[];
  cols?: number;
  rows?: number;
  env?: Record<string, string>;
  provider?: AgentProvider;
  hive?: AgentMeta;
  resume?: boolean;
  resumeSessionId?: string;
  model?: string;
  autoMode?: boolean;
}

export interface CloudSpawnDeps {
  hive: HiveManager;
  hooks: HookServer;
  pty: PtyManager;
  /** Per-office env extras (BYOK keys already in process.env or agent env). */
  baseEnv?: Record<string, string>;
}

export async function cloudSpawnAgent(
  opts: CloudSpawnOptions,
  deps: CloudSpawnDeps
): Promise<{ ok: boolean; error?: string; cwd?: string; provider?: AgentProvider }> {
  if (opts.hive) await deps.hooks.whenOpen();
  const channelError = opts.hive ? deps.hooks.channelError() : null;
  if (channelError) return { ok: false, error: channelError };

  opts.cwd = expandTilde(opts.cwd);
  if (opts.hive) opts.hive = { ...opts.hive, cwd: expandTilde(opts.hive.cwd) };

  const provider = inferAgentProvider(opts.command, opts.provider ?? opts.hive?.provider);
  if (isClaudeProvider(provider)) {
    return { ok: false, error: 'Claude Code is not offered for a cloud business.' };
  }
  if (!(NEW_BUSINESS_ENGINES as readonly string[]).includes(provider)) {
    return { ok: false, error: `Engine ${provider} is not available on the cloud host.` };
  }

  opts.provider = provider;
  if (opts.hive) opts.hive = { ...opts.hive, provider };

  const preset = providerPreset(provider);
  let command = (opts.command ?? preset.defaultCommand).trim() || preset.defaultCommand;
  let args = [...(opts.args ?? [])];

  if (opts.model && preset.supportsModel && preset.modelFlag) {
    if (!args.includes(preset.modelFlag)) {
      args = [...args, preset.modelFlag, opts.model];
    }
  }
  args = argsWithAutoModeFlag(args, opts.autoMode !== false, provider);

  // Hermes: seed interactive chat with hive protocol via -q when hive meta present.
  if (provider === 'hermes' && opts.hive) {
    const seed = "You're on shift; check your inbox";
    if (!args.includes('-q') && !args.includes('--query')) {
      args = ['chat', '-q', seed, ...args.filter((a) => a !== 'chat')];
    }
    command = command || 'hermes';
  }

  // OpenCode: keep interactive; protocol as initial prompt when supported.
  if (provider === 'opencode' && opts.hive) {
    command = command || 'opencode';
  }

  let hiveEnv: Record<string, string> = {};
  if (opts.hive) {
    try {
      const inj = await deps.hive.ensureAgent({
        ...opts.hive,
        id: opts.id,
        cwd: opts.cwd,
        provider,
        name: opts.hive.name || opts.id
      });
      // Same merge as desktop spawnAgentCore: hook homes, HIVE_SOCK, protocol args.
      args = [...args, ...(inj.args ?? [])];
      hiveEnv = { ...(inj.env ?? {}) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  if (!existsSync(opts.cwd)) {
    return { ok: false, error: `Working folder does not exist: ${opts.cwd}` };
  }

  const agentEnv: Record<string, string> = {
    ...(deps.baseEnv ?? {}),
    ...hiveEnv,
    ...(opts.env ?? {})
  };

  // Per-member Hermes / OpenCode homes under the hive agent dir (ensureAgent
  // already set these when hooks installed; keep explicit fallbacks).
  if (provider === 'hermes' && !agentEnv.HERMES_HOME) {
    agentEnv.HERMES_HOME = join(opts.cwd, '.hermes-home');
    agentEnv.HERMES_ACCEPT_HOOKS = '1';
  }
  if (provider === 'opencode' && !agentEnv.OPENCODE_CONFIG_DIR) {
    agentEnv.OPENCODE_CONFIG_DIR = join(opts.cwd, '.opencode');
  }

  const spawnOpts: SpawnOptions = {
    id: opts.id,
    cwd: opts.cwd,
    command,
    args,
    cols: opts.cols ?? 120,
    rows: opts.rows ?? 40,
    env: agentEnv
  };

  const result = deps.pty.spawn(spawnOpts, null);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, cwd: opts.cwd, provider };
}

export function isCloudAllowedProvider(provider: unknown): boolean {
  return isAgentProvider(provider) && (NEW_BUSINESS_ENGINES as readonly string[]).includes(provider);
}
