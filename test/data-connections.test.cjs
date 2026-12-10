'use strict';

// Data Connections: records, grants, statement rules, the broker route, and
// the five live drivers behind injected clients. No real warehouse is dialed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const shared = loadTs('src/shared/dataConnections.ts');
const { handleDataRequest } = loadTs('src/main/dataRuntime.ts');
const { runDriver } = loadTs('src/main/dataDrivers.ts');
const { IntegrationBroker } = loadTs('src/main/integrationBroker.ts');
const { mcpTarget } = loadTs('src/shared/claudeConnectors.ts');
const { RESEARCH_ID } = loadTs('src/shared/research.ts');

const ROOT = path.resolve(__dirname, '..');

const pg = {
  id: 'warehouse',
  label: 'Warehouse',
  provider: 'postgresql',
  enabled: true,
  params: { host: 'db.internal', database: 'app', user: 'reader' },
  authType: 'password',
  secretRef: 'dc:warehouse',
  createdAt: 1,
  updatedAt: 2
};

function office(records, grants, drivers) {
  const list = records.map((r) => ({ ...r, hasSecret: true, live: shared.providerIsLive(r.provider) }));
  return {
    getRecord: (id) => records.find((r) => r.id === id),
    getSecret: () => 's3cret',
    level: (agentId, id) => shared.dataConnectionLevel({ agentCapabilities: grants }, agentId, id),
    list: () => list,
    drivers
  };
}

test('the gallery has 20 providers and five live drivers, each with an icon', () => {
  assert.equal(shared.DATA_CONNECTION_TEMPLATES.length, 20);
  assert.equal(shared.LIVE_DATA_PROVIDERS.length, 5);
  assert.equal(shared.providerIsLive('snowflake'), true);
  assert.equal(shared.providerIsLive('progress-openedge'), false);
  assert.equal(shared.providerIsLive('generic-sql'), false);
  const icons = fs.readFileSync(path.join(ROOT, 'src/renderer/src/components/dataConnectionIcons.tsx'), 'utf8');
  for (const t of shared.DATA_CONNECTION_TEMPLATES) {
    assert.match(icons, new RegExp(`['"]?${t.provider}['"]?:`), t.provider);
  }
});

test('a record keeps metadata only, and a bad field is refused', () => {
  const ok = shared.validateDataConnectionRecord({ ...pg, createdAt: 9, updatedAt: 9 });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.secretRef, 'dc:warehouse');
  assert.equal('secret' in ok.value, false);
  const extra = shared.validateDataConnectionRecord({ ...pg, params: { ...pg.params, password: 'nope' } });
  assert.equal(extra.ok, false);
  const gallery = shared.validateDataConnectionRecord({
    id: 'edge', label: 'Edge', provider: 'progress-openedge', enabled: true, authType: 'password',
    params: { host: 'erp', database: 'live', user: 'sys' }
  });
  assert.equal(gallery.ok, true);
});

