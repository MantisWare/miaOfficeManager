// Each character's signature prop and each department's icon (owner,
// 2026-10-03: the letter next to a name added nothing; the floor wanted more
// character). A prop stands for the person wherever they appear: their avatar,
// and a small copy on their desk. Drawn on a 24 unit grid in fixed colors so a
// prop reads the same in both themes. Icons are role-shaped (inbox, chart,
// checklist) rather than emoji gags, so every Team card reads as a proper icon.
import type { CSSProperties, ReactNode } from 'react';
import type { DepartmentName } from '@/design/tokens';
import { useAppTheme } from '@/design/theme';
import { departmentOf, type Seatable } from '@/scene/studio/layout';
import { family } from '@/scene/studio/theme';
import type { OfficeCharacterName } from './cast';

/** Mia's mug, Helen's inbox, Leo's pipeline, Nadia's calculator, Marcus's tree,
 *  Priya's phone, Sofia's megaphone, Jonah's checklist, Grace's crates, Evan's
 *  router, Amira's lock, Mateo's package, Avery's magnifier, plus role icons for
 *  every core-pack face (Legal, Ops, Partnerships, Success, Insights, Product,
 *  Compliance). */
export const PROP_ART: Record<OfficeCharacterName, ReactNode> = {
  mia: <><path d="M5 7h11v9a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" fill="#fff" stroke="#1A1A1A" strokeWidth="1.4"/><path d="M16 9.5h1.6a2.6 2.6 0 0 1 0 5.2H16" fill="none" stroke="#9A9DA5" strokeWidth="1.4"/><path d="M7.5 11h6M7.5 13.3h4.5" stroke="#E25A83" strokeWidth="1.3" strokeLinecap="round"/><path d="M8.5 3.5c0 1 1 1 1 2M12 3.5c0 1 1 1 1 2" stroke="#9A9DA5" strokeWidth="1.2" fill="none" strokeLinecap="round"/></>,
  jim: <><path d="M4 17l5-5 3.5 3.5L20 7" fill="none" stroke="#5468C4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M14 7h6v6" fill="none" stroke="#5468C4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></>,
  pam: <><rect x="5" y="3" width="14" height="18" rx="2" fill="#F6D9B8" stroke="#C99A6B" strokeWidth="1.2"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#C99A6B" strokeWidth="1.3" strokeLinecap="round"/><path d="M15.2 15.2l1.3 1.3 2.8-3" fill="none" stroke="#1FA872" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></>,
  erin: <><rect x="4" y="5" width="16" height="15" rx="2" fill="#F7C3D2" stroke="#E25A83" strokeWidth="1.2"/><path d="M8 3.5v3M16 3.5v3M4 9.5h16" stroke="#E25A83" strokeWidth="1.3" strokeLinecap="round"/><circle cx="9" cy="13.5" r="1.2" fill="#E25A83"/><circle cx="12" cy="13.5" r="1.2" fill="#E25A83"/><circle cx="15" cy="13.5" r="1.2" fill="#E25A83"/><circle cx="9" cy="17" r="1.2" fill="#E25A83"/></>,
  dwight: <><path d="M4 16l5.5-5.5 3.2 3.2L20 6" fill="none" stroke="#B0306A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="9.5" cy="10.5" r="1.6" fill="#3FA463"/><circle cx="12.7" cy="13.7" r="1.6" fill="#3FA463"/><circle cx="20" cy="6" r="1.8" fill="#B0306A"/><path d="M4 19h16" stroke="#B0306A" strokeWidth="1.4" strokeLinecap="round"/></>,
  kevin: <><circle cx="12" cy="12" r="8.5" fill="#E5533D" stroke="#B83C2A" strokeWidth="1.2"/><path d="M12 12l6.2-3.6A7.2 7.2 0 0 0 12 4.8z" fill="#F9C8AE"/><path d="M12 12V4.8A7.2 7.2 0 0 0 5.3 16.2z" fill="#fff" opacity=".85"/><circle cx="12" cy="12" r="1.6" fill="#B83C2A"/></>,
  angela: <><rect x="5" y="3.5" width="14" height="17" rx="2" fill="#ECECEE" stroke="#878A8E" strokeWidth="1.2"/><path d="M8 8h8M8 11.5h8M8 15h5.5" stroke="#878A8E" strokeWidth="1.2" strokeLinecap="round"/><path d="M15 15.5l1.4 1.4 2.6-2.8" fill="none" stroke="#E25A83" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></>,
  oscar: <><rect x="6" y="3" width="12" height="18" rx="2" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.2"/><rect x="8" y="5.5" width="8" height="3.5" rx=".8" fill="#fff" stroke="#1FA872" strokeWidth=".9"/><g fill="#1FA872"><circle cx="9" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="15" cy="12" r=".9"/><circle cx="9" cy="15" r=".9"/><circle cx="12" cy="15" r=".9"/><circle cx="15" cy="15" r=".9"/><circle cx="9" cy="18" r=".9"/><circle cx="12" cy="18" r=".9"/><circle cx="15" cy="18" r=".9"/></g></>,
  stanley: <><rect x="4" y="7" width="16" height="12" rx="2" fill="#F8DF95" stroke="#B5772F" strokeWidth="1.2"/><path d="M4 11h16" stroke="#B5772F" strokeWidth="1.2"/><path d="M9 7V5.5a3 3 0 0 1 6 0V7" fill="none" stroke="#B5772F" strokeWidth="1.4"/><circle cx="12" cy="15" r="1.4" fill="#B5772F"/></>,
  phyllis: <><path d="M7 14.5V9.2a5 5 0 0 1 10 0v5.3" fill="none" stroke="#E25A83" strokeWidth="1.5"/><circle cx="8.2" cy="15.8" r="2.4" fill="#F7C3D2" stroke="#E25A83" strokeWidth="1.2"/><circle cx="15.8" cy="15.8" r="2.4" fill="#F7C3D2" stroke="#E25A83" strokeWidth="1.2"/><path d="M12 9.2v3.2" stroke="#E25A83" strokeWidth="1.3" strokeLinecap="round"/><circle cx="12" cy="13.2" r="1.2" fill="#E25A83"/></>,
  andy: <><rect x="3.5" y="5" width="17" height="12" rx="2" fill="#FFF3CC" stroke="#B5772F" strokeWidth="1.2"/><path d="M7 14V9l4 2.5L15 9v5" fill="none" stroke="#B5772F" strokeWidth="1.4" strokeLinejoin="round"/><path d="M8 20h8M12 17v3" stroke="#B5772F" strokeWidth="1.4" strokeLinecap="round"/></>,
  pete: <><circle cx="10" cy="10" r="6.5" fill="#DDEEFF" stroke="#3D8BE6" strokeWidth="1.2"/><ellipse cx="10" cy="10" rx="2.8" ry="6.5" fill="none" stroke="#3D8BE6" strokeWidth=".9"/><path d="M3.5 10h13" stroke="#3D8BE6" strokeWidth=".9"/><circle cx="15.5" cy="15.5" r="3.6" fill="#fff" stroke="#1A1A1A" strokeWidth="1.4"/><path d="M18.2 18.2l3 3" stroke="#1A1A1A" strokeWidth="2.2" strokeLinecap="round"/></>,
  kelly: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.6" fill="#DDEEFF" stroke="#3D8BE6" strokeWidth="1.2"/><path d="M12 15.5s-3.3-2-3.3-4.2a1.8 1.8 0 0 1 3.3-1 1.8 1.8 0 0 1 3.3 1c0 2.2-3.3 4.2-3.3 4.2z" fill="#E25A83"/></>,
  ryan: <><path d="M3 10v4h3l6 3.5V6.5L6 10z" fill="#F9C8AE" stroke="#E57B45" strokeWidth="1.2" strokeLinejoin="round"/><path d="M15 9.2a2.8 2.8 0 0 1 0 5.6" fill="none" stroke="#E57B45" strokeWidth="1.4" strokeLinecap="round"/><path d="M17.6 7a5.2 5.2 0 0 1 0 10" fill="none" stroke="#E57B45" strokeWidth="1.4" strokeLinecap="round"/></>,
  toby: <><path d="M12 21V10" stroke="#8A5A2B" strokeWidth="2"/><path d="M12 10C9 6 5 6 3 8c3-.5 6 .5 9 2zM12 10c3-4 7-4 9-2-3-.5-6 .5-9 2zM12 10c-1-4-4-6.5-7-6.5 2.5 1 5 3.5 7 6.5zM12 10c1-4 4-6.5 7-6.5-2.5 1-5 3.5-7 6.5z" fill="#3FA463"/><ellipse cx="12" cy="21" rx="6" ry="1.3" fill="#F8DF95"/></>,
  creed: <><rect x="5" y="3" width="14" height="18" rx="2" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.2"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#1FA872" strokeWidth="1.3" strokeLinecap="round"/><path d="M15.2 14.8l1.4 1.4 2.8-3" fill="none" stroke="#1FA872" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></>,
  meredith: <><rect x="4" y="9" width="7" height="9" rx="1.2" fill="#A9E3E5" stroke="#169BA3" strokeWidth="1.2"/><rect x="13" y="6" width="7" height="12" rx="1.2" fill="#A9E3E5" stroke="#169BA3" strokeWidth="1.2"/><path d="M4 12h7M13 9h7M13 13h7" stroke="#169BA3" strokeWidth="1.1"/><path d="M7.5 6.5V9M16.5 3.5V6" stroke="#169BA3" strokeWidth="1.3" strokeLinecap="round"/></>,
  nick: <><rect x="3" y="12" width="18" height="7" rx="2" fill="#E0E6F7" stroke="#5468C4" strokeWidth="1.2"/><path d="M7 12V5M17 12V5" stroke="#5468C4" strokeWidth="1.4" strokeLinecap="round"/><circle cx="7" cy="15.5" r="1" fill="#1FA872"/><circle cx="10.5" cy="15.5" r="1" fill="#1FA872"/><circle cx="14" cy="15.5" r="1" fill="#D29B0B"/></>,
  sadiq: <><rect x="5" y="10.5" width="14" height="10" rx="2" fill="#E0E6F7" stroke="#5468C4" strokeWidth="1.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="#5468C4" strokeWidth="1.6"/><circle cx="12" cy="15" r="1.5" fill="#5468C4"/><path d="M12 15v2.6" stroke="#5468C4" strokeWidth="1.4"/></>,
  darryl: <><path d="M3.5 10.5h13l4 3.5v5a1.5 1.5 0 0 1-1.5 1.5h-15.5a1.5 1.5 0 0 1-1.5-1.5v-7a1.5 1.5 0 0 1 1.5-1.5z" fill="#A9E3E5" stroke="#169BA3" strokeWidth="1.2"/><path d="M3.5 14h17" stroke="#169BA3" strokeWidth="1.2"/><path d="M8 7.5h6l2 3H6z" fill="#169BA3"/><circle cx="8" cy="19" r="1.3" fill="#169BA3"/><circle cx="16.5" cy="19" r="1.3" fill="#169BA3"/></>,
};

