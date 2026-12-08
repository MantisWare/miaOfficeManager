#!/usr/bin/env node
'use strict';
/**
 * skills.cjs — agent-facing office skills CLI.
 *
 *   node "$SKILLS_CLI" list [--json]
 *   node "$SKILLS_CLI" search "<words>" [--limit N] [--json]
 *   node "$SKILLS_CLI" get <id>
 *
 * HIVE_ROOT — hive root. --root overrides.
 * SKILLS_CORE — path to skills-core.cjs
 */

const path = require('node:path');

function loadCore() {
  const candidates = [
    process.env.SKILLS_CORE,
    path.join(__dirname, 'skills-core.cjs'),
    path.join(__dirname, '..', 'src', 'main', 'skills-core.cjs'),
    path.join(__dirname, '..', 'main', 'skills-core.cjs'),
    path.join(__dirname, 'main', 'skills-core.cjs')
  ].filter(Boolean);
  for (const c of candidates) {
    try { return require(c); } catch { /* next */ }
  }
  fail('skills core module (skills-core.cjs) not found');
}

function fail(msg, code = 1) {
  process.stderr.write(`skills: ${msg}\n`);
  process.exit(code);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) flags[a.slice(2)] = argv[i += 1];
      else flags[a.slice(2)] = true;
    } else {
      positionals.push(a);
    }
  }
  return { positionals, flags };
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { positionals, flags } = parseArgs(rest);
  const fromFlag = typeof flags.root === 'string' ? flags.root : '';
  const hiveRoot = fromFlag.length > 0 ? fromFlag : process.env.HIVE_ROOT;
  if (!hiveRoot) fail('Office skills are not configured (HIVE_ROOT unset).', 0);
  const core = loadCore();
  const json = flags.json === true || flags.json === 'true';
  switch (cmd) {
    case 'list': {
      const rows = core.list(hiveRoot);
      if (json) { process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`); return; }
      if (rows.length === 0) { process.stdout.write('No taught desktop skills yet.\n'); return; }
      process.stdout.write(rows.map((r) => `${r.id}  ${r.title}  (${r.agentId})`).join('\n') + '\n');
      return;
    }
    case 'search': {
      const query = positionals.join(' ').trim();
      if (!query) fail('usage: skills search "<words>" [--limit N] [--json]');
      const rows = core.search(hiveRoot, query, flags.limit);
      if (json) { process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`); return; }
      if (rows.length === 0) { process.stdout.write(`No skills matched "${query}".\n`); return; }
      process.stdout.write(rows.map((r) => core.format(r)).join('\n\n') + '\n');
      return;
    }
    case 'get': {
      const id = positionals[0];
      if (!id) fail('usage: skills get <id>');
      const book = core.get(hiveRoot, id);
      if (!book) fail(`No skill ${id}.`);
      if (json) { process.stdout.write(`${JSON.stringify(book, null, 2)}\n`); return; }
      process.stdout.write(`${core.format(book)}\n`);
      return;
    }
    default:
      fail('usage: skills list | search "<words>" | get <id>');
  }
}

main();
