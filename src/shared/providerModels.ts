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

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{1,79}$/;

function asModelId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  if (!MODEL_ID.test(id)) return null;
  return id;
}

function asSecret(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 20 || /\s/.test(trimmed)) return null;
  return trimmed;
}

/** Claude's settings.json: the gateway it actually calls, and the models it names. */
export interface ClaudeSettingsAccount {
  baseUrl: string | null;
  token: string | null;
  apiKey: string | null;
  models: ProviderModel[];
}

/** The base URL and named models in Claude Code's settings. Secrets stay out of the model list. */
export function readClaudeSettingsAccount(raw: unknown): ClaudeSettingsAccount {
  const empty: ClaudeSettingsAccount = { baseUrl: null, token: null, apiKey: null, models: [] };
  if (!raw || typeof raw !== 'object') return empty;
  const rec = raw as { env?: unknown; modelSettings?: unknown };
  const env = rec.env && typeof rec.env === 'object' ? rec.env as Record<string, unknown> : {};
  let baseUrl: string | null = null;
  if (typeof env.ANTHROPIC_BASE_URL === 'string' && env.ANTHROPIC_BASE_URL.trim()) {
    try {
      const url = new URL(env.ANTHROPIC_BASE_URL.trim());
      if (url.protocol === 'https:' && !url.username && !url.password) {
        url.search = '';
        url.hash = '';
        baseUrl = url.toString().replace(/\/$/, '');
      }
    } catch { baseUrl = null; }
  }
  const models: ProviderModel[] = [];
  const seen = new Set<string>();
  const add = (id: string | null): void => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    models.push({ id, label: id });
  };
  add(asModelId(env.ANTHROPIC_DEFAULT_OPUS_MODEL));
  add(asModelId(env.ANTHROPIC_DEFAULT_SONNET_MODEL));
  add(asModelId(env.ANTHROPIC_DEFAULT_HAIKU_MODEL));
  if (rec.modelSettings && typeof rec.modelSettings === 'object') {
    for (const key of Object.keys(rec.modelSettings)) add(asModelId(key));
  }
  return { baseUrl, token: asSecret(env.ANTHROPIC_AUTH_TOKEN), apiKey: asSecret(env.ANTHROPIC_API_KEY), models };
}

/** A catalog that is a list of model name strings, such as Snowflake Cortex `/models`. */
export function readNamedModelList(raw: unknown): ProviderModel[] {
  if (!raw || typeof raw !== 'object') return [];
  const models = (raw as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  const out: ProviderModel[] = [];
  const seen = new Set<string>();
  for (const row of models) {
    const id = asModelId(typeof row === 'string' ? row : (row && typeof row === 'object' ? (row as { id?: unknown }).id : null));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = row && typeof row === 'object' ? (row as { display_name?: unknown }).display_name : null;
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