test('SQL is one read or one change, and DDL is refused', () => {
  assert.equal(shared.classifyStatement('SELECT 1'), 'read');
  assert.equal(shared.classifyStatement('  update t set a = 1'), 'change');
  assert.equal(shared.classifyStatement('DROP TABLE t'), 'forbidden');
  assert.equal(shared.classifyStatement('SELECT 1; DELETE FROM t'), 'forbidden');
  assert.equal(shared.classifyStatement('WITH c AS (SELECT 1) INSERT INTO t SELECT * FROM c'), 'change');
  assert.equal(shared.classifyStatement('SELECT * INTO new_table FROM t'), 'forbidden');
  assert.equal(shared.classifyStatement('SELECT a, b INTO OUTFILE \'/tmp/x.csv\' FROM t'), 'forbidden');
  assert.equal(shared.classifyStatement('SELECT 1 INTO DUMPFILE \'/tmp/x.bin\''), 'forbidden');
  assert.equal(shared.classifyStatement('WITH c AS (SELECT 1 AS n) SELECT * INTO dest FROM c'), 'forbidden');
  assert.equal(shared.classifyStatement('EXPLAIN ANALYZE DELETE FROM users WHERE id = 1'), 'forbidden');
  assert.equal(shared.classifyStatement('EXPLAIN (ANALYZE) UPDATE t SET a = 1'), 'forbidden');
  assert.equal(shared.classifyStatement('EXPLAIN SELECT 1'), 'read');
  assert.equal(shared.classifyStatement("SELECT 1 WHERE x = '\\'; DROP TABLE users; --'"), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT 'a''b'"), 'read');
  assert.equal(shared.classifyStatement('SELECT dblink_exec(\'drop\')'), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT * INTO/*! */OUTFILE '/tmp/x.csv' FROM t"), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT * INTO/*!50000*/ OUTFILE '/tmp/x.csv' FROM t"), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT * INTO/*! */new_table FROM t"), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT pg_read_file/*!*/('/etc/passwd')"), 'forbidden');
  assert.equal(shared.classifyStatement('SELECT `load_file`(\'/etc/passwd\')'), 'forbidden');
  assert.equal(shared.classifyStatement('SELECT "pg_read_file"(\'/etc/passwd\')'), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT dblink('host=x', 'INSERT INTO t VALUES (1)')"), 'forbidden');
  assert.equal(shared.classifyStatement("SELECT 'INTO OUTFILE' AS x"), 'read');
  assert.equal(shared.classifyStatement("SELECT 'pg_read_file(' AS x"), 'read');
  assert.equal(shared.classifyStatement("WITH c AS (SELECT 1) SELECT 'insert' AS x FROM c"), 'read');
});

test('a grant needs the connection live, enabled, and its secret', () => {
  assert.equal(shared.dataConnectionGrantable({ ...pg, hasSecret: true }), true);
  assert.equal(shared.dataConnectionGrantable({ ...pg, enabled: false, hasSecret: true }), false);
  assert.equal(shared.dataConnectionGrantable({ ...pg, hasSecret: false, secretRef: undefined }), false);
  assert.equal(shared.dataConnectionGrantable({ ...pg, hasSecret: false, secretRef: 'dc:warehouse' }), false);
  assert.equal(shared.dataConnectionGrantable({
    ...pg, provider: 'bigquery', authType: 'token', params: { project: 'p' }, hasSecret: true
  }), false);
  assert.equal(shared.dataConnectionGrantable({
    id: 'mongo', label: 'Mongo', provider: 'mongodb', enabled: true, authType: 'password',
    params: { host: 'localhost', database: 'app' }, hasSecret: false
  }), true);
  assert.equal(shared.classifyStatement("SELECT 1 /*! INTO OUTFILE '/tmp/x.csv' */"), 'forbidden');
});

test('grants are per member, and Research holds none', () => {
  let caps = shared.withDataConnectionLevel(undefined, 'pam', 'warehouse', 'read');
  assert.equal(shared.dataConnectionLevel({ agentCapabilities: caps }, 'pam', 'warehouse'), 'read');
  assert.equal(shared.hasDataConnectionTools({ agentCapabilities: caps }, 'pam'), true);
  caps = shared.withDataConnectionLevel(caps, RESEARCH_ID, 'warehouse', 'change');
  assert.equal(shared.dataConnectionLevel({ agentCapabilities: caps }, RESEARCH_ID, 'warehouse'), undefined);
  caps = shared.withoutDataConnection(caps, 'warehouse');
  assert.equal(shared.hasDataConnectionTools({ agentCapabilities: caps }, 'pam'), false);
});

