/** Model rows the account picker can show. `id` is what Mia runs on. */
export interface ProviderModel {
  id: string;
  label: string;
}

export interface AnthropicModelPage {
  models: ProviderModel[];
  hasMore: boolean;
  lastId: string | null;
}

/** One page of Anthropic's `GET /v1/models`. Bad rows are dropped. */
export function readAnthropicModelPage(raw: unknown): AnthropicModelPage {
  if (!raw || typeof raw !== 'object') return { models: [], hasMore: false, lastId: null };
  const rec = raw as { data?: unknown; has_more?: unknown; last_id?: unknown };
  const models: ProviderModel[] = [];
  const seen = new Set<string>();
  if (Array.isArray(rec.data)) {
    for (const row of rec.data) {
      if (!row || typeof row !== 'object') continue;
      const id = (row as { id?: unknown }).id;
      const name = (row as { display_name?: unknown }).display_name;
      if (typeof id !== 'string') continue;
      const trimmed = id.trim();
      if (!trimmed || seen.has(trimmed) || /\s/.test(trimmed)) continue;
      seen.add(trimmed);
      const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : trimmed;
      models.push({ id: trimmed, label });
    }
  }
  const last = typeof rec.last_id === 'string' && rec.last_id.trim() ? rec.last_id.trim() : null;
  const lastId = last ?? (models.length > 0 ? models[models.length - 1].id : null);
  return { models, hasMore: rec.has_more === true, lastId };
}

/** Codex `debug models`: only the rows Codex itself lists. */
export function readCodexModels(raw: unknown): ProviderModel[] {
  if (!raw || typeof raw !== 'object') return [];
  const models = (raw as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  const out: ProviderModel[] = [];
  const seen = new Set<string>();
  for (const row of models) {
    if (!row || typeof row !== 'object') continue;
    if ((row as { visibility?: unknown }).visibility !== 'list') continue;
    const slug = (row as { slug?: unknown }).slug;
    const name = (row as { display_name?: unknown }).display_name;
    if (typeof slug !== 'string') continue;
    const id = slug.trim();
    if (!id || seen.has(id) || /\s/.test(id)) continue;
    seen.add(id);
    const label = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : id;
    out.push({ id, label });
  }
  return out;
}

/** The access token in Claude's `.credentials.json`, or null. */
export function readClaudeOauthToken(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const token = (raw as { claudeAiOauth?: { accessToken?: unknown } }).claudeAiOauth?.accessToken;
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (trimmed.length < 20 || /\s/.test(trimmed)) return null;
  return trimmed;
}
