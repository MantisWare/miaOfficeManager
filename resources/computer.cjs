#!/usr/bin/env node
'use strict';
/**
 * computer.cjs — ask the office app to use this agent's private desktop.
 * Writes a request file under the agent's hive folder and waits for the reply.
 * It does not talk to Docker and does not open a port.
 *
 *   node "$COMPUTER_CLI" status|ensure|shot|handoff
 *   node "$COMPUTER_CLI" exec -- <command>
 *   node "$COMPUTER_CLI" open <url>
 *   node "$COMPUTER_CLI" replay <skillId>
 *
 * HIVE_ROOT, AGENT_ID from the office spawn.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function fail(msg, code = 1) {
  process.stderr.write(`computer: ${msg}\n`);
  process.exit(code);
}

function agentOk(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
}

async function request(hiveRoot, agentId, body) {
  const id = crypto.randomBytes(8).toString('hex');
  const base = path.join(hiveRoot, 'agents', agentId, 'computer', 'rpc');
  const inFile = path.join(base, 'in', `${id}.json`);
  const outFile = path.join(base, 'out', `${id}.json`);
  writeJson(inFile, { id, ...body });
  const timeout = Number(process.env.COMPUTER_RPC_TIMEOUT_MS) > 0 ? Number(process.env.COMPUTER_RPC_TIMEOUT_MS) : 90000;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (fs.existsSync(outFile)) {
      const raw = JSON.parse(fs.readFileSync(outFile, 'utf8'));
      try { fs.unlinkSync(outFile); } catch { /* already gone */ }
      return raw;
    }
    await sleep(200);
  }
  fail('The office did not answer the desktop request in time.');
}

function usage() {
  fail('usage: computer status|ensure|shot|handoff | exec -- <command> | open <url> | replay <skillId>');
}

async function main() {
  const hiveRoot = process.env.HIVE_ROOT;
  const agentId = process.env.AGENT_ID;
  if (!hiveRoot) fail('HIVE_ROOT is not set.');
  if (!agentOk(agentId)) fail('AGENT_ID is not set.');
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  let body = null;
  switch (cmd) {
    case 'status':
    case 'ensure':
    case 'shot':
    case 'handoff':
      body = { op: cmd };
      break;
    case 'exec': {
      const rest = argv.slice(1);
      const command = (rest[0] === '--' ? rest.slice(1) : rest).join(' ').trim();
      if (!command) usage();
      body = { op: 'exec', command };
      break;
    }
    case 'open': {
      const url = argv[1];
      if (!url) usage();
      body = { op: 'open', url };
      break;
    }
    case 'replay': {
      const skillId = argv[1];
      if (!skillId) usage();
      body = { op: 'replay', skillId };
      break;
    }
    default:
      usage();
  }
  const res = await request(hiveRoot, agentId, body);
  if (res.stdout) process.stdout.write(String(res.stdout).endsWith('\n') ? String(res.stdout) : `${res.stdout}\n`);
  if (res.stderr) process.stderr.write(String(res.stderr).endsWith('\n') ? String(res.stderr) : `${res.stderr}\n`);
  if (!res.stdout && res.detail) process.stdout.write(`${res.detail}\n`);
  process.exit(res.ok === true ? 0 : (typeof res.code === 'number' && res.code > 0 ? res.code : 1));
}

main().catch((err) => fail(err instanceof Error ? err.message : 'desktop request failed'));
