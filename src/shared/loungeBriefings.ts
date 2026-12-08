/**
 * Hive-level lounge briefings index (pure: no fs).
 * Agents append blocks to lounge/inbox.md; tidy merges into index.md.
 */

export interface LoungeBriefing {
  id: string;
  agentId: string;
  role: string;
  department: string;
  createdAt: string;
  topic: string;
  bullets: string[];
  sources: { title: string; url?: string; checkedAt?: string }[];
}

type LoungeInboxNote = Pick<LoungeBriefing, 'agentId' | 'role' | 'department' | 'topic' | 'bullets' | 'sources'>;

export const LOUNGE_INDEX_MARKER = '<!-- lounge briefings v1 -->';

const MAX_BULLETS = 5;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const splitBlocks = (text: string): string[][] => {
  const blocks: string[][] = [];
  let inBlock = false;
  let cur: string[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '---') {
      if (inBlock) {
        blocks.push(cur);
        cur = [];
        inBlock = false;
      } else {
        inBlock = true;
      }
      continue;
    }
    if (inBlock) cur.push(line);
  }
  return blocks;
};

const parseSourceLine = (body: string): { title: string; url?: string; checkedAt?: string } | null => {
  const title = body.trim();
  if (!title) return null;
  const parts = title.split(' | ').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const out: { title: string; url?: string; checkedAt?: string } = { title: parts[0] };
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    if (/^https?:\/\//i.test(p)) out.url = p;
    else if (DATE_ONLY.test(p)) out.checkedAt = p;
  }
  return out;
};

const parseBlock = (lines: string[], requireIndexFields: boolean): LoungeBriefing | LoungeInboxNote | null => {
  let id: string | undefined;
  let agentId: string | undefined;
  let role: string | undefined;
  let department: string | undefined;
  let createdAt: string | undefined;
  let topic: string | undefined;
  const bullets: string[] = [];
  const sources: LoungeBriefing['sources'] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const meta = /^([\w]+):\s*(.*)$/.exec(line);
    if (meta) {
      const key = meta[1].toLowerCase();
      const val = meta[2].trim();
      if (key === 'id') id = val;
      else if (key === 'agent') agentId = val;
      else if (key === 'role') role = val;
      else if (key === 'department') department = val;
      else if (key === 'createdat') createdAt = val;
      else if (key === 'topic') topic = val;
      else if (key === 'source') {
        const src = parseSourceLine(val);
        if (src) sources.push(src);
      }
      continue;
    }
    if (line.startsWith('- ')) {
      if (bullets.length < MAX_BULLETS) bullets.push(line.slice(2).trim());
      continue;
    }
  }

  if (!agentId || !role || !department || !topic) return null;
  if (requireIndexFields && (!id || !createdAt)) return null;

  const base = { agentId, role, department, topic, bullets, sources };
  return requireIndexFields
    ? { ...base, id: id!, createdAt: createdAt! }
    : base;
};

const briefingBlockLines = (item: LoungeBriefing | LoungeInboxNote, includeIndexFields: boolean): string[] => {
  const lines = [
    '---',
    ...(includeIndexFields && 'id' in item && item.id ? [`id: ${item.id}`] : []),
    `agent: ${item.agentId}`,
    `role: ${item.role}`,
    `department: ${item.department}`,
    ...(includeIndexFields && 'createdAt' in item && item.createdAt ? [`createdAt: ${item.createdAt}`] : []),
    `topic: ${item.topic}`,
    ...item.bullets.map((b) => `- ${b}`),
    ...item.sources.map((s) => {
      const bits = [s.title];
      if (s.url) bits.push(s.url);
      if (s.checkedAt) bits.push(s.checkedAt);
      return `source: ${bits.join(' | ')}`;
    }),
    '---'
  ];
  return lines;
};

/** Briefing blocks stored in hive/lounge/index.md. */
export function parseLoungeIndex(text: string): LoungeBriefing[] {
  if (!text.includes(LOUNGE_INDEX_MARKER)) return [];
  const out: LoungeBriefing[] = [];
  for (const block of splitBlocks(text)) {
    const parsed = parseBlock(block, true);
    if (!parsed || !('id' in parsed)) continue;
    out.push(parsed);
  }
  return out;
}

export function renderLoungeIndex(items: LoungeBriefing[]): string {
  return [
    '# Lounge briefings',
    '',
    LOUNGE_INDEX_MARKER,
    'The app keeps this file. Lounge jobs append to lounge/inbox.md; tidy merges them here.',
    '',
    ...items.flatMap((item) => briefingBlockLines(item, true)),
    ''
  ].join('\n');
}

/** Candidate notes in lounge/inbox.md (one block per briefing). */
export function parseLoungeInbox(text: string): LoungeInboxNote[] {
  const out: LoungeInboxNote[] = [];
  for (const block of splitBlocks(text)) {
    const parsed = parseBlock(block, false);
    if (!parsed || 'id' in parsed) continue;
    out.push(parsed);
  }
  return out;
}

export function searchLoungeBriefings(items: LoungeBriefing[], query: string): LoungeBriefing[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  const hay = (b: LoungeBriefing) => [
    b.topic,
    b.role,
    b.department,
    b.agentId,
    ...b.bullets,
    ...b.sources.flatMap((s) => [s.title, s.url ?? '', s.checkedAt ?? ''])
  ].join('\n').toLowerCase();
  return items.filter((b) => hay(b).includes(q));
}

export function pruneLoungeBriefings(items: LoungeBriefing[], olderThanMs: number, now: number): LoungeBriefing[] {
  const cutoff = now - olderThanMs;
  return items.filter((b) => {
    const t = Date.parse(b.createdAt);
    return Number.isFinite(t) && t >= cutoff;
  });
}

export function nextLoungeId(items: LoungeBriefing[]): string {
  let max = 0;
  for (const b of items) {
    const m = /^l(\d+)$/.exec(b.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `l${max + 1}`;
}