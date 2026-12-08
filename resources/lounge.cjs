#!/usr/bin/env node
'use strict';
/**
 * lounge.cjs — agent-facing Lounge briefings CLI (read-only).
 *
 *   node "$LOUNGE_CLI" search "<query>" [--limit N] [--json]
 *   node "$LOUNGE_CLI" list [--json]
 *   node "$LOUNGE_CLI" get <id>
 *
 * LOUNGE_ROOT — hive root (reads lounge/index.md); --root overrides.
 * LOUNGE_CORE — path to lounge-core.cjs
 */

const path = require('node:path');

function loadCore() {
  const candidates = [
    process.env.LOUNGE_CORE,
    path.join(__dirname, 'lounge-core.cjs'),
    path.join(__dirname, '..', 'src', 'main', 'lounge-core.cjs'),
    path.join(__dirname, '..', 'main', 'lounge-core.cjs'),
    path.join(__dirname, 'main', 'lounge-core.cjs')
  ].filter(Boolean);
  for (const c of candidates) {
    try { return require(c); } catch { /* next */ }
  }
  fail('lounge core module (lounge-core.cjs) not found');
}

function fail(msg, code = 1) {
  process.stderr.write(`lounge: ${msg}\n`);
  process.exit(code);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) flags[a.slice(2)] = argv[++i];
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

  const loungeRoot = (typeof flags.root === 'string' && flags.root) || process.env.LOUNGE_ROOT;
  if (!loungeRoot) {
    fail('Lounge briefings are not configured (LOUNGE_ROOT unset). No hive or lounge index yet.', 0);
  }

  const core = loadCore();
  const json = flags.json === true || flags.json === 'true';

  switch (cmd) {
    case 'search': {
      const query = positionals.join(' ').trim();
      if (!query) fail('usage: lounge search "<query>" [--limit N] [--json]');
      const limit = Number(flags.limit) || undefined;
      const results = core.search(loungeRoot, query, { limit });
      if (json) { process.stdout.write(JSON.stringify(results, null, 2) + '\n'); return; }
      if (!results.length) { process.stdout.write(`No lounge briefings matched "${query}".\n`); return; }
      let out = `Lounge briefings for "${query}" (${results.length}):\n\n`;
      results.forEach((r, i) => {
        out += `${i + 1}. ${r.topic}  (${r.agentId}, ${r.role})  (id: ${r.id})\n`;
        out += `   ${r.snippet}\n\n`;
      });
      out += 'Use `lounge get <id>` for the full briefing.\n';
      process.stdout.write(out);
      return;
    }
    case 'list': {
      const items = core.list(loungeRoot);
      if (json) { process.stdout.write(JSON.stringify(items, null, 2) + '\n'); return; }
      if (!items.length) { process.stdout.write('The lounge index has no briefings yet.\n'); return; }
      let out = `Lounge briefings — ${items.length} note(s):\n\n`;
      for (const b of items) {
        out += `• ${b.topic}  (${b.agentId})  (id: ${b.id})  ${b.createdAt}\n`;
      }
      process.stdout.write(out);
      return;
    }
    case 'get': {
      const id = positionals[0];
      if (!id) fail('usage: lounge get <id>');
      const b = core.getBriefing(loungeRoot, id);
      if (!b) fail(`no briefing with id "${id}"`, 0);
      if (json) { process.stdout.write(JSON.stringify(b, null, 2) + '\n'); return; }
      process.stdout.write(core.renderBriefing(b));
      return;
    }
    case 'stats': {
      const s = core.stats(loungeRoot);
      process.stdout.write(json ? JSON.stringify(s, null, 2) + '\n'
        : `Lounge index: ${s.briefingCount} briefing(s).\n`);
      return;
    }
    default:
      process.stdout.write(
        'Lounge briefings CLI\n\n'
        + '  lounge search "<query>" [--limit N] [--json]   match topic, bullets, sources\n'
        + '  lounge list [--json]                            all briefings (newest first)\n'
        + '  lounge get <id> [--json]                        one briefing\n'
        + '  lounge stats [--json]                           count\n'
      );
      process.exit(cmd ? 1 : 0);
  }
}

main();