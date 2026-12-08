export type LoungeResearch = 'off' | 'rare' | 'occasional' | 'steady';
export const LOUNGE_RESEARCH_DEFAULT: LoungeResearch = 'occasional';

export function loungeResearchOf(cfg: { loungeResearch?: LoungeResearch }): LoungeResearch {
  return cfg.loungeResearch ?? LOUNGE_RESEARCH_DEFAULT;
}
export const LOUNGE_SEAT_COUNT = 4;
export const LOUNGE_IDLE_DWELL_MS = 45_000;
export const LOUNGE_MAX_CONCURRENT = 1;

export function loungeCadence(preset: LoungeResearch): { maxPerDay: number; minGapMs: number } | null {
  switch (preset) {
    case 'off': return null;
    case 'rare': return { maxPerDay: 1, minGapMs: 6 * 3_600_000 };
    case 'occasional': return { maxPerDay: 3, minGapMs: 2 * 3_600_000 };
    case 'steady': return { maxPerDay: 6, minGapMs: 45 * 60_000 };
    default: {
      const _exhaustive: never = preset;
      return _exhaustive;
    }
  }
}

export function loungeJobEligible(input: {
  preset: LoungeResearch;
  officeOpen: boolean;
  agentIdle: boolean;
  researchOn: boolean;
  passesToday: number;
  lastPassAt: number | null;
  now: number;
  concurrentRunning: number;
}): { ok: true } | { ok: false; reason: string } {
  const cadence = loungeCadence(input.preset);
  if (!cadence) return { ok: false, reason: 'off' };
  if (!input.officeOpen) return { ok: false, reason: 'office-closed' };
  if (!input.agentIdle) return { ok: false, reason: 'not-idle' };
  if (!input.researchOn) return { ok: false, reason: 'research-off' };
  if (input.concurrentRunning >= LOUNGE_MAX_CONCURRENT) return { ok: false, reason: 'busy' };
  if (input.passesToday >= cadence.maxPerDay) return { ok: false, reason: 'daily-cap' };
  if (input.lastPassAt != null && input.now - input.lastPassAt < cadence.minGapMs) {
    return { ok: false, reason: 'gap' };
  }
  return { ok: true };
}