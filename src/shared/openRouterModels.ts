/**
 * OpenRouter's public model list for the searchable picker. The office key
 * is only for starting members; the list itself is public and may be fetched
 * without it. Labels are what the owner picks from — never a typed slug.
 */
import { OPENROUTER_BASE, openRouterSlugOk } from './codexOffice';

export const OPENROUTER_MODELS_URL = `${OPENROUTER_BASE}/models`;

/** One row the picker can show. `id` is the `--model` value. */
export interface OpenRouterModel {
  id: string;
  label: string;
}

/** Cap how many rows a search shows at once. The full list stays in memory. */
export const OPENROUTER_SEARCH_LIMIT = 80;

/** Turn OpenRouter's `/models` JSON into picker rows. Bad rows are dropped. */
export function parseOpenRouterModels(raw: unknown): OpenRouterModel[] {
  if (!raw || typeof raw !== 'object') return [];
  const data = (raw as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const out: OpenRouterModel[] = [];
  const seen = new Set<string>();
  for (const row of data) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof (row as { id?: unknown }).id === 'string' ? (row as { id: string }).id.trim() : '';
    if (!openRouterSlugOk(id) || seen.has(id)) continue;
    const name = typeof (row as { name?: unknown }).name === 'string'
      ? (row as { name: string }).name.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
    const label = (name || id).slice(0, 80);
    if (!label) continue;
    seen.add(id);
    out.push({ id, label });
  }
  return out;
}

/** Filter by label or id. Empty query returns the leading slice. */
export function filterOpenRouterModels(
  models: readonly OpenRouterModel[],
  query: string,
  limit = OPENROUTER_SEARCH_LIMIT
): OpenRouterModel[] {
  const q = query.trim().toLowerCase();
  const matched = q
    ? models.filter((m) => m.label.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
    : models;
  return matched.slice(0, Math.max(0, limit));
}

/** Prefer a friendly label for a known id; otherwise the id itself. */
export function labelForOpenRouterModel(
  models: readonly OpenRouterModel[],
  id: string | undefined
): string {
  if (!id) return '';
  return models.find((m) => m.id === id)?.label ?? id;
}
