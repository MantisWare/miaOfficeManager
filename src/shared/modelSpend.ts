/**
 * Spend by model for Pulse: cost samples are running totals per (agent, session);
 * this folds them into increments and buckets by model id (team-performance /
 * multi-provider Pulse).
 *
 * No electron or node imports.
 */
import { CostFold } from './costFold';

/** One cost sample with its session key and model (attrs.model). */
export interface ModelCostSample {
  at: number;
  /** `${agentId}\t${session}` — same key CostFold uses elsewhere. */
  key: string;
  usd: number;
  /** Normalized model id, or null/empty when the sample carried none. */
  model: string | null;
}

export interface ModelSpendRow {
  /** Empty string = unknown / missing model on the sample. */
  model: string;
  usd: number;
  share: number;
}

/** Strip Claude Code's `[1m]`-style suffix so variants land in one bucket. */
export function stripModelVariant(model: string | null | undefined): string {
  return (model ?? '').trim().replace(/\[[^\]]*\]\s*$/, '');
}

/**
 * Fold cost samples into spend per model. `seed` is each session's last running
 * total before the window (so the first in-window sample yields a true delta).
 * Samples must be sorted by `at` ascending. Only samples with `at` in
 * [fromMs, toMs] contribute; earlier ones are ignored (use seed instead).
 */
export function spendByModel(
  samples: readonly ModelCostSample[],
  seed: Readonly<Record<string, number>>,
  fromMs: number,
  toMs: number
): ModelSpendRow[] {
  const fold = new CostFold();
  for (const [key, usd] of Object.entries(seed)) fold.seed(key, usd);
  const buckets = new Map<string, number>();
  for (const s of samples) {
    if (s.at < fromMs || s.at > toMs) continue;
    const inc = fold.add(s.key, s.usd);
    if (!(inc > 0)) continue;
    const model = stripModelVariant(s.model);
    buckets.set(model, (buckets.get(model) ?? 0) + inc);
  }
  const total = [...buckets.values()].reduce((n, v) => n + v, 0);
  return [...buckets.entries()]
    .map(([model, usd]) => ({ model, usd, share: total > 0 ? usd / total : 0 }))
    .sort((a, b) => b.usd - a.usd || a.model.localeCompare(b.model));
}

/** Scale raw model rows (plan dollars) while keeping shares. */
export function scaleModelSpend(rows: readonly ModelSpendRow[], factor: number): ModelSpendRow[] {
  if (!(factor > 0) || factor === 1) return [...rows];
  return rows.map((r) => ({ ...r, usd: r.usd * factor }));
}
