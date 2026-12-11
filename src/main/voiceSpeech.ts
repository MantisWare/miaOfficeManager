/**
 * OpenAI speech calls. The token is passed in. This file never reads config,
 * the secret store, or ~/.codex/auth.json, and it never returns the token.
 */
import { speechModelIds } from '../shared/voiceCatalog';

export const OPENAI_MODELS_URL = 'https://api.openai.com/v1/models';
export const OPENAI_SPEECH_URL = 'https://api.openai.com/v1/audio/speech';
export const SPEECH_SECRET = 'apikey:openai-speech';

export interface SpeechChoice {
  token: string;
  source: 'key' | 'codex';
}

export interface SpeechRequest {
  model: string;
  voice: string;
  input: string;
}

export type SpeechFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<{
  ok: boolean;
  status: number;
  json?: () => Promise<unknown>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  text?: () => Promise<string>;
}>;

export type SpeechProbe =
  | { ok: true; models: string[] }
  | { ok: false; status: number; unable: boolean };

export type SpeechAudio =
  | { ok: true; wav: Buffer }
  | { ok: false; status: number; unable: boolean };

/** The office key wins. Codex is used only when no key is saved. */
export function chooseSpeechToken(key: string | null | undefined, codexToken: string | null | undefined): SpeechChoice | null {
  const saved = key?.trim() ?? '';
  if (saved.length > 0) return { token: saved, source: 'key' };
  const codex = codexToken?.trim() ?? '';
  if (codex.length > 0) return { token: codex, source: 'codex' };
  return null;
}

/** One speech credential from a Codex auth file. Refresh tokens are not speech credentials. */
export function codexSpeechToken(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.OPENAI_API_KEY === 'string' && rec.OPENAI_API_KEY.trim().length > 0) return rec.OPENAI_API_KEY.trim();
  const tokens = rec.tokens;
  if (!tokens || typeof tokens !== 'object') return null;
  const access = (tokens as Record<string, unknown>).access_token;
  if (typeof access === 'string' && access.trim().length > 0) return access.trim();
  return null;
}

export function credentialAfterProbe(result: { ok: true } | { ok: false; unable: boolean }): 'accepted' | 'unable' | 'none' {
  if (result.ok) return 'accepted';
  if (result.unable) return 'unable';
  return 'none';
}

function speechUnable(status: number, body: string): boolean {
  if (status === 401 || status === 404) return true;
  return body.includes('model_not_found');
}

async function errorText(res: { text?: () => Promise<string> }): Promise<string> {
  try {
    return await res.text?.() ?? '';
  } catch {
    return '';
  }
}

export async function listSpeechModels(fetchFn: SpeechFetch, token: string): Promise<SpeechProbe> {
  let res: Awaited<ReturnType<SpeechFetch>>;
  try {
    res = await fetchFn(OPENAI_MODELS_URL, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    return { ok: false, status: 0, unable: false };
  }
  if (!res.ok) {
    const text = await errorText(res);
    return { ok: false, status: res.status, unable: speechUnable(res.status, text) };
  }
  const json = await res.json?.() ?? {};
  const data = json && typeof json === 'object' ? (json as { data?: unknown }).data : null;
  const ids: string[] = [];
  if (Array.isArray(data)) {
    for (const row of data) {
      if (row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string') ids.push((row as { id: string }).id);
    }
  }
  return { ok: true, models: speechModelIds(ids) };
}

export async function synthesizeSpeech(fetchFn: SpeechFetch, token: string, body: SpeechRequest): Promise<SpeechAudio> {
  let res: Awaited<ReturnType<SpeechFetch>>;
  try {
    res = await fetchFn(OPENAI_SPEECH_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: body.model, voice: body.voice, input: body.input, response_format: 'wav' })
    });
  } catch {
    return { ok: false, status: 0, unable: false };
  }
  if (!res.ok) {
    const text = await errorText(res);
    return { ok: false, status: res.status, unable: speechUnable(res.status, text) };
  }
  const bytes = await res.arrayBuffer?.();
  if (!bytes || bytes.byteLength === 0) return { ok: false, status: res.status, unable: false };
  return { ok: true, wav: Buffer.from(bytes) };
}
