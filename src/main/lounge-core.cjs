'use strict';
/**
 * lounge-core.cjs — parse and search hive lounge/index.md (pure fs).
 * Consumed by: resources/lounge.cjs (agent CLI), test/lounge-cli.test.cjs.
 * Format matches src/shared/loungeBriefings.ts (Task 2).
 */

const fs = require('node:fs');
const path = require('node:path');

const LOUNGE_INDEX_MARKER = '<!-- lounge briefings v1 -->';
const INDEX_REL = 'lounge/index.md';
const MAX_BULLETS = 5;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_SEARCH_LIMIT = 12;

function indexPath(hiveRoot) {
  const root = String(hiveRoot || '').trim();
  if (!root) return null;
  // LOUNGE_ROOT is the hive root; index lives at lounge/index.md.
  // If someone points at the lounge dir itself, read index.md there.
  const base = path.basename(root).toLowerCase() === 'lounge'
    ? root
    : path.join(root, 'lounge');
  return path.join(base, 'index.md');
}

function failRead(p) {
  try {
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function splitBlocks(text) {
  const blocks = [];
  let inBlock = false;
  let cur = [];
  for (const line of String(text || '').split('\n')) {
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
}

function parseSourceLine(body) {
  const title = String(body || '').trim();
  if (!title) return null;
  const parts = title.split(' | ').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const out = { title: parts[0] };
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    if (/^https?:\/\//i.test(p)) out.url = p;
    else if (DATE_ONLY.test(p)) out.checkedAt = p;
  }
  return out;
}

function parseBlock(lines, requireIndexFields) {
  let id;
  let agentId;
  let role;
  let department;
  let createdAt;
  let topic;
  const bullets = [];
  const sources = [];

  for (const raw of lines) {
    const line = String(raw).trim();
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
    }
  }

  if (!agentId || !role || !department || !topic) return null;
  if (requireIndexFields && (!id || !createdAt)) return null;

  const base = { agentId, role, department, topic, bullets, sources };
  return requireIndexFields
    ? { ...base, id, createdAt }
    : base;
}

function parseLoungeIndex(text) {
  if (!String(text || '').includes(LOUNGE_INDEX_MARKER)) return [];
  const out = [];
  for (const block of splitBlocks(text)) {
    const parsed = parseBlock(block, true);
    if (!parsed || !parsed.id) continue;
    out.push(parsed);
  }
  return out;
}

function readBriefings(hiveRoot) {
  const p = indexPath(hiveRoot);
  if (!p) return [];
  const text = failRead(p);
  if (text === null) return [];
  return parseLoungeIndex(text);
}

function haystack(b) {
  return [
    b.topic,
    b.role,
    b.department,
    b.agentId,
    ...b.bullets,
    ...b.sources.flatMap((s) => [s.title, s.url ?? '', s.checkedAt ?? ''])
  ].join('\n').toLowerCase();
}

function makeSnippet(b, queryLc) {
  for (const line of b.bullets) {
    if (line.toLowerCase().includes(queryLc)) return line.length > 200 ? line.slice(0, 200) + '…' : line;
  }
  if (b.topic.toLowerCase().includes(queryLc)) return b.topic;
  return b.bullets[0] ?? b.topic;
}

function list(hiveRoot) {
  return readBriefings(hiveRoot).sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function search(hiveRoot, query, opts = {}) {
  const q = String(query || '').trim().toLowerCase();
  const items = readBriefings(hiveRoot);
  if (!q) {
    return list(hiveRoot).slice(0, opts.limit ?? DEFAULT_SEARCH_LIMIT).map((b) => ({
      id: b.id, topic: b.topic, agentId: b.agentId, role: b.role, department: b.department,
      createdAt: b.createdAt, snippet: b.bullets[0] ?? b.topic
    }));
  }
  const limit = Math.min(100, Math.max(1, Math.floor(Number(opts.limit)) || DEFAULT_SEARCH_LIMIT));
  return items
    .filter((b) => haystack(b).includes(q))
    .slice(0, limit)
    .map((b) => ({
      id: b.id, topic: b.topic, agentId: b.agentId, role: b.role, department: b.department,
      createdAt: b.createdAt, snippet: makeSnippet(b, q)
    }));
}

function getBriefing(hiveRoot, id) {
  const found = readBriefings(hiveRoot).find((b) => b.id === String(id || ''));
  return found ?? null;
}

function renderBriefing(b) {
  const lines = [
    `# ${b.topic}  (id: ${b.id})`,
    `agent: ${b.agentId}  |  role: ${b.role}  |  department: ${b.department}`,
    `createdAt: ${b.createdAt}`,
    '',
    ...b.bullets.map((x) => `- ${x}`),
    ''
  ];
  for (const s of b.sources) {
    const bits = [s.title];
    if (s.url) bits.push(s.url);
    if (s.checkedAt) bits.push(s.checkedAt);
    lines.push(`source: ${bits.join(' | ')}`);
  }
  return lines.join('\n').trim() + '\n';
}

function stats(hiveRoot) {
  const n = readBriefings(hiveRoot).length;
  return { briefingCount: n };
}

module.exports = {
  LOUNGE_INDEX_MARKER,
  indexPath,
  parseLoungeIndex,
  list,
  search,
  getBriefing,
  renderBriefing,
  stats
};