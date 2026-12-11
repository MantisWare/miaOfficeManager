/**
 * Codex CLI office config shared by GPT (ChatGPT login) and OpenRouter
 * (one office API key). The key never goes in a file. Tool names Codex
 * reports are mapped onto the checks the Claude hooks already run.
 */
export const OPENROUTER_SECRET = 'apikey:openrouter';
export const OPENROUTER_ENV = 'OPENROUTER_API_KEY';
export const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
export const CODEX_MCP_MARKER = 'munder-hive mcp';

/** History a memory reset clears inside a per-agent Codex home. Sign-in
 *  (`auth.json`) and `config.toml` stay. */
export const CODEX_LOCAL_HISTORY = ['state_5.sqlite', 'state_5.sqlite-wal', 'state_5.sqlite-shm', 'sessions', 'archived_sessions'] as const;

export interface CodexMcpServer {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  bearerEnv?: string;
}

/** A typed OpenRouter model id: non-empty, no spaces or newlines, and short
 *  enough for one `--model` argument. It is not checked against OpenRouter. */
export function openRouterSlugOk(slug: string): boolean {
  if (typeof slug !== 'string' || slug.length === 0 || slug.length > 120) return false;
  if (slug !== slug.trim()) return false;
  return !/[\s\u0000-\u001f\u007f]/.test(slug);
}

/** `OPENROUTER_API_KEY` for a spawn. Empty when no key is stored. */
export function openRouterProcessEnv(key: string | undefined): Record<string, string> {
  return key ? { [OPENROUTER_ENV]: key } : {};
}

/** `-c` overrides for a hidden Codex check that must not read the user's
 *  ChatGPT config (`--ignore-user-config`). */
export function openRouterConfigArgs(): string[] {
  return [
    '-c', 'model_provider="openrouter"',
    '-c', 'model_providers.openrouter.name="OpenRouter"',
    '-c', `model_providers.openrouter.base_url="${OPENROUTER_BASE}"`,
    '-c', `model_providers.openrouter.env_key="${OPENROUTER_ENV}"`,
    '-c', 'model_providers.openrouter.wire_api="responses"'
  ];
}

function listedWritableRoots(line: string): string[] | null {
  const match = /^\s*writable_roots\s*=\s*(\[[\s\S]*\])\s*$/.exec(line.trim());
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return null;
  }
}

/** Extra folders the app-server may write when the TUI is remote.
 *  `--add-dir` is refused on that command, so the roots live in this table. */
export function withWritableRoots(config: string, roots: readonly string[]): string {
  const extra = roots.map((root) => root.trim()).filter((root) => root.length > 0);
  if (extra.length === 0) return config;
  const lines = config.split(/\r?\n/);
  const kept: string[] = [];
  const have: string[] = [];
  for (const line of lines) {
    if (/^\s*writable_roots\s*=/.test(line)) {
      for (const root of listedWritableRoots(line) ?? []) {
        if (!have.includes(root)) have.push(root);
      }
      continue;
    }
    kept.push(line);
  }
  for (const root of extra) {
    if (!have.includes(root)) have.push(root);
  }
  const rendered = `writable_roots = ${JSON.stringify(have)}`;
  const header = kept.findIndex((line) => line.trim() === '[sandbox_workspace_write]');
  if (header >= 0) kept.splice(header + 1, 0, rendered);
  else kept.push('', '[sandbox_workspace_write]', rendered);
  return `${kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

/** Turn the sandbox network off, whatever the copied user config said. */
export function withNetworkOff(config: string): string {
  const lines = config.split(/\r?\n/).filter((line) => !/^\s*network_access\s*=/.test(line));
  const header = lines.findIndex((line) => line.trim() === '[sandbox_workspace_write]');
  if (header >= 0) lines.splice(header + 1, 0, 'network_access = false');
  else lines.push('', '[sandbox_workspace_write]', 'network_access = false');
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

function stripTable(text: string, header: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let skipping = false;
  const start = `[${header}]`;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === start) { skipping = true; continue; }
    if (skipping && /^\[/.test(trimmed)) skipping = false;
    if (!skipping) out.push(line);
  }
  return out.join('\n');
}

/** Point this Codex home at OpenRouter. The key stays in the process env. */
export function withOpenRouterProvider(config: string): string {
  const stripped = stripTable(config.replace(/^\s*model_provider\s*=.*$/gm, ''), 'model_providers.openrouter');
  const block = [
    'model_provider = "openrouter"',
    '',
    '[model_providers.openrouter]',
    'name = "OpenRouter"',
    `base_url = "${OPENROUTER_BASE}"`,
    `env_key = "${OPENROUTER_ENV}"`,
    'wire_api = "responses"',
    ''
  ].join('\n');
  return `${stripped.trim()}\n\n${block}`;
}

/** The Claude `--mcp-config` object, as Codex toml tables. HTTP servers name
 *  an env var for the bearer token; the token itself is not written here. */
export function codexMcpFrom(servers: Record<string, {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  type?: string;
  url?: string;
}>): CodexMcpServer[] {
  return Object.entries(servers).map(([name, server]) => {
    const http = (server.url ?? '') !== '' || server.type === 'http';
    if (http) return { name, url: server.url ?? '', bearerEnv: 'MD_BROKER_TOKEN' };
    return { name, command: server.command ?? '', args: server.args ?? [], env: server.env };
  });
}

export function withCodexMcp(config: string, servers: CodexMcpServer[]): string {
  const base = config.replace(/(?:^|\n)# --- munder-hive mcp[\s\S]*$/, '').trimEnd();
  if (servers.length === 0) return `${base}\n`;
  let block = `\n# --- ${CODEX_MCP_MARKER} (auto-generated; do not edit) ---\n`;
  for (const server of servers) {
    const key = JSON.stringify(server.name);
    block += `\n[mcp_servers.${key}]\n`;
    if (server.url) {
      block += `url = ${JSON.stringify(server.url)}\n`;
      if (server.bearerEnv) block += `bearer_token_env_var = ${JSON.stringify(server.bearerEnv)}\n`;
      continue;
    }
    block += `command = ${JSON.stringify(server.command ?? '')}\n`;
    if (server.args && server.args.length > 0) block += `args = ${JSON.stringify(server.args)}\n`;
    const env = server.env ?? {};
    const names = Object.keys(env);
    if (names.length === 0) continue;
    block += `\n[mcp_servers.${key}.env]\n`;
    for (const name of names) block += `${name} = ${JSON.stringify(env[name])}\n`;
  }
  return `${base}\n${block}`;
}

