/**
 * Business placement: on this computer, or in the cloud office host.
 * A new business chooses once; existing local offices stay local.
 */
export type BusinessPlacement = 'local' | 'cloud';

export function isBusinessPlacement(value: unknown): value is BusinessPlacement {
  return value === 'local' || value === 'cloud';
}

/** Local stub for a cloud business listed in the desktop menu. */
export interface CloudBusinessStub {
  placement: 'cloud';
  /** HTTPS origin of the office host. */
  origin: string;
  /** Business id on the server. */
  businessId: string;
  /** Display name. */
  name: string;
  /** Session token stored via safeStorage on the desktop; never in this stub. */
  hasSession?: boolean;
}

export function isCloudBusinessStub(value: unknown): value is CloudBusinessStub {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return v.placement === 'cloud'
    && typeof v.origin === 'string'
    && typeof v.businessId === 'string'
    && typeof v.name === 'string';
}

/** Free open-source engines offered when creating a new business. */
export const NEW_BUSINESS_ENGINES = ['codex', 'openrouter', 'hermes', 'gemini', 'opencode'] as const;
export type NewBusinessEngine = (typeof NEW_BUSINESS_ENGINES)[number];

export function isNewBusinessEngine(value: unknown): value is NewBusinessEngine {
  return typeof value === 'string' && (NEW_BUSINESS_ENGINES as readonly string[]).includes(value);
}