/** Core-pack faces that are not hireable cast seats (Legal, Ops, and the rest).
 *  Same art style as PROP_ART so Team cards never fall back to a letter. */
export const PACK_PROP_ART: Readonly<Record<string, ReactNode>> = {
  iris: <><path d="M12 3.5c-2.2 3.2-6 4.4-6 8.2a6 6 0 0 0 12 0c0-3.8-3.8-5-6-8.2z" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.2"/><path d="M9.5 12.2h5M12 9.8v5.2" stroke="#1FA872" strokeWidth="1.5" strokeLinecap="round"/><path d="M8 20.5h8" stroke="#1FA872" strokeWidth="1.4" strokeLinecap="round"/></>,
  noah: <><circle cx="12" cy="12" r="3.2" fill="#A9E3E5" stroke="#169BA3" strokeWidth="1.2"/><path d="M12 4.2v2.4M12 17.4v2.4M4.2 12h2.4M17.4 12h2.4M6.4 6.4l1.7 1.7M15.9 15.9l1.7 1.7M17.6 6.4l-1.7 1.7M8.1 15.9l-1.7 1.7" stroke="#169BA3" strokeWidth="1.5" strokeLinecap="round"/><circle cx="12" cy="12" r="1.2" fill="#169BA3"/></>,
  ruth: <><circle cx="8" cy="9" r="2.6" fill="#F8DF95" stroke="#B5772F" strokeWidth="1.2"/><circle cx="16" cy="9" r="2.6" fill="#F8DF95" stroke="#B5772F" strokeWidth="1.2"/><circle cx="12" cy="16" r="2.6" fill="#F8DF95" stroke="#B5772F" strokeWidth="1.2"/><path d="M10.2 10.2l1.2 3.2M13.8 10.2l-1.2 3.2M10.4 9h3.2" stroke="#B5772F" strokeWidth="1.3" strokeLinecap="round"/></>,
  andre: <><circle cx="9" cy="8" r="3" fill="#DDEEFF" stroke="#3D8BE6" strokeWidth="1.2"/><path d="M3.5 19c0-3.2 2.5-5 5.5-5s5.5 1.8 5.5 5" fill="none" stroke="#3D8BE6" strokeWidth="1.4" strokeLinecap="round"/><circle cx="17" cy="9" r="2.4" fill="#DDEEFF" stroke="#3D8BE6" strokeWidth="1.2"/><path d="M14.8 14.4c2.6.4 4.7 1.8 4.7 4.6" fill="none" stroke="#3D8BE6" strokeWidth="1.4" strokeLinecap="round"/></>,
  kenji: <><rect x="4" y="13" width="3.5" height="7" rx="1" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.1"/><rect x="10.25" y="8" width="3.5" height="12" rx="1" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.1"/><rect x="16.5" y="4" width="3.5" height="16" rx="1" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.1"/><path d="M5 11l5-4 4 2 5-5" fill="none" stroke="#1FA872" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></>,
  lila: <><rect x="4" y="5" width="16" height="14" rx="2" fill="#F6D9B8" stroke="#C99A6B" strokeWidth="1.2"/><path d="M4 10h16M10 5v14" stroke="#C99A6B" strokeWidth="1.2"/><circle cx="7" cy="7.5" r="1" fill="#C99A6B"/><path d="M13 13h4M13 16h3" stroke="#C99A6B" strokeWidth="1.2" strokeLinecap="round"/></>,
  nora: <><path d="M12 3.5l7 3v5.2c0 4.4-3 7.4-7 8.8-4-1.4-7-4.4-7-8.8V6.5z" fill="#D8F5E8" stroke="#1FA872" strokeWidth="1.2"/><path d="M9 12.2l2.2 2.2 4.2-4.4" fill="none" stroke="#1FA872" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></>,
};

