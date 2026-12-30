/**
 * Features that stay off for a cloud business (desktop-only surfaces).
 */
import type { BusinessPlacement } from './cloudPlacement';

export const CLOUD_DISABLED_FEATURES = [
  'localModel',
  'voice',
  'cliInstall',
  'ocr',
  'openInApp',
  'caseStudyExport'
] as const;

export type CloudDisabledFeature = (typeof CLOUD_DISABLED_FEATURES)[number];

export function cloudFeatureAllowed(
  placement: BusinessPlacement | undefined,
  feature: CloudDisabledFeature
): boolean {
  if (placement !== 'cloud') return true;
  return !(CLOUD_DISABLED_FEATURES as readonly string[]).includes(feature);
}

export function isCloudPlacement(placement: unknown): boolean {
  return placement === 'cloud';
}
