/**
 * One short spoken version of a reply. Cloud calls have no tools and do not
 * enter the office queue. The local model is used only when the caller says
 * the local model wrote the reply.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readChatText } from '../shared/localChat';
import { spokenFrom, spokenPrompt } from '../shared/spokenText';
import type { AgentProvider } from '../shared/agentProvider';
import { OPENROUTER_BASE, OPENROUTER_SECRET } from '../shared/codexOffice';
import { claudeOauthToken } from './accountModels';
import { readConfig } from './config';
import { getSecret } from './integrations';
import { localComplete } from './localRuntime';
import { officeClaudeDir } from './officeSettings';
import { SPEECH_SECRET, chooseSpeechToken, codexSpeechToken } from './voiceSpeech';

const ANTHROPIC_MESSAGES = 'https://api.anthropic.com/v1/messages';
const OPENAI_CHAT = 'https://api.openai.com/v1/chat/completions';

function codexToken(): string | null {
  const file = join(homedir(), '.codex', 'auth.json');
  if (!existsSync(file)) return null;
  try {
    return codexSpeechToken(JSON.parse(readFileSync(file, 'utf8')) as unknown);
  } catch {
    return null;
  }
}

async function claudeShort(prompt: string, model: string): Promise<string | null> {
  const cfg = readConfig();
  const key = cfg.claudeAuth === 'apiKey' ? (getSecret('apikey:anthropic') ?? null) : null;
  const token = key ?? claudeOauthToken(officeClaudeDir());
  if (!token || model.length === 0) return null;
  const headers: Record<string, string> = { 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
  if (key) headers['x-api-key'] = token;
  else {
    headers.Authorization = `Bearer ${token}`;
    headers['anthropic-beta'] = 'oauth-2025-04-20';
  }
  const res = await fetch(ANTHROPIC_MESSAGES, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model, max_tokens: 120, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(20_000)
  });
  if (!res.ok) return null;
  const json = await res.json() as { content?: Array<{ type?: string; text?: string }> };
  const text = json.content?.find((part) => part.type === 'text')?.text ?? '';
  return text.trim().length > 0 ? text : null;
}

async function codexShort(prompt: string, model: string): Promise<string | null> {
  const choice = chooseSpeechToken(getSecret(SPEECH_SECRET) ?? null, codexToken());
  if (!choice) return null;
  const id = model.includes('gpt') ? model : 'gpt-4o-mini';
  const res = await fetch(OPENAI_CHAT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${choice.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: id, max_tokens: 120, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(20_000)
  });
  if (!res.ok) return null;
  const text = readChatText(await res.json(), 'openai');
  return text.trim().length > 0 ? text : null;
}

async function openRouterShort(prompt: string, model: string): Promise<string | null> {
  const key = getSecret(OPENROUTER_SECRET);
  if (!key || model.length === 0) return null;
  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 120, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(20_000)
  });
  if (!res.ok) return null;
  const text = readChatText(await res.json(), 'openai');
  return text.trim().length > 0 ? text : null;
}

async function cloudShort(prompt: string): Promise<string | null> {
  const cfg = readConfig();
  const provider: AgentProvider = cfg.godProvider ?? 'claude';
  const model = cfg.godModel ?? '';
  switch (provider) {
    case 'codex':
      return codexShort(prompt, model);
    case 'openrouter':
      return openRouterShort(prompt, model);
    case 'claude':
      return claudeShort(prompt, model);
    case 'gemini':
      return null;
    default: {
      const unexpected: never = provider;
      return unexpected;
    }
  }
}

export async function summarizeForSpeech(reply: string, writer: 'local' | 'cloud'): Promise<string> {
  let summary: string | null = null;
  try {
    const prompt = spokenPrompt(reply);
    summary = writer === 'local'
      ? await localComplete(prompt, undefined, { keepAlive: true })
      : await cloudShort(prompt);
  } catch {
    summary = null;
  }
  return spokenFrom(reply, summary);
}