/** Line icons by job function, stroked in the current color. */
export const DEPT_ART: Record<DepartmentName, ReactNode> = {
  'front-desk': <><path d="M4 13h4l1.5 2.5h5L16 13h4"/><path d="M5 13l2-7h10l2 7v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/></>,
  'support': <><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M19 19c0 1.6-2.2 2.5-5 2.5"/></>,
  'sales': <><path d="M3 17l6-6 4 4 7-7"/><path d="M14 8h6v6"/></>,
  'finance': <><ellipse cx="12" cy="6" rx="7" ry="2.8"/><path d="M5 6v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6"/><path d="M5 12v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-6"/></>,
  'marketing': <><path d="M3 10v4h3l7 4V6L6 10z"/><path d="M16 9a3 3 0 0 1 0 6"/><path d="M18.6 6.4a6.5 6.5 0 0 1 0 11.2"/></>,
  'people': <><circle cx="9" cy="8" r="3"/><path d="M3 19c0-3.3 2.7-5 6-5s6 1.7 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.2c2.9.3 5.4 1.9 5.4 4.8"/></>,
  'it': <><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M9.5 8.3L7.3 10l2.2 1.7M14.5 8.3l2.2 1.7-2.2 1.7"/></>,
  'operations': <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></>,
  'team': <><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></>,
};

