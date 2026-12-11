/** Transcript gates for local Whisper. Empty and repeated lines never become a question. */

export interface HeardTranscript {
  text: string;
  noSpeechProb?: number;
  confidence?: number;
}

function repeatedToken(text: string): boolean {
  const tokens = text.split(/\s+/).filter((token) => token.length > 0).map((token) => token.toLowerCase());
  for (let i = 0; i <= tokens.length - 3; i += 1) {
    if (tokens[i] === tokens[i + 1] && tokens[i] === tokens[i + 2]) return true;
  }
  return false;
}

/** The line to keep, or null when it should not be sent or typed. */
export function gateTranscript(input: HeardTranscript): string | null {
  const text = input.text.trim();
  if (text.length <= 2) return null;
  if (repeatedToken(text)) return null;
  if (typeof input.noSpeechProb === 'number' && input.noSpeechProb >= 0.5) return null;
  if (typeof input.confidence === 'number' && input.confidence < 0.3) return null;
  return text;
}

/**
 * The microphone check. One short word is not enough. Two words, or four
 * characters with no spaces, is.
 */
export function setupAccepted(text: string): boolean {
  const gated = gateTranscript({ text });
  if (gated === null) return false;
  const words = gated.split(/\s+/).filter((word) => word.length > 0);
  if (words.length >= 2) return true;
  return gated.includes(' ') !== true && gated.length >= 4;
}

/** True only when the file matches its manifest and the microphone check passed. */
export function whisperReady(manifestBytes: number, fileBytes: number, setupOk: boolean): boolean {
  return setupOk === true && manifestBytes > 0 && fileBytes === manifestBytes;
}

/** Media is allowed only for the hidden capture window. Every other permission stays open. */
export function mediaAllowed(contentsId: number, permission: string, captureId: number): boolean {
  if (permission !== 'media') return true;
  return captureId > 0 && contentsId === captureId;
}

function wordConfidence(tokens: unknown): number | undefined {
  if (!Array.isArray(tokens)) return undefined;
  const probs: number[] = [];
  for (const token of tokens) {
    if (!token || typeof token !== 'object') continue;
    const row = token as { text?: unknown; p?: unknown };
    if (typeof row.text !== 'string' || typeof row.p !== 'number') continue;
    if (/[0-9A-Za-z]/.test(row.text) !== true) continue;
    probs.push(row.p);
  }
  if (probs.length === 0) return undefined;
  return probs.reduce((sum, value) => sum + value, 0) / probs.length;
}

/** whisper-cli JSON. Null means the process did not produce a transcript. */
export function readWhisperResult(raw: string): HeardTranscript | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const transcription = (parsed as { transcription?: unknown }).transcription;
  if (!Array.isArray(transcription)) return null;
  const parts: string[] = [];
  let noSpeechProb: number | undefined;
  const probs: number[] = [];
  for (const segment of transcription) {
    if (!segment || typeof segment !== 'object') continue;
    const row = segment as { text?: unknown; no_speech_prob?: unknown; tokens?: unknown };
    if (typeof row.text === 'string') parts.push(row.text);
    if (typeof row.no_speech_prob === 'number') {
      noSpeechProb = noSpeechProb === undefined ? row.no_speech_prob : Math.max(noSpeechProb, row.no_speech_prob);
    }
    const confidence = wordConfidence(row.tokens);
    if (typeof confidence === 'number') probs.push(confidence);
  }
  const confidence = probs.length > 0 ? probs.reduce((sum, value) => sum + value, 0) / probs.length : undefined;
  return {
    text: parts.join('').trim(),
    ...(noSpeechProb !== undefined ? { noSpeechProb } : {}),
    ...(confidence !== undefined ? { confidence } : {})
  };
}
