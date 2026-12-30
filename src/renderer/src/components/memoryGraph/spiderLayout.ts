// Who talks to whom is a spider web: Mia stays in the centre and everyone
// else sits on a ring around her. A second ring is used only when one circle
// would pile people on top of each other. Deterministic: the ring order is
// the id order, so a poll does not spin the web.

export interface SpiderOpts {
  width: number;
  height: number;
  hubId: string;
  pinned?: Record<string, { x: number; y: number }>;
  padding?: number;
  insetTop?: number;
  insetBottom?: number;
  /** Pixels kept outside the ring for an avatar and its name. */
  rim?: number;
  /** Minimum space between two people on a ring, centre to centre. */
  gap?: number;
}

export type SpiderPositions = Map<string, { x: number; y: number }>;

interface Slot {
  radius: number;
  index: number;
  count: number;
  ring: number;
}

/** Usable vertical band, shrinking the insets together when the canvas is short. */
function band(width: number, height: number, padding: number, insetTop: number, insetBottom: number): { top: number; bottom: number; cx: number; cy: number } {
  const room = Math.max(0, height / 2 - 2 * padding);
  const fit = insetTop + insetBottom > room ? room / (insetTop + insetBottom || 1) : 1;
  const top = padding + insetTop * fit;
  const bottom = Math.max(top, height - padding - insetBottom * fit);
  return { top, bottom, cx: width / 2, cy: (top + bottom) / 2 };
}

function slotsFor(count: number, fitR: number, gap: number): Slot[] {
  const slots: Slot[] = [];
  if (count === 0) return slots;
  let left = count;
  let radius = Math.max(48, fitR);
  let ring = 0;
  while (left > 0) {
    const cap = Math.max(1, Math.floor((2 * Math.PI * radius) / gap));
    const n = Math.min(left, cap);
    for (let i = 0; i < n; i++) slots.push({ radius, index: i, count: n, ring });
    left -= n;
    const next = radius - gap;
    if (left > 0 && next < 48) {
      for (let i = 0; i < left; i++) slots.push({ radius: 48, index: i, count: left, ring: ring + 1 });
      break;
    }
    radius = next;
    ring += 1;
  }
  return slots;
}

export function spiderLayout(ids: readonly string[], opts: SpiderOpts): SpiderPositions {
  const padding = opts.padding ?? 28;
  const rim = opts.rim ?? 40;
  const gap = opts.gap ?? 80;
  const pinned = opts.pinned ?? {};
  const { top, bottom, cx, cy } = band(opts.width, opts.height, padding, opts.insetTop ?? 0, opts.insetBottom ?? 0);
  const pos: SpiderPositions = new Map();
  const hubId = ids.includes(opts.hubId) ? opts.hubId : null;
  if (hubId !== null) pos.set(hubId, { x: cx, y: cy });

  const ringIds = ids.filter((id) => id !== hubId && pinned[id] === undefined).slice().sort();
  const fitR = Math.max(48, Math.min(opts.width / 2 - padding - rim, (bottom - top) / 2 - rim));
  const slots = slotsFor(ringIds.length, fitR, gap);
  ringIds.forEach((id, i) => {
    const slot = slots[i];
    if (slot === undefined) return;
    const turn = slot.ring % 2 === 0 ? 0 : Math.PI / slot.count;
    const angle = -Math.PI / 2 + turn + (slot.index / slot.count) * Math.PI * 2;
    const x = cx + Math.cos(angle) * slot.radius;
    const y = cy + Math.sin(angle) * slot.radius;
    pos.set(id, {
      x: Math.max(padding, Math.min(opts.width - padding, x)),
      y: Math.max(top, Math.min(bottom, y))
    });
  });

  for (const id of ids) {
    const pin = pinned[id];
    if (id === hubId || pin === undefined) continue;
    pos.set(id, { x: pin.x, y: pin.y });
  }
  return pos;
}
