/**
 * Who starts with a private desktop, and the internet that comes with it.
 *
 * The office role map is the template: the same job has the same default in
 * every business pack. The owner's switch on that person wins after that.
 * Absent means the template. Mia and anyone without one of these jobs start
 * without a desktop. Research keeps the internet on its own, with or without
 * a desktop.
 */
import { OFFICE_ROLES } from './officeRoles';

export const DESKTOP_TURNED_OFF = 'This desktop is turned off. Turn it on for this person on their Access tab.';

const ROLES = OFFICE_ROLES as Record<string, { desktop: boolean }>;

export function isOfficeRole(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(OFFICE_ROLES, id);
}

/** The job a person was hired as: the pack card, then the cast character, then their id. */
export function desktopRoleId(agent: { id: string; sourceCard?: string; character?: string }): string | undefined {
  const fromCard = agent.sourceCard?.split('/').pop();
  if (fromCard && isOfficeRole(fromCard)) return fromCard;
  if (agent.character && isOfficeRole(agent.character)) return agent.character;
  if (isOfficeRole(agent.id)) return agent.id;
  return undefined;
}

/** Explicit true or false wins. Anything else uses the job's template default. */
export function agentDesktopOn(explicit: boolean | undefined, agent: { id: string; sourceCard?: string; character?: string }): boolean {
  if (explicit === true || explicit === false) return explicit;
  const role = desktopRoleId(agent);
  if (!role) return false;
  return ROLES[role]?.desktop === true;
}
