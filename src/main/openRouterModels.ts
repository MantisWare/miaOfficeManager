/**
 * Fetch + cache OpenRouter's model list for the searchable picker.
 * Never fatal: a failed fetch keeps the last good cache, or an empty list.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getText } from './fetchText';
import { OPENROUTER_ENV } from '../shared/codexOffice';
import { openRouterSlugOk } from '../shared/codexOffice';
import {
  OPENROUTER_MODELS_URL,
  parseOpenRouterModels,
  type OpenRouterModel
} from '../shared/openRouterModels';

const TTL_MS = 6 * 60 * 60 * 1000;

export interface OpenRouterModelsResult {
  models: OpenRouterModel[];
  fetchedAt: number;
  stale: boolean;
}

let readKey: () => string | undefined = () => undefined;

/** Optional office key for the models request. The list is public without it. */
export function setOpenRouterModelsKey(read: () => string | undefined): void {
  readKey = read;
}

function readCachedModels(raw: unknown): OpenRouterModel[] {
  if (!Array.isArray(raw)) return [];
  const out: OpenRouterModel[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof (row as { id?: unknown }).id === 'string' ? (row as { id: string }).id : '';
    const label = typeof (row as { label?: unknown }).label === 'string' ? (row as { label: string }).label.trim() : '';
    if (!openRouterSlugOk(id) || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: label.slice(0, 80) });
  }
  return out;
}

export async function loadOpenRouterModels(
  cachePath: string,
  opts: { force?: boolean; fetch?: (url: string, headers?: Record<string, string>) => Promise<string> } = {}
): Promise<OpenRouterModelsResult> {
  let cached: { models: OpenRouterModel[]; fetchedAt: number } | null = null;
  try {
    if (existsSync(cachePath)) {
      const read = JSON.parse(readFileSync(cachePath, 'utf8'));
      const models = readCachedModels(read?.models);
      if (models.length > 0 && typeof read.fetchedAt === 'number' && read.url === OPENROUTER_MODELS_URL) {
        cached = { models, fetchedAt: read.fetchedAt };
      }
    }
  } catch { cached = null; }

  if (cached && !opts.force && Date.now() - cached.fetchedAt < TTL_MS) {
    return { models: cached.models, fetchedAt: cached.fetchedAt, stale: false };
  }

  try {
    const key = readKey();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (key) headers.Authorization = `Bearer ${key}`;
    const body = await (opts.fetch
      ? opts.fetch(OPENROUTER_MODELS_URL, headers)
      : getText(OPENROUTER_MODELS_URL, { timeoutMs: 10_000, deadlineMs: 30_000, headers }));
    const models = parseOpenRouterModels(JSON.parse(body));
    if (models.length === 0) throw new Error('empty openrouter model list');
    const payload = { models, fetchedAt: Date.now() };
    try {
      mkdirSync(dirname(cachePath), { recursive: true });
      writeFileSync(cachePath, JSON.stringify({ ...payload, url: OPENROUTER_MODELS_URL }));
    } catch { /* cache is optional */ }
    return { ...payload, stale: false };
  } catch {
    if (cached) return { models: cached.models, fetchedAt: cached.fetchedAt, stale: true };
    return { models: [], fetchedAt: 0, stale: true };
  }
}