test('a read grant can query and cannot change, and a gallery provider is refused', async () => {
  const seen = [];
  const drivers = {
    openSql: async () => ({
      query: async (sql) => { seen.push(sql); return { columns: ['n'], rows: [[1]] }; },
      end: async () => {}
    })
  };
  const deps = office([pg], { pam: { dataConnections: { warehouse: 'read' } } }, drivers);
  const denied = await handleDataRequest('pam', 'query', { connection: 'other', statement: 'SELECT 1' }, deps);
  assert.equal(denied.status, 403);
  assert.equal(seen.length, 0);
  const read = await handleDataRequest('pam', 'query', { connection: 'warehouse', statement: 'SELECT 1' }, deps);
  assert.equal(read.status, 200);
  assert.deepEqual(seen, ['SELECT 1']);
  const change = await handleDataRequest('pam', 'mutate', { connection: 'warehouse', statement: 'DELETE FROM t' }, deps);
  assert.equal(change.status, 403);
  assert.equal(seen.length, 1);
  const soon = await handleDataRequest('pam', 'query', { connection: 'edge', statement: 'SELECT 1' }, office([{
    ...pg, id: 'edge', provider: 'bigquery', authType: 'token', params: { project: 'p' }
  }], { pam: { dataConnections: { edge: 'read' } } }, drivers));
  assert.equal(soon.status, 403);
  assert.match(soon.body.error, /not connected yet/);
});

test('the postgres driver probes, caps rows, and refuses DDL before it is sent', async () => {
  const seen = [];
  const openSql = async () => ({
    query: async (sql) => {
      seen.push(sql);
      return { columns: ['n'], rows: Array.from({ length: 250 }, (_, i) => [i]) };
    },
    end: async () => {}
  });
  const conn = { id: 'pg', label: 'PG', provider: 'postgresql', params: pg.params, authType: 'password' };
  const probe = await runDriver('probe', conn, 's3cret', {}, { openSql });
  assert.equal(probe.ok, true);
  const rows = await runDriver('query', conn, 's3cret', { statement: 'SELECT n FROM t' }, { openSql });
  assert.equal(rows.ok, true);
  assert.equal(rows.truncated, true);
  assert.equal(rows.rows.length, shared.DATA_ROW_CAP);
  const drop = await runDriver('mutate', conn, 's3cret', { statement: 'DROP TABLE t' }, { openSql });
  assert.equal(drop.ok, false);
  assert.deepEqual(seen, ['SELECT 1', 'SELECT n FROM t']);
  const leaked = await runDriver('probe', conn, 's3cret', {}, {
    openSql: async () => { throw new Error('login failed for s3cret'); }
  });
  assert.equal(leaked.ok, false);
  assert.equal(leaked.error.includes('s3cret'), false);
});

test('Snowflake and Domo use the injected fetch, and Domo refuses a change', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), body: init && init.body });
    if (String(url).includes('/oauth/token')) return { ok: true, json: async () => ({ access_token: 'tok' }) };
    if (String(url).includes('/api/v2/statements')) return { ok: true, json: async () => ({ data: [[1]], resultSetMetaData: { rowType: [{ name: 'n' }] } }) };
    return { ok: true, json: async () => [] };
  };
  const snow = await runDriver('probe', {
    id: 'sf', label: 'SF', provider: 'snowflake', authType: 'token', params: { account: 'xy12345.us.east.1' }
  }, 'pat', {}, { fetchImpl });
  assert.equal(snow.ok, true);
  assert.match(calls[0].url, /^https:\/\/xy12345\.us\.east\.1\.snowflakecomputing\.com\/api\/v2\/statements$/);
  const domoWrite = await runDriver('mutate', {
    id: 'domo', label: 'Domo', provider: 'domo', authType: 'oauth-client', params: { clientId: 'cid' }
  }, 'sec', { statement: 'DELETE FROM t' }, { fetchImpl });
  assert.equal(domoWrite.ok, false);
  assert.match(domoWrite.error, /Domo changes/);
});

test('a local MongoDB with no user needs no password', async () => {
  assert.equal(shared.dataRecordNeedsSecret({ provider: 'mongodb', authType: 'password', params: { host: 'localhost', database: 'app' } }), false);
  assert.equal(shared.dataRecordNeedsSecret({ provider: 'mongodb', authType: 'password', params: { host: 'localhost', database: 'app', user: 'reader' } }), true);
  const seen = [];
  const openMongo = async () => ({
    listCollections: async () => { seen.push('list'); return ['orders']; },
    find: async () => [],
    write: async () => 'ok',
    end: async () => {}
  });
  const conn = { id: 'mongo', label: 'Mongo', provider: 'mongodb', authType: 'password', params: { host: 'localhost', database: 'app' } };
  const probe = await runDriver('probe', conn, undefined, {}, { openMongo });
  assert.equal(probe.ok, true);
  assert.deepEqual(seen, ['list']);
});

