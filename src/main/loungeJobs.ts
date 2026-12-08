import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOUNGE_JOB_SUBJECT,
  LOUNGE_JOB_TIMEOUT_MS,
  loungeDay,
  loungeJobBody,
  loungeJobStateForDay,
  pickLoungeJob,
  type LoungeJobState,
  type LoungePickAgent,
} from '../shared/loungeJobs';
import { loungeResearchOf, type LoungeResearch } from '../shared/lounge';
import { RESEARCH_ID } from '../shared/research';

export {
  LOUNGE_JOB_SUBJECT,
  LOUNGE_JOB_TIMEOUT_MS,
  loungeJobBody,
  loungeJobStateForDay,
  pickLoungeJob,
  type LoungeJobState,
  type LoungePickAgent,
} from '../shared/loungeJobs';

const STATE_REL = 'lounge/state.json';

export interface LoungeJobsDeps {
  getHiveRoot: () => string | null;
  isOfficeOpen: () => boolean;
  isResearchOn: () => boolean;
  getPreset: () => LoungeResearch;
  listAgents: () => LoungePickAgent[];
  send: (to: string, body: string) => void;
  researchName: () => string;
  agentName: (id: string) => string;
  loungeStore: { tidyInbox: () => void; ensure: () => void };
  now?: () => number;
}

const emptyState = (now: number): LoungeJobState => loungeJobStateForDay(now, null);

const readState = (root: string, now: number): LoungeJobState => {
  const path = join(root, STATE_REL);
  if (!existsSync(path)) return emptyState(now);
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as LoungeJobState;
    if (!raw || typeof raw !== 'object' || typeof raw.day !== 'string') return emptyState(now);
    return loungeJobStateForDay(now, {
      day: raw.day,
      passes: raw.passes && typeof raw.passes === 'object' ? raw.passes : {},
      lastPassAt: raw.lastPassAt && typeof raw.lastPassAt === 'object' ? raw.lastPassAt : {},
      running: typeof raw.running === 'string' ? raw.running : null,
      runningSince: typeof raw.runningSince === 'number' ? raw.runningSince : null,
    });
  } catch {
    return emptyState(now);
  }
};

const writeState = (root: string, state: LoungeJobState): void => {
  const loungeDir = join(root, 'lounge');
  mkdirSync(loungeDir, { recursive: true });
  writeFileSync(join(root, STATE_REL), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
};

export class LoungeJobs {
  private state: LoungeJobState | null = null;

  constructor(private deps: LoungeJobsDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  private root(): string | null {
    return this.deps.getHiveRoot();
  }

  private loadState(): LoungeJobState | null {
    const root = this.root();
    if (!root) return null;
    this.state = readState(root, this.now());
    return this.state;
  }

  private saveState(state: LoungeJobState): void {
    const root = this.root();
    if (!root) return;
    this.state = state;
    writeState(root, state);
  }

  running(): string | null {
    if (this.state) return this.state.running;
    const loaded = this.loadState();
    return loaded?.running ?? null;
  }

  preempt(agentId: string): void {
    const state = this.loadState();
    if (!state || state.running !== agentId) return;
    this.saveState({ ...state, running: null, runningSince: null });
  }

  private clearRunningIfStale(state: LoungeJobState, now: number): LoungeJobState {
    if (!state.running) return state;
    const since = state.runningSince ?? 0;
    if (now - since >= LOUNGE_JOB_TIMEOUT_MS) {
      return { ...state, running: null, runningSince: null };
    }
    return state;
  }

  tick(): void {
    try {
      this.deps.loungeStore.tidyInbox();
    } catch {
      /* best-effort */
    }
    if (!this.deps.isOfficeOpen() || !this.deps.isResearchOn()) return;
    const root = this.root();
    if (!root) return;
    const now = this.now();
    let state = this.clearRunningIfStale(this.loadState() ?? emptyState(now), now);
    const concurrentRunning = state.running ? 1 : 0;
    if (concurrentRunning >= 1) {
      this.saveState(state);
      return;
    }
    const pick = pickLoungeJob(this.deps.listAgents(), {
      preset: loungeResearchOf({ loungeResearch: this.deps.getPreset() }),
      officeOpen: true,
      researchOn: true,
      now,
      state,
      concurrentRunning: 0,
    });
    if (!pick) {
      this.saveState(state);
      return;
    }
    try {
      this.deps.loungeStore.ensure();
    } catch {
      /* best-effort */
    }
    const picked = this.deps.listAgents().find((a) => a.id === pick.agentId);
    const inboxPath = join(root, 'lounge', 'inbox.md');
    const body = loungeJobBody({
      agentName: this.deps.agentName(pick.agentId),
      role: picked?.role ?? 'agent',
      department: picked?.department ?? 'team',
      researchName: this.deps.researchName(),
      inboxPath,
      agentId: pick.agentId,
      isResearch: pick.agentId === RESEARCH_ID,
    });
    this.deps.send(pick.agentId, body);
    const passes = { ...state.passes, [pick.agentId]: (state.passes[pick.agentId] ?? 0) + 1 };
    const lastPassAt = { ...state.lastPassAt, [pick.agentId]: now };
    state = {
      ...state,
      passes,
      lastPassAt,
      running: pick.agentId,
      runningSince: now,
    };
    this.saveState(state);
  }
}

/** Hive message sender wraps subject; kept for index wiring clarity. */
export function loungeJobSend(
  hiveSend: (msg: { to: string; act: 'inform'; subject: string; body: string }, from: string) => void,
  to: string,
  body: string,
): void {
  hiveSend({ to, act: 'inform', subject: LOUNGE_JOB_SUBJECT, body }, 'scheduler');
}