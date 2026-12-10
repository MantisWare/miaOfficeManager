/**
 * Models an account can actually run, read from that provider after the
 * owner has signed in. The baked catalog is not a stand-in.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readAnthropicModelPage, readClaudeOauthToken, readCodexModels, type ProviderModel } from '../shared/providerModels';
import { userShellPath } from './shellEnv';

const ANTHROPIC_MODELS = 'https://api.anthropic.com/v1/models?limit=100';
const PAGE_CAP = 10;

type ModelFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Every page Anthropic returns for this key or Claude login token. */
export async function listAnthropicModels(token: string, mode: 'apiKey' | 'oauth', fetchFn: ModelFetch): Promise<ProviderModel[]> {
  const headers: Record<string, string> = { 'anthropic-version': '2023-06-01' };
  if (mode === 'apiKey') headers['x-api-key'] = token;
  else {
    headers.Authorization = `Bearer ${token}`;
    headers['anthropic-beta'] = 'oauth-2025-04-20';
  }
  const out: ProviderModel[] = [];
  const seen = new Set<string>();
  let url: string | null = ANTHROPIC_MODELS;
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
      ? `${ANTHROPIC_MODELS}&after_id=${encodeURIComponent(page.lastId)}`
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
