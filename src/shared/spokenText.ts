/** The short line GPT reads. The dock keeps the full reply. */

export const SPOKEN_CAP = 400;

export function spokenPrompt(reply: string): string {
  return 'Say this aloud in one to three short sentences. No markdown, no lists, no file paths, no links. Use the same language as the text.\n\n' + reply;
}

export function capSpoken(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= SPOKEN_CAP) return trimmed;
  return trimmed.slice(0, SPOKEN_CAP).trim();
}

/** First two sentences, markdown markers removed, then capped. */
export function plainSentences(reply: string): string {
  const plain = reply
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_`>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = plain.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter((part) => part.length > 0);
  const two = parts.slice(0, 2).join(' ');
  return capSpoken(two.length > 0 ? two : plain);
}

/** A non-empty summary wins. An empty or missing one falls back to the reply's first two sentences. */
export function spokenFrom(reply: string, summary: string | null): string {
  const short = summary?.trim() ?? '';
  if (short.length > 0) return capSpoken(short);
  return plainSentences(reply);
}
