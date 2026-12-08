'use strict';
/**
 * skills-core.cjs — read hive/skills playbooks (pure fs).
 * Consumed by resources/skills.cjs.
 */

const fs = require('node:fs');
const path = require('node:path');

function isSkillId(id) {
  return /^sk-[a-z0-9-]{1,80}$/.test(id);
}

function skillsDir(hiveRoot) {
  return path.join(hiveRoot, 'skills');
}

function readBook(hiveRoot, id) {
  if (!isSkillId(id)) return null;
  const file = path.join(skillsDir(hiveRoot), `${id}.json`);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;
    return raw;
  } catch {
    return null;
  }
}

function list(hiveRoot) {
  const dir = skillsDir(hiveRoot);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.json') || name === 'index.json') continue;
    const book = readBook(hiveRoot, name.slice(0, -5));
    if (book) out.push(book);
  }
  out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return out;
}

function search(hiveRoot, query, limit) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const cap = Number(limit) > 0 ? Number(limit) : 12;
  return list(hiveRoot).filter((book) => {
    const steps = Array.isArray(book.steps) ? book.steps : [];
    const hay = [book.title, book.whenToUse, book.agentId, ...steps].join('\n').toLowerCase();
    return hay.includes(q);
  }).slice(0, cap);
}

function format(book) {
  const steps = Array.isArray(book.steps) ? book.steps : [];
  const lines = [
    `${book.title}  (id: ${book.id})`,
    `Agent: ${book.agentId}`,
    `When to use: ${book.whenToUse}`,
    'Steps:'
  ];
  steps.forEach((step, i) => { lines.push(`  ${i + 1}. ${step}`); });
  lines.push(`Actions recorded: ${Array.isArray(book.actions) ? book.actions.length : 0}`);
  lines.push(`Replay on your desktop: computer replay ${book.id}`);
  return lines.join('\n');
}

module.exports = { list, search, get: readBook, format, isSkillId };
