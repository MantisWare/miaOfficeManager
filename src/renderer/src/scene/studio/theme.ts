/**
 * Studio scene colors (branding/DESIGN.md 3.4, 8.2 to 8.5), light and dark.
 * These are illustration faces, not UI tokens: the UI around the stage uses the
 * --cth-* tokens. Department families come from tokens.ts; dark twins are
 * derived from them by rule so the two can never drift.
 */
import { cardSurface, departments, type DepartmentName } from '@/design/tokens';

export interface SceneTokens {
  rim: string; rimOp: number;
  platSh: string; platShOp: number; platL: string; platR: string; bandOp: number;
  floor0: string; floor1: string; grid: string; gridOp: number; edgeF: string; edgeB: string;
  /** The program mark lettered on the platform's right side face. */
  markFill: string; markOp: number;
  flowSh: string; flowShOp: number; under: string; underOp: number;
  papSh: string; papShOp: number; papL: string; papR: string; papTop: string;
  postB: [string, string, string]; postP: [string, string, string]; boxFront: string;
  bill: [string, string, string]; slot: string; env: string;
  desk: string; metal: [string, string, string]; kbase: string; mon: [string, string, string];
  kb: string; kbBd: string; mug: string;
  seat: [string, string, string]; back: [string, string, string]; pot: [string, string, string];
  scrOff: string; spillOp: number; bub: string; bubBd: string; inset: string; insetOp: number;
  hbBase: [string, string, string]; hbFloor: [string, string, string]; ring: string;
  board: string; boardBd: string; wall: string; hdesk: [string, string, string];
  tray: [string, string, string]; tray2: [string, string, string];
  hseat: [string, string, string]; hback: [string, string, string];
  reflOp: [number, number]; mbg: string; ink2: string;
  glassB: [string, number, string, number]; glassF: [string, number, string, number];
  glowOp: [number, number]; tokBg: string; stem: string; pole: string; scr0: string;
  req: string; coral: string; green: string; blue: string; violet: string; amber: string; indigo: string;
}

const LIGHT: SceneTokens = {
  rim: '#FFFFFF', rimOp: 0.75,
  platSh: '#1A1A1A', platShOp: 0.16, platL: '#E4E4E0', platR: '#D4D4CE', bandOp: 0.4,
  floor0: '#F4F4F1', floor1: '#E8E8E4', grid: '#FFFFFF', gridOp: 0.7, edgeF: '#FFFFFF', edgeB: '#D4D4CE',
  markFill: '#3F3F42', markOp: 1,
  flowSh: '#1A1A1A', flowShOp: 0.08, under: '#FFFFFF', underOp: 0.9,
  papSh: '#1A1A1A', papShOp: 0.12, papL: '#F4F4F1', papR: '#E4E4E0', papTop: '#FFFFFF',
  postB: ['#FFFFFF', '#E4E4E0', '#D4D4CE'], postP: ['#F7F7F5', '#ECECE9', '#DCDCD6'], boxFront: '#FFFFFF',
  bill: ['#F8D4D4', '#FFFFFF', '#F0B4B4'], slot: '#1A1A1A', env: '#FFFFFF',
  desk: '#FFFFFF', metal: ['#4A4A4E', '#3A3A3E', '#2A2A2E'], kbase: '#5A5A5E', mon: ['#3A3A3E', '#2A2A2E', '#1A1A1A'],
  kb: '#F0F0ED', kbBd: '#DCDCD6', mug: '#FFFFFF',
  seat: ['#FFFFFF', '#E8E8E4', '#D4D4CE'], back: ['#FFFFFF', '#F0F0ED', '#DCDCD6'], pot: ['#FFFFFF', '#ECECE9', '#D4D4CE'],
  scrOff: '#5A5A5E', spillOp: 0.1, bub: '#FFFFFF', bubBd: '#D6E2FA', inset: '#FFFFFF', insetOp: 0.8,
  hbBase: ['#F7F7F5', '#E4E4E0', '#D4D4CE'], hbFloor: ['#FFFFFF', '#ECECE9', '#DCDCD6'], ring: '#2965EC',
  board: '#FFFFFF', boardBd: '#DCDCD6', wall: '#FFFFFF', hdesk: ['#FFFFFF', '#E4E4E0', '#C8C8C4'],
  tray: ['#FFFFFF', '#E8E8E4', '#D4D4CE'], tray2: ['#FFFFFF', '#F4F4F1', '#E8E8E4'],
  hseat: ['#FFFFFF', '#E4E4E0', '#C8C8C4'], hback: ['#FFFFFF', '#ECECE9', '#D4D4CE'],
  reflOp: [0.22, 0.18], mbg: '#1A1A1A', ink2: '#3F3F42',
  glassB: ['#FFFFFF', 0.82, '#E8EEFC', 0.38], glassF: ['#FFFFFF', 0.46, '#F4F7FF', 0.14],
  glowOp: [0.36, 0.12], tokBg: '#FFFFFF', stem: '#A8A8A4', pole: '#B8B8B4', scr0: '#FFFFFF',
  req: '#2965EC', coral: '#DC2626', green: '#1B7A32', blue: '#2965EC', violet: '#5E6A78', amber: '#B7791F', indigo: '#1A1A1A'
};

