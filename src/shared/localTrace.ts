/** A line the local-model console can show. Cloud and system logs can use the same shape later. */
export type LocalTraceKind = 'in' | 'out' | 'status' | 'engine';

export interface LocalTraceLine {
  id: number;
  at: number;
  kind: LocalTraceKind;
  text: string;
}

export const LOCAL_TRACE_LIMIT = 200;
const TEXT_LIMIT = 2000;

export function clipTraceText(text: string): string {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (clean.length <= TEXT_LIMIT) return clean;
  return `${clean.slice(0, TEXT_LIMIT)}…`;
}

/** The words sent to the model. Picture bytes stay out of the console. */
export function localTraceInput(prompt: string, pictures: number): string {
  const body = clipTraceText(prompt);
  if (pictures <= 0) return body;
  return pictures === 1 ? `${body} (1 picture)` : `${body} (${pictures} pictures)`;
}

export function pushLocalTrace(
  lines: readonly LocalTraceLine[],
  nextId: number,
  kind: LocalTraceKind,
  text: string,
  at: number
): { lines: LocalTraceLine[]; id: number; line: LocalTraceLine } {
  const line: LocalTraceLine = { id: nextId, at, kind, text: clipTraceText(text) };
  if (!line.text) return { lines: [...lines], id: nextId, line };
  const kept = [...lines, line];
  const start = kept.length > LOCAL_TRACE_LIMIT ? kept.length - LOCAL_TRACE_LIMIT : 0;
  return { lines: kept.slice(start), id: nextId + 1, line };
}
