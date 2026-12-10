/**
 * Local-first attempts. Disabled until the app enables the router, so unit
 * tests that call the cloud runners do not hit a model on the machine.
 */
import { settleLocalInbox, type InboxVerdict } from '../shared/localDesk';
import { gradeBatch, type GradeMessage, type LocalReply } from '../shared/hybridGrade';
import { noteConsole } from './consoleFeed';
import { localComplete, localPrepare, readImageBase64 } from './localRuntime';

export interface RouteSample {
  ts: number;
  route: 'local' | 'cloud' | 'local-cloud';
  reason: string;
  model: string | null;
  agentId: string | null;
}

const recent: RouteSample[] = [];
const busyAgents = new Set<string>();
let enabled = false;
let record: (sample: RouteSample) => void = () => {};

export function enableLocalRouter(): void {
  enabled = true;
}

export function setRouteRecorder(fn: (sample: RouteSample) => void): void {
  record = fn;
}

function note(sample: RouteSample): void {
  recent.push(sample);
  if (recent.length > 40) recent.shift();
  try { record(sample); } catch { /* telemetry is best-effort */ }
}

export function routeSummary(): { local: number; cloud: number; fallback: number; recent: RouteSample[] } {
  let local = 0;
  let cloud = 0;
  let fallback = 0;
  for (const row of recent) {
    if (row.route === 'local') local += 1;
    else if (row.route === 'local-cloud') fallback += 1;
    else cloud += 1;
  }
  return { local, cloud, fallback, recent: recent.slice(-8) };
}

function inboxCloudLine(reason: string): string {
  if (reason === 'local-not-ready') return 'The local model was not ready, so this inbox stayed on the cloud.';
  if (reason === 'mia') return 'Mail for Mia stayed on the cloud.';
  if (reason === 'too-many') return 'Too many messages for the local model, so this inbox stayed on the cloud.';
  return `Inbox stayed on the cloud (${reason}).`;
}

function triedLocal(reason: string, verdict: InboxVerdict): boolean {
  return verdict === 'handled' || reason === 'local-failed' || reason === 'bad-json';
}

/** A helper completion, or null so the caller uses its cloud engine.
 *  `accept` runs before a local win is recorded: a reject is `local-cloud`. */
export async function tryLocalHidden(
  prompt: string,
  opts: { images?: string[]; agentId?: string; accept?: (text: string) => boolean } = {}
): Promise<{ ok: true; text: string } | null> {
  if (!enabled) return null;
  const agentId = opts.agentId ?? null;
  try {
    const images: string[] = [];
    for (const file of opts.images ?? []) {
      const encoded = readImageBase64(file);
      if (!encoded) {
        note({ ts: Date.now(), route: 'cloud', reason: 'image-unreadable', model: null, agentId });
        return null;
      }
      images.push(encoded);
    }
    const status = await localPrepare();
    if (!status.ready || !status.model) {
      note({ ts: Date.now(), route: 'cloud', reason: status.reason, model: status.model, agentId });
      return null;
    }
    if (images.length > 0 && !status.vision) {
      note({ ts: Date.now(), route: 'cloud', reason: 'needs-vision', model: status.model, agentId });
      return null;
    }
    const text = await localComplete(prompt, images.length > 0 ? images : undefined);
    if (!text) {
      note({ ts: Date.now(), route: 'local-cloud', reason: 'local-failed', model: status.model, agentId });
      return null;
    }
    if (opts.accept && !opts.accept(text)) {
      note({ ts: Date.now(), route: 'local-cloud', reason: 'local-rejected', model: status.model, agentId });
      return null;
    }
    note({ ts: Date.now(), route: 'local', reason: images.length > 0 ? 'vision' : 'helper', model: status.model, agentId });
    return { ok: true, text };
  } catch {
    note({ ts: Date.now(), route: 'local-cloud', reason: 'local-failed', model: null, agentId });
    return null;
  }
}

export async function tryLocalInbox(input: {
  agentId: string;
  isGod: boolean;
  messages: GradeMessage[];
}): Promise<{ verdict: InboxVerdict; reason: string; replies: LocalReply[] }> {
  if (!enabled) return { verdict: 'cloud', reason: 'router-off', replies: [] };
  if (busyAgents.has(input.agentId)) return { verdict: 'busy', reason: 'busy', replies: [] };
  busyAgents.add(input.agentId);
  try {
    const preview = gradeBatch({ isGod: input.isGod, ready: true, vision: true, messages: input.messages });
    if (!preview.ok) {
      note({ ts: Date.now(), route: 'cloud', reason: preview.reason, model: null, agentId: input.agentId });
      noteConsole('local', 'status', inboxCloudLine(preview.reason));
      return { verdict: 'cloud', reason: preview.reason, replies: [] };
    }
    const status = await localPrepare();
    const settled = await settleLocalInbox({
      isGod: input.isGod,
      ready: status.ready,
      vision: status.vision,
      busy: false,
      messages: input.messages,
      complete: (prompt) => localComplete(prompt)
    });
    const route = settled.verdict === 'handled' ? 'local' : triedLocal(settled.reason, settled.verdict) ? 'local-cloud' : 'cloud';
    note({ ts: Date.now(), route, reason: settled.reason, model: status.model, agentId: input.agentId });
    if (settled.verdict !== 'handled') noteConsole('local', 'status', inboxCloudLine(settled.reason));
    return settled;
  } catch {
    note({ ts: Date.now(), route: 'local-cloud', reason: 'local-failed', model: null, agentId: input.agentId });
    return { verdict: 'cloud', reason: 'local-failed', replies: [] };
  } finally {
    busyAgents.delete(input.agentId);
  }
}
