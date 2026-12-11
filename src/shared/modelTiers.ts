/** Claude model ladder. Workers must not inherit Mia's model. */

export const MODEL_GOD = 'claude-opus-5-5';
export const MODEL_WORKER = 'claude-sonnet-4-6';
export const MODEL_HELPER = 'claude-haiku-4-5-20251001';

const HELPER_ROLE = /\b(triage|rout|verif|lint|format|summar|classif|label)/;

/** A worker command that only copied Mia's model should use the role ladder instead. */
export function uncoupleWorkerModel(
  requested: string | undefined,
  isGod: boolean,
  godModel: string | undefined,
  roleModel: string | undefined,
  officeModel?: string
): string | undefined {
  if (isGod || !requested || !godModel || requested !== godModel) return requested;
  if (officeModel && requested === officeModel) return requested;
  if (!roleModel || roleModel === requested) return requested;
  return roleModel;
}

/** Haiku for narrow roles, Sonnet otherwise. Mia is not decided here. */
export function workerModelForRole(role?: string, capabilities?: string[]): string {
  const hay = `${role ?? ''} ${(capabilities ?? []).join(' ')}`.toLowerCase();
  if (HELPER_ROLE.test(hay)) return MODEL_HELPER;
  return MODEL_WORKER;
}
