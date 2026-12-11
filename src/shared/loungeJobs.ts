import { loungeJobEligible, type LoungeResearch } from './lounge';
import { RESEARCH_ID } from './research';

export const LOUNGE_JOB_TIMEOUT_MS = 10 * 60_000;
export const LOUNGE_JOB_SUBJECT = 'Lounge briefing';

export interface LoungeJobState {
  day: string;
  passes: Record<string, number>;
  lastPassAt: Record<string, number>;
  running: string | null;
  runningSince: number | null;
  /** Charged floor for cloud passes today, in dollars. */
  chargedUsd?: number;
  /** Research agent's usd at the start of the spend day. */
  spendBaseUsd?: number;
}

export interface LoungePickAgent {
  id: string;
  status: string;
  role: string;
  department: string;
  isGod?: boolean;
  isAssistant?: boolean;
  archived?: boolean;
  /** Epoch ms when the agent became idle (lower = idle longer). */
  idleSince?: number;
}

export function loungeDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function loungeJobStateForDay(now: number, prev: LoungeJobState | null): LoungeJobState {
  const day = loungeDay(now);
  if (prev && prev.day === day) return { ...prev, passes: { ...prev.passes }, lastPassAt: { ...prev.lastPassAt } };
  return { day, passes: {}, lastPassAt: {}, running: null, runningSince: null };
}

const loungeCandidate = (a: LoungePickAgent): boolean =>
  !a.archived && !a.isGod && !a.isAssistant;

export function pickLoungeJob(
  agents: LoungePickAgent[],
  ctx: {
    preset: LoungeResearch;
    officeOpen: boolean;
    researchOn: boolean;
    now: number;
    state: LoungeJobState;
    concurrentRunning: number;
  },
): { agentId: string } | null {
  const eligible: Array<{ id: string; idleSince: number; passes: number }> = [];
  for (const a of agents) {
    if (!loungeCandidate(a)) continue;
    const passesToday = ctx.state.passes[a.id] ?? 0;
    const lastPassAt = ctx.state.lastPassAt[a.id] ?? null;
    const gate = loungeJobEligible({
      preset: ctx.preset,
      officeOpen: ctx.officeOpen,
      agentIdle: a.status === 'idle',
      researchOn: ctx.researchOn,
      passesToday,
      lastPassAt,
      now: ctx.now,
      concurrentRunning: ctx.concurrentRunning,
    });
    if (!gate.ok) continue;
    eligible.push({
      id: a.id,
      idleSince: a.idleSince ?? ctx.now,
      passes: passesToday,
    });
  }
  if (!eligible.length) return null;
  eligible.sort((x, y) => {
    if (x.idleSince !== y.idleSince) return x.idleSince - y.idleSince;
    if (x.passes !== y.passes) return x.passes - y.passes;
    return x.id.localeCompare(y.id);
  });
  return { agentId: eligible[0].id };
}

export function loungeJobBody(input: {
  agentName: string;
  role: string;
  department: string;
  researchName: string;
  inboxPath: string;
  isResearch?: boolean;
  agentId?: string;
}): string {
  const isResearch = input.isResearch === true || input.agentId === RESEARCH_ID;
  const scanLine = isResearch
    ? `You are Research: look up a short **public** scan yourself in ${input.role}'s domain (3–5 headlines or signals with links). Do not message yourself.`
    : `Ask **${input.researchName}** (by name) for a short **public** scan in your domain as ${input.role} (3–5 headlines or signals with links). Send a hive message to "${RESEARCH_ID}" with "act": "query" and a plain question — no private owner details.`;
  return [
    'You are on a **lounge pass** — not regular work. Gather a few current public signals for your role, then stop.',
    scanLine,
    `If ${isResearch ? 'the scan' : input.researchName} does not answer usefully, write nothing and stop.`,
    `Otherwise append **one** briefing block to the lounge inbox at ${input.inboxPath} using this format (at most 5 bullets plus sources), then stop:`,
    '---',
    'agent: <your agent id>',
    `role: ${input.role}`,
    `department: ${input.department}`,
    'topic: <short topic>',
    '- Bullet one',
    'source: <title> | <https://…> | <YYYY-MM-DD>',
    '---',
    'Do **not** create Needs you cards, board cards, or teammate messages for this pass (Research query/reply for the scan is the only allowed hop).',
  ].join('\n');
}