const DARK: SceneTokens = {
  ...LIGHT,
  rim: '#FFFFFF', rimOp: 0.1,
  platSh: '#000000', platShOp: 0.55, platL: '#18191E', platR: '#111215', bandOp: 0.08,
  floor0: '#1A1B20', floor1: '#141518', grid: '#FFFFFF', gridOp: 0.05, edgeF: '#2E313A', edgeB: '#1E2026',
  markFill: '#9A9DA5', markOp: 1,
  flowSh: '#000000', flowShOp: 0.3, under: '#111215', underOp: 0.85,
  papSh: '#000000', papShOp: 0.35, papL: '#18191E', papR: '#111215', papTop: '#1E2026',
  postB: ['#2E313A', '#1E2026', '#141518'], postP: ['#3A3C42', '#2A2C32', '#1E2026'], boxFront: '#24262C',
  bill: ['#5C3034', '#3A2224', '#4A2A2E'], slot: '#0B0C0E', env: '#ECECEE',
  desk: '#2A2C32', metal: ['#6E6E74', '#5A5A60', '#3A3C42'], kbase: '#6E6E74', mon: ['#3A3C42', '#24262C', '#141518'],
  kb: '#3A3C42', kbBd: '#4A4C52', mug: '#D8D8DC',
  seat: ['#2E313A', '#24262C', '#1A1B20'], back: ['#3A3C42', '#2A2C32', '#1E2026'], pot: ['#2E313A', '#24262C', '#1A1B20'],
  scrOff: '#101114', spillOp: 0.22, bub: '#141518', bubBd: '#1C2740', inset: '#FFFFFF', insetOp: 0.08,
  hbBase: ['#1E2026', '#18191E', '#111215'], hbFloor: ['#24262C', '#1A1B20', '#141518'], ring: '#9BB6F5',
  board: '#141518', boardBd: '#2E313A', wall: '#2965EC', hdesk: ['#2A2C32', '#1E2026', '#141518'],
  tray: ['#2E313A', '#24262C', '#1A1B20'], tray2: ['#3A3C42', '#2E313A', '#24262C'],
  hseat: ['#2E313A', '#24262C', '#1A1B20'], hback: ['#3A3C42', '#2A2C32', '#1E2026'],
  reflOp: [0.06, 0.05], mbg: '#0B0C0E', ink2: '#C8C8CC',
  glassB: ['#9BB6F5', 0.18, '#2965EC', 0.08], glassF: ['#C5D4FA', 0.1, '#2965EC', 0.04],
  glowOp: [0.5, 0.18], tokBg: '#141518', stem: '#5A5A60', pole: '#6E6E74', scr0: '#F4F7FF',
  req: '#9BB6F5', coral: '#EF4444', green: '#4ECB71', blue: '#9BB6F5', violet: '#C5CDD6', amber: '#E9C46A', indigo: '#F1F1EF'
};

export function sceneTokens(dark: boolean): SceneTokens {
  return dark ? DARK : LIGHT;
}

/** `wash` is the department's light card fill (an Ask me card in its
 *  department, docs/designs/ask-me-department-colors.md): `l` mixed into the
 *  theme's `card` (half in light, 30% in dark), light enough that every card
 *  text token keeps 4.5:1. */
export interface Family { l: string; m: string; d: string; acc: string; lit: string; litM: string; wash: string }

/** `a` moved `t` of the way to `b`, per channel. */
function mix(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const to = (v: number) => Math.round(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${[0, 1, 2].map((i) => to(ch(a, i) * (1 - t) + ch(b, i) * t)).join('')}`;
}

function hls(hex: string, L: number, S: number): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  if (max !== min) {
    const d = max - min;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S;
  const p = 2 * L - q;
  const f = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const to = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${to(f(h + 1 / 3))}${to(f(h))}${to(f(h - 1 / 3))}`;
}

/** A department's pastel family in this theme. `lit` and `litM` are the lit
 *  screen colors, which stay light in both themes so a working screen glows. */
export function family(dept: DepartmentName, dark: boolean): Family {
  const c = departments[dept];
  if (!dark) return { ...c, lit: c.l, litM: c.m, wash: mix(c.l, cardSurface.light, 0.5) };
  const l = hls(c.m, 0.36, 0.34);
  return { l, m: hls(c.m, 0.28, 0.3), d: hls(c.m, 0.22, 0.28), acc: hls(c.acc, 0.7, 0.8), lit: c.l, litM: c.m, wash: mix(cardSurface.dark, l, 0.3) };
}
