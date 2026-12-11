import type { LocalAiMode } from './localCatalog';

/** run starts on the next task. paused keeps the process and skips it. stopped stays down. */
export type LocalHold = 'run' | 'paused' | 'stopped';

export type LocalPhase = 'off' | 'ready' | 'starting' | 'running' | 'paused' | 'stopped';

export type LocalAction = 'start' | 'pause' | 'resume' | 'stop' | 'restart';

export function localPhase(input: {
  mode: LocalAiMode;
  hold: LocalHold;
  starting: boolean;
  alive: boolean;
  installed: boolean;
}): LocalPhase {
  if (input.mode === 'off') return 'off';
  if (input.hold === 'stopped') return 'stopped';
  if (input.hold === 'paused') return 'paused';
  if (input.starting) return 'starting';
  if (input.alive) return 'running';
  if (input.installed) return 'ready';
  return 'stopped';
}

export function localActions(phase: LocalPhase, installed: boolean): LocalAction[] {
  if (phase === 'running') return ['pause', 'stop', 'restart'];
  if (phase === 'paused') return ['resume', 'stop', 'restart'];
  if (phase === 'ready') return ['start'];
  if (phase === 'stopped' && installed) return ['start'];
  return [];
}

/** A task may call the process only while it is up and not paused or stopped. */
export function localReady(phase: LocalPhase): boolean {
  return phase === 'running';
}

/** App launch starts a downloaded model. The engine is installed first when it
 *  is missing. Off stays down. A saved pick that is not on disk still boots
 *  another downloaded model. */
export function shouldBootLocal(input: {
  mode: LocalAiMode;
  /** Missing engines are installed during boot, so this does not block launch. */
  engineReady: boolean;
  /** A missing pick is replaced with a downloaded model before launch. */
  selectedId: string | null;
  installed: readonly string[];
}): boolean {
  if (input.mode === 'off' || input.installed.length === 0) return false;
  return input.engineReady || input.selectedId !== undefined;
}

/** What a footer action or a quit does to the session. Quit kills and does not stay stopped. */
export function applyLocalAction(action: LocalAction | 'shutdown'): { hold: LocalHold; kill: boolean; start: boolean } {
  if (action === 'pause') return { hold: 'paused', kill: false, start: false };
  if (action === 'resume') return { hold: 'run', kill: false, start: false };
  if (action === 'stop') return { hold: 'stopped', kill: true, start: false };
  if (action === 'start') return { hold: 'run', kill: false, start: true };
  if (action === 'restart') return { hold: 'run', kill: true, start: true };
  return { hold: 'run', kill: true, start: false };
}