/** Mia's mug sits on ink in both themes (the theme's --cth-ink flips in
 *  dark), with paper for an initial. One place, so the avatar and the chart agree. */
export const INK_FIXED = '#1A1A1A';
export const PAPER_FIXED = '#FAFAF8';

export function hasProp(character: string | undefined): boolean {
  return !!character && (
    Object.prototype.hasOwnProperty.call(PROP_ART, character)
    || Object.prototype.hasOwnProperty.call(PACK_PROP_ART, character)
  );
}

/** Cast or pack prop art for a character id, or null when none is drawn. */
export function propArtFor(character: string | undefined): ReactNode | null {
  if (!character) return null;
  if (Object.prototype.hasOwnProperty.call(PROP_ART, character)) {
    return PROP_ART[character as OfficeCharacterName];
  }
  return PACK_PROP_ART[character] ?? null;
}

/** A character's prop as an SVG, for a desk or a chip. */
export function PropGlyph({ character, size }: { character: string; size: number }) {
  const art = propArtFor(character);
  if (!art) return null;
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>{art}</svg>;
}

/** A department's icon. */
export function DeptIcon({ dept, size = 11, strokeWidth = 2.2, color = 'currentColor' }: {
  dept: DepartmentName; size?: number; strokeWidth?: number; color?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
      {DEPT_ART[dept]}
    </svg>
  );
}

