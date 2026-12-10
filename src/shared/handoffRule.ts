/**
 * Who may assign work.
 *
 * Mia assigns anyone. A teammate may assign (`request` or `propose`) only to
 * someone in their own subtree: follow `reportsTo` on the roster upward, and
 * the chain must reach the sender before Mia. Every other peer assignment,
 * including a request to the whole team, is delivered to Mia instead. A
 * `query` and its `inform` answer go straight through, because asking for a
 * fact does not move a job. `done` and `inform` are terminal and pass as well.
 * Nothing here touches messages from Mia, the owner, the scheduler or the app.
 *
 * A roster entry with no `reportsTo` reports to Mia, which is how offices
 * created before reporting lines stay flat.
 *
 * No electron or node imports: hive.ts calls it, tests load it directly.
 */

import { isInSubtree, type OrgMember } from './orgTree';

export const ASSIGNING_ACTS: ReadonlySet<string> = new Set(['request', 'propose']);

interface RosterEntry { name?: string; isGod?: boolean; isAssistant?: boolean; reportsTo?: string }

function rosterTree(agents: Record<string, RosterEntry | undefined>): OrgMember[] {
  const out: OrgMember[] = [];
  for (const [id, agent] of Object.entries(agents)) {
    if (!agent || agent.isGod) continue;
    out.push(agent.reportsTo !== undefined ? { id, reportsTo: agent.reportsTo } : { id });
  }
  return out;
}

/** True when `from` is handing `to` a job and neither Mia nor that person's manager may do that. */
export function isPeerAssignment(
  msg: { from: string; to: string; act: string },
  agents: Record<string, RosterEntry | undefined>,
  godId: string,
  resolvedTo: string
): boolean {
  if (!ASSIGNING_ACTS.has(msg.act)) return false;
  const sender = agents[msg.from];
  if (!sender || sender.isGod || msg.from === godId) return false;
  if (msg.to === 'broadcast') return true;
  if (resolvedTo === godId || resolvedTo === msg.from) return false;
  const target = agents[resolvedTo];
  if (!target || target.isGod) return false;
  if (isInSubtree(msg.from, resolvedTo, rosterTree(agents), godId)) return false;
  return true;
}

/** The message as Mia receives it: who asked whom, and his choice. */
export function rerouteToMia<M extends { from: string; to: string; subject: string; body: string }>(
  msg: M,
  agents: Record<string, RosterEntry | undefined>,
  godId: string
): M {
  const name = (id: string) => agents[id]?.name?.trim() || id;
  const asker = name(msg.from);
  const target = msg.to === 'broadcast' ? 'the whole team' : name(msg.to);
  return {
    ...msg,
    to: godId,
    subject: `[handoff: ${asker} asked ${target}] ${msg.subject}`.slice(0, 200),
    body: `${asker} asked ${target} to do this. Only you assign work outside a manager's own team: hand it to the right teammate, or answer ${asker} yourself.\n\n${msg.body}`
  };
}

/** The hop count the app gives a message an agent sent (HIVE.md section 4);
 *  a number the agent wrote is never used. A reply is one more than the
 *  message it answers, so a chain of replies between agents reaches the loop
 *  guard. A message that answers nothing starts a new chain at 0, and one
 *  answering a message the app no longer remembers (sent before this run)
 *  counts that message as 0. Mia's answers to the owner stay at 0: the
 *  owner is not an agent, so that chain cannot loop, and the guard must never
 *  drop an answer the owner is waiting for. */
export function replyHops(inReplyTo: unknown, parentHops: number | undefined, toOwner: boolean): number {
  if (toOwner || typeof inReplyTo !== 'string' || !inReplyTo) return 0;
  return (parentHops ?? 0) + 1;
}

/** The note Mia gets when the loop guard drops a runaway message, so a
 *  ping pong is never silent. */
export function hopDropNotice(
  msg: { from: string; to: string; subject: string; hops: number },
  agents: Record<string, RosterEntry | undefined>
): { subject: string; body: string } {
  const name = (id: string) => agents[id]?.name?.trim() || id;
  return {
    subject: `Dropped a message going in circles: ${msg.subject}`.slice(0, 200),
    body: `A message from ${name(msg.from)} to ${name(msg.to)} passed between agents ${msg.hops} times, so the app stopped it. Subject: "${msg.subject}". Decide who owns this and tell them once.`
  };
}
