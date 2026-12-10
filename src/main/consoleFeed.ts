/**
 * The debug console: local model traffic, cloud model traffic, and process logs.
 * Each tab keeps its own recent lines, so engine output cannot push a prompt out.
 */
import {
  consoleRates, emptyConsole, pushConsole, tokensPerSecond,
  type ConsoleKind, type ConsoleLine, type ConsoleMemory, type ConsoleRates, type ConsoleTab
} from '../shared/localTrace';

export interface ConsoleEvent {
  line: ConsoleLine | null;
  rates: ConsoleRates;
}

let memory: ConsoleMemory = emptyConsole();
let listener: ((event: ConsoleEvent) => void) | null = null;
const cloudUsage = new Map<string, { output: number; ts: number }>();
let capturing = false;

export function setConsoleListener(fn: ((event: ConsoleEvent) => void) | null): void {
  listener = fn;
}

export function noteConsole(tab: ConsoleTab, kind: ConsoleKind, text: string, rate: number | null = null): void {
  const pushed = pushConsole(memory, tab, kind, text, Date.now(), rate);
  memory = pushed.state;
  if (!pushed.line && rate === null) return;
  try { listener?.({ line: pushed.line, rates: consoleRates(memory) }); } catch { /* the window may already be gone */ }
}

export function consoleSnapshot(): { lines: ConsoleLine[]; rates: ConsoleRates } {
  return { lines: memory.lines, rates: consoleRates(memory) };
}

/** Output tokens are cumulative per agent. The speed is the rise between samples. */
export function noteCloudUsage(agentId: string, output: number, ts: number): void {
  const prev = cloudUsage.get(agentId);
  cloudUsage.set(agentId, { output, ts });
  if (!prev || !(output > prev.output) || !(ts > prev.ts)) return;
  const rate = tokensPerSecond(output - prev.output, ts - prev.ts);
  if (rate === null) return;
  noteConsole('cloud', 'status', '', rate);
}

/** Copy process logs onto the system tab. A log written while copying is ignored. */
export function captureProcessConsole(): void {
  if (capturing) return;
  capturing = true;
  const levels = ['log', 'info', 'warn', 'error'] as const;
  let inside = false;
  for (const level of levels) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      orig(...args);
      if (inside) return;
      inside = true;
      try {
        const text = args.map((arg) => {
          if (typeof arg === 'string') return arg;
          if (arg instanceof Error) return arg.message;
          try { return JSON.stringify(arg); } catch { return String(arg); }
        }).join(' ');
        noteConsole('system', 'log', text);
      } finally {
        inside = false;
      }
    };
  }
}