/**
 * A person's avatar: their prop on their department's pastel, Mia's mug
 * on ink. Someone with no known character keeps the initial of their name.
 * `ring` draws an outer ring (the speaker in a chip, a selection).
 */
export function PersonAvatar({ who, size, ring, separator, style, className, engineOk }: {
  who: Seatable & { name?: string; isGod?: boolean };
  size: number;
  ring?: string;
  /** A 1.5px card-colored gap around it, where avatars overlap in a chip. */
  separator?: boolean;
  style?: CSSProperties;
  className?: string;
  /** Configured engine in working order: green; not: red; omit while unknown. */
  engineOk?: boolean | null;
}) {
  const dark = useAppTheme() === 'dark';
  const god = !!who.isGod;
  const fam = god ? null : family(departmentOf(who), dark);
  const prop = hasProp(who.character) ? who.character! : god ? 'mia' : null;
  // A prop sits on the light pastel in both themes, so its colors read the
  // same; Mia's white mug sits on ink, which stays dark in both.
  const edge = fam ? `inset 0 0 0 1px ${prop ? fam.litM : fam.m}` : dark ? 'inset 0 0 0 1px var(--cth-line-2)' : 'none';
  const dot = Math.max(6, Math.round(size * 0.22));
  const showDot = engineOk === true || engineOk === false;
  return (
    <span aria-hidden="true" className={className} style={{ position: 'relative', width: size, height: size, flexShrink: 0, display: 'inline-flex', ...style }}>
      <span style={{
        width: size, height: size, borderRadius: '50%', display: 'inline-grid', placeItems: 'center',
        background: fam ? (prop ? fam.lit : fam.l) : INK_FIXED, color: fam ? fam.acc : PAPER_FIXED,
        boxShadow: ring ? `0 0 0 1.5px var(--cth-card), 0 0 0 3px ${ring}${fam ? `, ${edge}` : ''}` : separator ? `0 0 0 1.5px var(--cth-card)${edge === 'none' ? '' : `, ${edge}`}` : edge,
        fontFamily: 'var(--cth-font-ui)', fontSize: Math.round(size * 0.42), fontWeight: 700, lineHeight: 1, overflow: 'hidden'
      }}>
        {prop ? <PropGlyph character={prop} size={Math.round(size * 0.72)} /> : (who.name ?? who.id).slice(0, 1).toUpperCase()}
      </span>
      {showDot ? (
        <span style={{
          position: 'absolute', right: -1, bottom: -1, width: dot, height: dot, borderRadius: '50%',
          background: engineOk ? 'var(--cth-green)' : 'var(--cth-coral)',
          boxShadow: '0 0 0 1.5px var(--cth-card)',
          zIndex: 1
        }} />
      ) : null}
    </span>
  );
}
