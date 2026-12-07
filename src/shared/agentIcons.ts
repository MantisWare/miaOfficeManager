/** Icon shown in front of an agent's name.
 *  `std:<name>` is an outline from the app icon set.
 *  `brand:<name>` is a filled brand mark. */

export const BRAND_ICONS = ['domo'] as const;

export type BrandIconId = (typeof BRAND_ICONS)[number];

export type AgentIconRef =
  | { kind: 'std'; name: string }
  | { kind: 'brand'; name: BrandIconId };

export function parseAgentIcon(id: string | undefined): AgentIconRef | null {
  if (!id) return null;
  const split = id.indexOf(':');
  if (split <= 0) return null;
  const kind = id.slice(0, split);
  const name = id.slice(split + 1);
  if (!name) return null;
  if (kind === 'brand') {
    if (!(BRAND_ICONS as readonly string[]).includes(name)) return null;
    return { kind: 'brand', name: name as BrandIconId };
  }
  if (kind === 'std') return { kind: 'std', name };
  return null;
}