test('the broker refuses a data call the member was not given', async (t) => {
  const deps = office([pg], {}, {});
  const broker = new IntegrationBroker({
    getRecord: () => undefined,
    getSecret: () => undefined,
    data: (agentId, op, body) => handleDataRequest(agentId, op, body, deps)
  });
  await broker.start(0);
  t.after(() => broker.stop());
  const token = broker.grant('pty-1', [], 'pam');
  const res = await fetch(`${broker.url()}/data/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ connection: 'warehouse', statement: 'SELECT 1' })
  });
  assert.equal(res.status, 403);
});

test('md-data is an app server and spawn attaches it only with a live grant', () => {
  assert.deepEqual(mcpTarget({}, 'mcp__md-data__query', {}), { kind: 'app' });
  assert.deepEqual(mcpTarget({}, 'mcp__md-data-evil__query', {}), { kind: 'other', server: 'md-data-evil' });
  const index = fs.readFileSync(path.join(ROOT, 'src/main/index.ts'), 'utf8');
  assert.match(index, /const wantsData = hasDataConnectionTools\(cfg, agentId\)/);
  assert.match(index, /\[DATA_MCP_SERVER\]: \{ command: hive\.nodeCommand\(\), args: \[mdDataScriptPath\(\)\], env \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8'), /from: resources\/md-data-mcp\.cjs/);
  assert.match(index, /withoutDataConnection\(/);
  assert.match(index, /dataConnectionGrantable/);
  assert.match(index, /if \(!providerIsLive\(rec\.provider\)\) return \{ ok: false, error: 'This provider is not connected yet\.' \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/main/dataConnections.ts'), 'utf8'), /listRecords\(\)\.map\(\(\{ secretRef, \.\.\.rest \}\)/);
  const caps = fs.readFileSync(path.join(ROOT, 'src/renderer/src/components/CapabilitiesTab.tsx'), 'utf8');
  assert.match(caps, /dataToolsOk/);
  assert.match(caps, /if \(!cannot && v !== \(level \?\? 'off'\)\)/);
  assert.equal(caps.includes('dataConnectionsClaudeOnly'), false);
});

test('a Mongo filter may not run $where', async () => {
  const seen = [];
  const openMongo = async () => ({
    listCollections: async () => [],
    find: async (_c, filter) => { seen.push(filter); return []; },
    write: async () => 'ok',
    end: async () => {}
  });
  const conn = { id: 'mongo', label: 'Mongo', provider: 'mongodb', authType: 'password', params: { host: 'localhost', database: 'app' } };
  const bad = await runDriver('query', conn, undefined, {
    collection: 'orders',
    filter: { $where: 'this.total > 10' }
  }, { openMongo });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /\$where|JavaScript|not allowed/i);
  assert.equal(seen.length, 0);
  const nested = await runDriver('query', conn, undefined, {
    collection: 'orders',
    filter: { a: { $eq: 1 }, meta: { $where: '1' } }
  }, { openMongo });
  assert.equal(nested.ok, false);
  const fn = await runDriver('query', conn, undefined, {
    collection: 'orders',
    filter: { $expr: { $function: { body: '1', args: [], lang: 'js' } } }
  }, { openMongo });
  assert.equal(fn.ok, false);
  const ok = await runDriver('query', conn, undefined, {
    collection: 'orders',
    filter: { status: 'open' }
  }, { openMongo });
  assert.equal(ok.ok, true);
  assert.deepEqual(seen, [{ status: 'open' }]);
});

test('postgres queries use the extended protocol so stacked SQL cannot run', () => {
  const drivers = fs.readFileSync(path.join(ROOT, 'src/main/dataDrivers.ts'), 'utf8');
  assert.match(drivers, /client\.query\(\{\s*text:\s*sql,\s*values:\s*\[\]/);
});
