/** Whether a batch of inbox mail may be answered on the local model. */

export interface GradeMessage {
  id?: string;
  act: string;
  subject?: string;
  body?: string;
  needsHuman?: boolean;
  requiresReply?: boolean;
  picture?: boolean;
}

export interface LocalReply {
  to: string;
  act: 'inform' | 'done' | 'query';
  subject: string;
  body: string;
}

const SIDE_EFFECT = /\b(send|e-mail|email|mail|bash|shell|terminal|delete|remove|assign|board|whatsapp|pay|invoice|upload|download|click|screenshot|computer|mkdir|sudo|files?|attachment|attach)\b/i;
const ALLOWED_ACT = new Set(['inform', 'done', 'query']);
const MAX_CHARS = 1200;
const MAX_MESSAGES = 3;

export function gradeBatch(input: {
  isGod: boolean;
  ready: boolean;
  vision: boolean;
  messages: GradeMessage[];
}): { ok: true } | { ok: false; reason: string } {
  if (!input.ready) return { ok: false, reason: 'local-not-ready' };
  if (input.isGod) return { ok: false, reason: 'mia' };
  if (input.messages.length === 0) return { ok: false, reason: 'empty' };
  if (input.messages.length > MAX_MESSAGES) return { ok: false, reason: 'too-many' };
  for (const message of input.messages) {
    if (message.needsHuman) return { ok: false, reason: 'needs-human' };
    if (message.picture && !input.vision) return { ok: false, reason: 'needs-vision' };
    if (!ALLOWED_ACT.has(message.act)) return { ok: false, reason: 'act' };
    const text = `${message.subject ?? ''}\n${message.body ?? ''}`;
    if (text.length > MAX_CHARS) return { ok: false, reason: 'long' };
    if (SIDE_EFFECT.test(text)) return { ok: false, reason: 'side-effect' };
  }
  return { ok: true };
}

function stripFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/** Parse a local desk answer. Null when the shape is not one we will send. */
export function parseLocalReplies(text: string): LocalReply[] | null {
  let parsed: unknown;
  try { parsed = JSON.parse(stripFence(text)); } catch { return null; }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const replies = (parsed as { replies?: unknown }).replies;
  if (!Array.isArray(replies)) return null;
  const out: LocalReply[] = [];
  for (const row of replies) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) return null;
    const rec = row as { to?: unknown; act?: unknown; subject?: unknown; body?: unknown };
    if (typeof rec.to !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(rec.to)) return null;
    if (rec.act !== 'inform' && rec.act !== 'done' && rec.act !== 'query') return null;
    if (typeof rec.subject !== 'string' || typeof rec.body !== 'string') return null;
    if (rec.subject.length > 160 || rec.body.length > 2000) return null;
    if (SIDE_EFFECT.test(`${rec.subject}\n${rec.body}`)) return null;
    out.push({ to: rec.to, act: rec.act, subject: rec.subject.trim(), body: rec.body.trim() });
  }
  return out;
}

/** An empty reply list is only valid when nobody is waiting on an answer.
 *  One reply must not close a batch that still has unanswered queries. */
export function repliesFit(messages: GradeMessage[], replies: LocalReply[]): boolean {
  const needing = messages.filter((message) => message.act === 'query' || message.requiresReply === true);
  if (replies.length === 0) {
    return needing.length === 0
      && messages.every((message) => message.act === 'inform' || message.act === 'done');
  }
  return replies.length >= needing.length;
}

export function deskPrompt(messages: GradeMessage[]): string {
  const lines = messages.map((message, index) => [
    `# ${index + 1}`,
    `id: ${message.id ?? ''}`,
    `act: ${message.act}`,
    `subject: ${message.subject ?? ''}`,
    `body: ${message.body ?? ''}`
  ].join('\n'));
  return [
    'You answer short office messages for one team member. Reply with JSON only:',
    '{"replies":[{"to":"mia","act":"inform","subject":"...","body":"..."}]}',
    'act is inform, done, or query. Use replies: [] when every message is inform or done and none needs an answer.',
    'Do not offer to send mail, run commands, or change files.',
    '',
    ...lines
  ].join('\n');
}
