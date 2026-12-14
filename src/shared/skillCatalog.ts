import type { AgentCapabilities } from './mailboxes';

/**
 * Which skills an agent receives at spawn.
 *
 * Essential skills go to everyone. Assignable skills go only to the agents
 * the office pack or the owner granted. `social.post` adds the four creation
 * skills. It does not add `content-deploy`, so a shop's Marketing does not
 * start queueing. An explicit grant list, including an empty one, is what
 * the owner saved and replaces that default.
 */

export const ESSENTIAL_SKILL_IDS = [
  'capabilities',
  'md-hive-sync',
  'md-audit',
  'temporal',
  'today',
  'yesterday',
  'thisWeek',
  'lastWeek',
  'last7Days',
  'last30Days',
  'thisMonth',
  'lastMonth',
  'thisQuarter',
  'lastQuarter',
  'thisYear',
  'lastYear'
] as const;

export const CREATION_SKILL_IDS = ['content-brief', 'content-stills', 'content-reel', 'content-encode'] as const;
export const DEPLOY_SKILL_ID = 'content-deploy';
export const ASSIGNABLE_SKILL_IDS = [...CREATION_SKILL_IDS, DEPLOY_SKILL_ID] as const;

/** Same shape as a pack skill id: a short lowercase token. */
export const SKILL_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;

const ESSENTIAL = new Set<string>(ESSENTIAL_SKILL_IDS);
const ASSIGNABLE = new Set<string>(ASSIGNABLE_SKILL_IDS);
const RESERVED = new Set<string>([...ESSENTIAL_SKILL_IDS, ...ASSIGNABLE_SKILL_IDS, 'md-fetch-summarize']);

export function isEssentialSkill(id: string): boolean {
  return ESSENTIAL.has(id);
}

export function isAssignableSkill(id: string): boolean {
  return ASSIGNABLE.has(id);
}

/** An owner-written skill. Packaged and essential ids are not custom. */
export function isCustomSkillId(id: string): boolean {
  return SKILL_ID_RE.test(id) && !RESERVED.has(id);
}

export interface SkillSource {
  skills?: readonly string[];
  tools?: readonly { capability: string; level: string }[];
}

export interface CustomSkill {
  id: string;
  title: string;
  body: string;
}

export interface ContentTools {
  imageCommand?: string;
  reelScript?: string;
}

export interface SkillSnapshot {
  assignable: string[];
  custom: CustomSkill[];
  grants: Record<string, string[]>;
  contentTools: ContentTools;
}

function unique(ids: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function grantable(id: string): boolean {
  return ASSIGNABLE.has(id) || isCustomSkillId(id);
}

/** Pack card skills, plus the creation skills when social.post is not off. */
export function impliedSkills(source: SkillSource | undefined): string[] {
  const listed = (source?.skills ?? []).filter((id) => ASSIGNABLE.has(id));
  const posts = (source?.tools ?? []).some((tool) => tool.capability === 'social.post' && tool.level !== 'off');
  return unique([...listed, ...(posts ? CREATION_SKILL_IDS : [])]);
}

/**
 * Skills copied for one agent.
 * `explicit` undefined uses the pack card. An array, even empty, is the
 * owner's saved choice and is not filled back in from the card.
 */
export function assignedSkills(explicit: readonly string[] | undefined, source: SkillSource | undefined): string[] {
  const raw = explicit ?? impliedSkills(source);
  return unique(raw.filter(grantable));
}

export function nextSkillGrant(current: readonly string[], skillId: string, on: boolean): string[] {
  if (!grantable(skillId)) return [...current];
  if (on) return current.includes(skillId) ? [...current] : [...current, skillId];
  return current.filter((id) => id !== skillId);
}

export function withSkillList(
  caps: Record<string, AgentCapabilities> | undefined,
  agentId: string,
  skills: string[]
): Record<string, AgentCapabilities> {
  return { ...caps, [agentId]: { ...caps?.[agentId], skills } };
}

export function withoutCustomSkill<T extends { skills?: readonly string[] }>(
  caps: Record<string, T> | undefined,
  skillId: string
): Record<string, T> | undefined {
  if (!caps) return caps;
  const next: Record<string, T> = {};
  for (const [id, cap] of Object.entries(caps)) {
    if (!cap.skills?.includes(skillId)) {
      next[id] = cap;
      continue;
    }
    next[id] = { ...cap, skills: cap.skills.filter((item) => item !== skillId) };
  }
  return next;
}

export function cleanCustomSkill(raw: { id?: unknown; title?: unknown; body?: unknown }): CustomSkill | undefined {
  if (typeof raw.title !== 'string' || typeof raw.body !== 'string') return undefined;
  const title = raw.title.trim().slice(0, 60);
  const body = raw.body.trim().slice(0, 8000);
  if (!title || !body) return undefined;
  const fromTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const id = typeof raw.id === 'string' && raw.id ? raw.id : fromTitle;
  if (!isCustomSkillId(id)) return undefined;
  return { id, title, body };
}

export function customSkillFile(skill: CustomSkill): string {
  const description = skill.title.replace(/\s+/g, ' ');
  return `---\nname: ${skill.id}\ndescription: ${description}\n---\n\n${skill.body}\n`;
}

export function cleanContentTools(raw: unknown): ContentTools {
  const o = raw !== null && typeof raw === 'object' ? raw as { imageCommand?: unknown; reelScript?: unknown } : {};
  const one = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const text = value.replace(/[\r\n]/g, ' ').trim().slice(0, 500);
    return text.length > 0 ? text : undefined;
  };
  const imageCommand = one(o.imageCommand);
  const reelScript = one(o.reelScript);
  return {
    ...(imageCommand ? { imageCommand } : {}),
    ...(reelScript ? { reelScript } : {})
  };
}

/** Top level folders to delete. Unknown folders, including a test skill, stay. */
export function skillFoldersToRemove(
  names: readonly string[],
  keep: ReadonlySet<string>,
  knownCustomIds: readonly string[]
): string[] {
  const custom = new Set(knownCustomIds);
  return names.filter((name) => (ASSIGNABLE.has(name) || custom.has(name)) && !keep.has(name));
}

/**
 * Whether one top level bundled folder is copied.
 * `skillIds` undefined copies the whole tree except Research-only skills
 * on everyone else. An array copies essential skills plus that list.
 */
export function copyBundledSkillDir(
  name: string,
  skillIds: readonly string[] | undefined,
  isResearch: boolean,
  researchOnly: readonly string[]
): boolean {
  if (!isResearch && researchOnly.includes(name)) return false;
  if (skillIds === undefined) return true;
  if (ESSENTIAL.has(name)) return true;
  if (isResearch && researchOnly.includes(name)) return true;
  return skillIds.includes(name);
}
