/**
 * Floor lounge zone around the water cooler (grid units, same space as iso.ts).
 * Hit rect and seats are consumed by StudioStage click/presence (tasks 8–9).
 */
import { LOUNGE_SEAT_COUNT } from '@shared/lounge';
import type { Pt } from './iso';

/** Grid anchor for the lounge; matches the cooler in DECOR. */
export const LOUNGE_COOLER_AT: Pt = [4.45, -4.45];

/** Seat offsets from the cooler — cardinals, clear of the cooler footprint. */
const SEAT_OFFSETS: readonly Pt[] = [
  [-0.72, 0],
  [0, 0.68],
  [0.72, 0],
  [0, -0.72]
];

export function loungeSeats(coolerAt: Pt): Pt[] {
  const [cx, cy] = coolerAt;
  return SEAT_OFFSETS.slice(0, LOUNGE_SEAT_COUNT).map(([dx, dy]) => [cx + dx, cy + dy] as Pt);
}

/** Axis-aligned lounge bounds on the floor grid (min corner + size). */
export interface LoungeHitRect {
  gx: number;
  gy: number;
  w: number;
  d: number;
}

/** Padding around seats and furniture; always contains the cooler cell. */
export function loungeHitRect(coolerAt: Pt): LoungeHitRect {
  const seats = loungeSeats(coolerAt);
  const [cx, cy] = coolerAt;
  let minX = cx - 0.35;
  let maxX = cx + 0.35;
  let minY = cy - 0.35;
  let maxY = cy + 0.35;
  for (const [sx, sy] of seats) {
    minX = Math.min(minX, sx - 0.28);
    maxX = Math.max(maxX, sx + 0.28);
    minY = Math.min(minY, sy - 0.28);
    maxY = Math.max(maxY, sy + 0.28);
  }
  const pad = 0.22;
  return {
    gx: minX - pad,
    gy: minY - pad,
    w: maxX - minX + 2 * pad,
    d: maxY - minY + 2 * pad
  };
}

export function loungeContainsGrid(rect: LoungeHitRect, gx: number, gy: number): boolean {
  return gx >= rect.gx && gx <= rect.gx + rect.w && gy >= rect.gy && gy <= rect.gy + rect.d;
}