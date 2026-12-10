/** A line the local-model console can show. Cloud and system logs can use the same shape later. */
export type LocalTraceKind = 'in' | 'out' | 'status' | 'engine';

export interface LocalTraceLine {
  id: number;
  at: number;
  kind: LocalTraceKind;
  text: string;
}

export const LOCAL_TRACE_LIMIT = 200;
export const CONSOLE_RATE_LIMIT = 20;
const TEXT_LIMIT = 2000;

export type ConsoleTab = 'local' | 'cloud' | 'system';

export type ConsoleKind = LocalTraceKind | 'log';

export interface ConsoleLine {
  id: number;
  at: number;
  tab: ConsoleTab;
  kind: ConsoleKind;
  text: string;
}

export interface ConsoleRates {
  local: number | null;
  cloud: number | null;
}

export interface ConsoleMemory {
  lines: ConsoleLine[];
  id: number;
  localRates: number[];
  cloudRates: number[];
}

export function emptyConsole(): ConsoleMemory {
  return { lines: [], id: 1, localRates: [], cloudRates: [] };
}

/** Decode speed from an mlx-vlm log line, or null when the line is not one. */
export function decodeTokensPerSecond(line: string): number | null {
  const decode = /decode=(\d+(?:\.\d+)?) tok\/s/.exec(line);
  const match = decode ?? (line.startsWith('Decode completed:') ? /rate=(\d+(?:\.\d+)?) tok\/s/.exec(line) : null);
  if (!match) return null;
  const rate = Number(match[1]);
  if (!Number.isFinite(rate) || !(rate > 0)) return null;
  return rate;
}

/** Completion tokens per second, or null when the call did not report both. */
export function tokensPerSecond(tokens: number, elapsedMs: number): number | null {
  if (!(tokens > 0) || !(elapsedMs > 0)) return null;
  const rate = (tokens * 1000) / elapsedMs;
  if (!Number.isFinite(rate) || !(rate > 0)) return null;
  return Math.round(rate * 10) / 10;
}

export function averageTokensPerSecond(samples: readonly number[]): number | null {
  const kept = samples.filter((n) => n > 0 && Number.isFinite(n));
  if (kept.length === 0) return null;
  let sum = 0;
  for (const n of kept) sum += n;
  return Math.round((sum / kept.length) * 10) / 10;
}

export function consoleRates(state: ConsoleMemory): ConsoleRates {
  return {
    local: averageTokensPerSecond(state.localRates),
    cloud: averageTokensPerSecond(state.cloudRates)
  };
}

function rememberRate(samples: readonly number[], rate: number | null): number[] {
  if (rate === null || !(rate > 0)) return [...samples];
  const next = [...samples, rate];
  const start = next.length > CONSOLE_RATE_LIMIT ? next.length - CONSOLE_RATE_LIMIT : 0;
  return next.slice(start);
}

/** One console tab keeps its own last 200 lines. A rate can be recorded with no line. */
export function pushConsole(
  state: ConsoleMemory,
  tab: ConsoleTab,
  kind: ConsoleKind,
  text: string,
  at: number,
  rate: number | null = null
): { state: ConsoleMemory; line: ConsoleLine | null } {
  const rated: ConsoleMemory = {
    ...state,
    localRates: tab === 'local' ? rememberRate(state.localRates, rate) : state.localRates,
    cloudRates: tab === 'cloud' ? rememberRate(state.cloudRates, rate) : state.cloudRates
  };
  const clean = clipTraceText(text);
  if (!clean) return { state: rated, line: null };
  const line: ConsoleLine = { id: rated.id, at, tab, kind, text: clean };
  const same = rated.lines.filter((row) => row.tab === tab);
  const others = rated.lines.filter((row) => row.tab !== tab);
  const kept = [...same, line];
  const start = kept.length > LOCAL_TRACE_LIMIT ? kept.length - LOCAL_TRACE_LIMIT : 0;
  return {
    state: { ...rated, id: rated.id + 1, lines: [...others, ...kept.slice(start)] },
    line
  };
}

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
