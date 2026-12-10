/**
 * Keep a department pod on the platform. The pad is the same size the studio
 * draws (StudioArt Pod), and a center that would hang past the slab is pulled
 * back toward Mia until the pad sits on the floor.
 */
import { S, type Pt } from './iso';

/** Half the platform, in grid units. The same square StudioArt Platform draws. */
export const FLOOR_HALF = 5;

/** How far past its desk a chair's back reaches, and where the front row of a
 *  three or four person pod sits. */
const CHAIR_END = 0.53;
const FRONT_ROW = 0.62;

export interface PodPad {
  hw: number;
  hd: number;
  /** Extra depth in front of the chairs, only when a department plate is drawn. */
  front: number;
  plateGy: number;
}

/** Pad half-width, half-depth, and the plate's place in front of the chairs. */
export const podPad = (n: number, plateW: number): PodPad => {
  const hw = Math.max(n === 1 ? 0.65 : 1.0, plateW > 0 ? plateW / (2 * S) + 0.06 : 0);
  const hd = n <= 2 ? 0.65 : 1.2;
  const plateGy = (n <= 2 ? CHAIR_END : FRONT_ROW + CHAIR_END) + 0.1;
  const front = plateW > 0 ? Math.max(0, plateGy + 0.12 - hd) : 0;
  return { hw, hd, front, plateGy };
};

/** Pull a pod center in until its pad is inside the platform. */
export const fitPodCenter = (gx: number, gy: number, n: number, plateW: number): Pt => {
  const { hw, hd, front } = podPad(n, plateW);
  const minX = -FLOOR_HALF + hw;
  const maxX = FLOOR_HALF - hw;
  const minY = -FLOOR_HALF + hd;
  const maxY = FLOOR_HALF - hd - front;
  const x = gx < minX ? minX : gx > maxX ? maxX : gx;
  const y = gy < minY ? minY : gy > maxY ? maxY : gy;
  return [x, y];
};
