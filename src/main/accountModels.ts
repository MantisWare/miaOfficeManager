/**
 * Models an account can actually run, read from that provider after the
 * owner has signed in. The baked catalog is not a stand-in.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readAnthropicModelPage, readClaudeOauthToken, readClaudeSettingsAccount, readCodexModels, readNamedModelList, type ClaudeSettingsAccount, type ProviderModel } from '../shared/providerModels';
import { claudeSettingsDir } from './claudeHome';
import { userShellPath } from './shellEnv';

const ANTHROPIC_MODELS = 'https://api.anthropic.com/v1/models?limit=100';
const PAGE_CAP = 10;

type ModelFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Every page Anthropic returns for this key or Claude login token. `start` is the first page, so a gateway base can be asked the same way. */
export async function listAnthropicModels(token: string, mode: 'apiKey' | 'oauth' | 'bearer', fetchFn: ModelFetch, start = ANTHROPIC_MODELS): Promise<ProviderModel[]> {
  const headers: Record<string, string> = { 'anthropic-version': '2023-06-01', Accept: 'application/json' };
  if (mode === 'apiKey') headers['x-api-key'] = token;
  else {
    headers.Authorization = `Bearer ${token}`;
    if (mode === 'oauth') headers['anthropic-beta'] = 'oauth-2025-04-20';
  }
  const out: ProviderModel[] = [];
  const seen = new Set<string>();
  let url: string | null = start;
  let pages = 0;
  while (url && pages < PAGE_CAP) {
    pages += 1;
    const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error('anthropic models');
    const page = readAnthropicModelPage(await res.json());
    for (const row of page.models) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(row);
    }
    const more: string | null = page.hasMore && page.lastId && !url.includes(`after_id=${encodeURIComponent(page.lastId)}`)
      ? `${start}${start.includes('?') ? '&' : '?'}after_id=${encodeURIComponent(page.lastId)}`
      : null;
    url = more;
  }
  return out;
}

/** `codex debug models`, the catalog Codex shows this login. */
export function codexModelsJson(bin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, ['debug', 'models'], {
      timeout: 20_000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, PATH: userShellPath() }
    }, (err, stdout) => {
      if (err) reject(err);
      else resolve(String(stdout ?? ''));
    });
  });
}

export function parseCodexModelsJson(text: string): ProviderModel[] {
  return readCodexModels(JSON.parse(text));
}

/** Claude Code's settings for this office, or the usual folder when the office shares a login. */
export function claudeSettingsAccount(officeDir: string | null): ClaudeSettingsAccount {
  const file = join(officeDir ?? claudeSettingsDir(), 'settings.json');
  try {
    return readClaudeSettingsAccount(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return { baseUrl: null, token: null, apiKey: null, models: [] };
  }
}

/**
 * Models from the gateway Claude's settings point at. A list endpoint that
 * answers is the catalog. When it does not, the models Claude itself names in
 * those settings are what this account can run.
 */
export async function listClaudeGatewayModels(account: ClaudeSettingsAccount, fetchFn: ModelFetch): Promise<{ models: ProviderModel[]; failed: boolean }> {
  const token = account.token ?? account.apiKey;
  if (!account.baseUrl || !token) return { models: account.models, failed: false };
  const mode = account.token ? 'bearer' : 'apiKey';
  let live: ProviderModel[] = [];
  let failed = false;
  try {
    live = await listAnthropicModels(token, mode, fetchFn, `${account.baseUrl}/v1/models?limit=100`);
  } catch {
    failed = true;
  }
  if (live.length === 0 && account.baseUrl.includes('/api/v2/cortex')) {
    try {
      const res = await fetchFn(`${account.baseUrl}/models`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'X-Snowflake-Authorization-Token-Type': 'PROGRAMMATIC_ACCESS_TOKEN'
        },
        signal: AbortSignal.timeout(15_000)
      });
      if (!res.ok) failed = true;
      else {
        live = readNamedModelList(await res.json());
        failed = false;
      }
    } catch {
      failed = true;
    }
  }
  const models: ProviderModel[] = [];
  const seen = new Set<string>();
  for (const row of [...live, ...account.models]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    models.push(row);
  }
  return { models, failed: failed && models.length === 0 };
}

/** Claude can be asked for models with the key this office chose, a login
 *  token, a gateway named in its settings, or the Claude Code already signed
 *  in on this computer. An API key office uses that key until the owner
 *  switches to the signed in CLI. */
export function claudeCanListModels(input: { apiKeyMethod: boolean; hasKey: boolean; oauth: boolean; gateway: boolean; cliSignedIn: boolean }): boolean {
  if (input.apiKeyMethod) return input.hasKey;
  return input.oauth || input.gateway || input.hasKey || input.cliSignedIn;
}

/** Claude's saved login token, from the office folder or the usual one. */
export function claudeOauthToken(officeDir: string | null): string | null {
  const dirs = officeDir ? [officeDir, join(homedir(), '.claude')] : [join(homedir(), '.claude')];
  for (const dir of dirs) {
    try {
      const token = readClaudeOauthToken(JSON.parse(readFileSync(join(dir, '.credentials.json'), 'utf8')));
      if (token) return token;
    } catch { /* the other folder, or no file */ }
  }
  return null;
}
