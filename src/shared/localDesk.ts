import { deskPrompt, gradeBatch, parseLocalReplies, repliesFit, type GradeMessage, type LocalReply } from './hybridGrade';

export type InboxVerdict = 'handled' | 'cloud' | 'busy';

/** Run one local attempt for a batch. `complete` returns null on transport failure. */
export async function settleLocalInbox(input: {
  isGod: boolean;
  ready: boolean;
  vision: boolean;
  busy: boolean;
  messages: GradeMessage[];
  complete: (prompt: string) => Promise<string | null>;
}): Promise<{ verdict: InboxVerdict; reason: string; replies: LocalReply[] }> {
  if (input.busy) return { verdict: 'busy', reason: 'busy', replies: [] };
  const grade = gradeBatch({
    isGod: input.isGod,
    ready: input.ready,
    vision: input.vision,
    messages: input.messages
  });
  if (!grade.ok) return { verdict: 'cloud', reason: grade.reason, replies: [] };
  let text: string | null;
  try { text = await input.complete(deskPrompt(input.messages)); } catch { text = null; }
  if (!text) return { verdict: 'cloud', reason: 'local-failed', replies: [] };
  const replies = parseLocalReplies(text);
  if (!replies || !repliesFit(input.messages, replies)) return { verdict: 'cloud', reason: 'bad-json', replies: [] };
  return { verdict: 'handled', reason: 'local', replies };
}