/** Codex's `mcp_tool_call` as the `mcp__server__tool` name the mail and
 *  connector gates already match. */
export function codexMcpName(tool: string | undefined, input: unknown): string | null {
  if (tool !== 'mcp_tool_call' || !input || typeof input !== 'object') return null;
  const row = input as { server?: unknown; tool?: unknown };
  if (typeof row.server !== 'string' || typeof row.tool !== 'string') return null;
  const part = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
  if (!part.test(row.server) || !part.test(row.tool)) return null;
  if (row.server.includes('__') || row.tool.includes('__')) return null;
  return `mcp__${row.server}__${row.tool}`;
}

/** The arguments object inside a Codex MCP call, when it has one. */
export function codexMcpArgs(input: unknown): unknown {
  if (!input || typeof input !== 'object') return input;
  const row = input as { arguments?: unknown; args?: unknown };
  const args = row.arguments ?? row.args;
  return args && typeof args === 'object' ? args : input;
}

const PATCH_FILE = /^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm;

export function applyPatchPaths(input: unknown): string[] {
  const text = patchText(input);
  const out: string[] = [];
  for (const match of text.matchAll(PATCH_FILE)) {
    const file = match[1].trim();
    if (file) out.push(file);
  }
  return out;
}

function patchText(input: unknown): string {
  if (typeof input === 'string') return input;
  if (!input || typeof input !== 'object') return '';
  const row = input as { patch?: unknown; input?: unknown; command?: unknown };
  const raw = row.patch ?? row.input ?? row.command;
  return typeof raw === 'string' ? raw : '';
}

const SHELL_TOOLS: ReadonlySet<string> = new Set(['bash', 'shell', 'shell_command', 'unified_exec', 'exec_command']);

export type CodexFolderCall = { tool: 'Read' | 'Edit'; input: { file_path: string } };

/** File paths a Codex tool touches, judged as Claude's Read or Edit.
 *  `'unchecked'` means a patch named no file, so the call is refused.
 *  Shell text is left alone. */
export function codexFolderCalls(
  tool: string,
  input: unknown,
  known: { reads: ReadonlySet<string>; writes: ReadonlySet<string> }
): CodexFolderCall[] | 'unchecked' | null {
  const name = tool.toLowerCase();
  if (name === 'apply_patch' || name === 'applypatch') {
    const paths = applyPatchPaths(input);
    if (paths.length === 0) return 'unchecked';
    return paths.map((file_path) => ({ tool: 'Edit', input: { file_path } }));
  }
  if (SHELL_TOOLS.has(name) || known.reads.has(tool) || known.writes.has(tool)) return null;
  if (!input || typeof input !== 'object') return null;
  const row = input as Record<string, unknown>;
  const file = ['file_path', 'notebook_path', 'path']
    .map((key) => (typeof row[key] === 'string' ? row[key].trim() : ''))
    .find((value) => value.length > 0);
  if (!file) return null;
  return [{ tool: 'Read', input: { file_path: file } }];
}
