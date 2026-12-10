/**
 * Who reports to whom.
 *
 * A missing manager means Mia. Managers may assign work only inside their
 * own subtree. Mia still assigns across the office and owns anything that
 * needs the owner. Unchecking or removing a manager moves their reports up
 * one level, so nobody is left pointing at someone who is not on the team.
 */

export interface OrgMember {
  id: string;
  reportsTo?: string;
}

/** The manager id, or `godId` when this person reports to Mia. */
export function normalizeManager(reportsTo: string | undefined, godId = 'god'): string {
  const to = reportsTo?.trim();
  if (to === undefined || to === '' || to === 'mia' || to === 'god' || to === godId) return godId;
  return to;
}

/** Who `id` reports to. Unknown people report to Mia. */
export function managerOf(id: string, members: readonly OrgMember[], godId = 'god'): string {
  return normalizeManager(members.find((m) => m.id === id)?.reportsTo, godId);
}

/** People who report directly to `managerId`. */
export function directReports(managerId: string, members: readonly OrgMember[], godId = 'god'): string[] {
  return members
    .filter((m) => m.id !== godId && normalizeManager(m.reportsTo, godId) === managerId)
    .map((m) => m.id);
}

/** Everyone below `managerId`, not including them. A loop stops the walk. */
export function subtreeOf(managerId: string, members: readonly OrgMember[], godId = 'god'): string[] {
  const out: string[] = [];
  const seen = new Set<string>([managerId]);
  const walk = (id: string): void => {
    for (const child of directReports(id, members, godId)) {
      if (seen.has(child)) continue;
      seen.add(child);
      out.push(child);
      walk(child);
    }
  };
  walk(managerId);
  return out;
}

/**
 * True when `agentId`'s reporting line reaches `managerId` before Mia.
 * A person is not inside their own subtree.
 */
export function isInSubtree(managerId: string, agentId: string, members: readonly OrgMember[], godId = 'god'): boolean {
  if (agentId === managerId || agentId === godId || managerId === godId) return false;
  const byId = new Map(members.map((m) => [m.id, m]));
  const seen = new Set<string>();
  let cur = agentId;
  while (cur !== godId) {
    if (seen.has(cur)) return false;
    seen.add(cur);
    const parent = normalizeManager(byId.get(cur)?.reportsTo, godId);
    if (parent === managerId) return true;
    cur = parent;
  }
  return false;
}

/**
 * The picked team, with managers who were not picked replaced by the next
 * manager who was. A loop, or a manager who is not on the team at all,
 * resolves to Mia.
 */
export function reparentPicks(members: readonly OrgMember[], picked: ReadonlySet<string>, godId = 'god'): OrgMember[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const climb = (start: string | undefined, fromId: string): string => {
    let cur = normalizeManager(start, godId);
    const seen = new Set<string>([fromId]);
    while (cur !== godId) {
      if (seen.has(cur)) return godId;
      seen.add(cur);
      if (picked.has(cur)) return cur;
      cur = normalizeManager(byId.get(cur)?.reportsTo, godId);
    }
    return godId;
  };
  const out: OrgMember[] = [];
  for (const m of members) {
    if (!picked.has(m.id)) continue;
    const manager = climb(m.reportsTo, m.id);
    out.push(manager === godId ? { id: m.id } : { id: m.id, reportsTo: manager });
  }
  return out;
}

/** Direct reports of someone who left move up to that person's manager. */
export function reparentAfterRemoval(members: readonly OrgMember[], removedId: string, godId = 'god'): OrgMember[] {
  const fallback = normalizeManager(members.find((m) => m.id === removedId)?.reportsTo, godId);
  const out: OrgMember[] = [];
  for (const m of members) {
    if (m.id === removedId) continue;
    if (normalizeManager(m.reportsTo, godId) !== removedId) {
      out.push(m.reportsTo !== undefined ? { id: m.id, reportsTo: m.reportsTo } : { id: m.id });
      continue;
    }
    out.push(fallback === godId ? { id: m.id } : { id: m.id, reportsTo: fallback });
  }
  return out;
}

/** Errors for a team that cannot be a tree. An empty list means it is valid. */
export function validateOrgTree(members: readonly OrgMember[], godId = 'god'): string[] {
  const errors: string[] = [];
  const ids = new Set(members.map((m) => m.id));
  for (const m of members) {
    if (m.id === godId && m.reportsTo !== undefined && m.reportsTo.trim() !== '') {
      errors.push(`${m.id} must not report to anyone`);
    }
    const manager = normalizeManager(m.reportsTo, godId);
    if (manager === m.id) errors.push(`${m.id} cannot report to themselves`);
    if (manager !== godId && !ids.has(manager)) {
      errors.push(`${m.id} reports to "${manager}", who is not on this team`);
    }
    const seen = new Set<string>([m.id]);
    let cur = manager;
    while (cur !== godId) {
      if (seen.has(cur)) {
        errors.push(`reporting line for ${m.id} loops`);
        break;
      }
      seen.add(cur);
      cur = normalizeManager(members.find((x) => x.id === cur)?.reportsTo, godId);
    }
  }
  return errors;
}
