/**
 * Live data drivers. Secrets are passed in by the broker and never logged.
 * Tests inject openSql, openMongo, and fetchImpl so nothing dials a real host.
 *
 * Design: docs/superpowers/specs/2026-12-09-data-connections-design.md.
 */

import {
  DATA_ANSWER_CAP,
  DATA_ROW_CAP,
  type DataAuthType,
  type DataConnectionProvider,
  type LiveDataProvider,
  classifyStatement,
  mongoFilterAllowed,
  providerIsLive
} from '../shared/dataConnections';

export interface DriverConnection {
  id: string;
  label: string;
  provider: DataConnectionProvider;
  params: Record<string, string>;
  authType: DataAuthType;
}

export interface Queryable {
  query(sql: string): Promise<{ columns: string[]; rows: unknown[][] }>;
  end(): Promise<void>;
}

export interface MongoSession {
  listCollections(): Promise<string[]>;
  find(collection: string, filter: Record<string, unknown>, limit: number): Promise<unknown[]>;
  write(collection: string, op: MongoWrite, body: Record<string, unknown>): Promise<string>;
  end(): Promise<void>;
}

export type MongoWrite = 'insertOne' | 'updateOne' | 'deleteOne';

export interface DriverDeps {
  fetchImpl?: typeof fetch;
  openSql?: (provider: 'postgresql' | 'mysql', params: Record<string, string>, secret: string) => Promise<Queryable>;
  openMongo?: (params: Record<string, string>, secret: string) => Promise<MongoSession>;
}

export type DriverResult =
  | { ok: true; summary: string; columns?: string[]; rows?: unknown[][]; truncated?: boolean }
  | { ok: false; error: string };

type Op = 'probe' | 'schema' | 'query' | 'mutate';

const NOT_LIVE = 'This provider is not connected yet. It can be saved, and it works once its driver is ready.';
const DOMO_WRITE = 'Domo changes are not available in this version. Use a read.';

export async function runDriver(
  op: Op,
  conn: DriverConnection,
  secret: string | undefined,
  body: Record<string, unknown>,
  deps: DriverDeps = {}
): Promise<DriverResult> {
  if (!providerIsLive(conn.provider)) return { ok: false, error: NOT_LIVE };
  if (dataSecretMissing(conn, secret)) return { ok: false, error: 'No secret is saved for this connection.' };
  try {
    switch (conn.provider) {
      case 'snowflake':
        return await snowflake(op, conn, secret ?? '', body, deps.fetchImpl ?? fetch);
      case 'domo':
        return await domo(op, conn, secret ?? '', body, deps.fetchImpl ?? fetch);
      case 'postgresql':
      case 'mysql':
        return await sqlDriver(op, conn.provider, conn, secret ?? '', body, deps);
      case 'mongodb':
        return await mongoDriver(op, conn, secret ?? '', body, deps);
      default: {
        const neverProvider: never = conn.provider;
        return { ok: false, error: `No driver for ${String(neverProvider)}` };
      }
    }
  } catch (e) {
    return { ok: false, error: redact(e instanceof Error ? e.message : String(e), secret) };
  }
}

function dataSecretMissing(conn: DriverConnection, secret: string | undefined): boolean {
  if (conn.provider === 'mongodb' && !conn.params.user) return false;
  return !secret;
}

function redact(message: string, secret: string | undefined): string {
  const clean = secret ? message.split(secret).join('••••') : message;
  return clean.slice(0, 300);
}

function capTable(columns: string[], rows: unknown[][]): { columns: string[]; rows: unknown[][]; truncated: boolean } {
  let truncated = rows.length > DATA_ROW_CAP;
  const kept = rows.slice(0, DATA_ROW_CAP);
  let text = JSON.stringify({ columns, rows: kept });
  if (text.length > DATA_ANSWER_CAP) {
    truncated = true;
    const fewer: unknown[][] = [];
    for (const row of kept) {
      fewer.push(row);
      if (JSON.stringify({ columns, rows: fewer }).length > DATA_ANSWER_CAP) {
        fewer.pop();
        break;
      }
    }
    return { columns, rows: fewer, truncated };
  }
  return { columns, rows: kept, truncated };
}

function tableResult(summary: string, columns: string[], rows: unknown[][]): DriverResult {
  const capped = capTable(columns, rows);
  const label = capped.truncated ? `${summary} (cut at the limit)` : summary;
  return { ok: true, summary: label, columns: capped.columns, rows: capped.rows, ...(capped.truncated ? { truncated: true } : {}) };
}

async function snowflake(op: Op, conn: DriverConnection, secret: string, body: Record<string, unknown>, fetchImpl: typeof fetch): Promise<DriverResult> {
  const host = snowflakeHost(conn.params.account ?? '');
  if (!host) return { ok: false, error: 'The Snowflake account is not a host name.' };
  const statement = op === 'probe' ? 'SELECT 1' : op === 'schema' ? 'SHOW TABLES' : readStatement(body, op);
  if (op === 'mutate') {
    const kind = typeof body.statement === 'string' ? classifyStatement(body.statement) : 'empty';
    if (kind !== 'change') return { ok: false, error: kind === 'forbidden' || kind === 'empty' ? 'That statement is not a single change.' : 'A read belongs in query, not a change.' };
    return finishSnowflake(host, secret, conn, body.statement as string, fetchImpl);
  }
  if (typeof statement !== 'string') return statement;
  return finishSnowflake(host, secret, conn, statement, fetchImpl);
}

function readStatement(body: Record<string, unknown>, op: Op): string | DriverResult {
  if (op === 'probe' || op === 'schema') return 'SELECT 1';
  if (typeof body.statement !== 'string') return { ok: false, error: 'Send statement as SQL text.' };
  const kind = classifyStatement(body.statement);
  if (kind !== 'read') return { ok: false, error: kind === 'change' ? 'That statement changes data. It needs Can change, through the change tool.' : 'That statement is not a single read.' };
  return body.statement;
}

async function finishSnowflake(host: string, secret: string, conn: DriverConnection, statement: string, fetchImpl: typeof fetch): Promise<DriverResult> {
  const payload: Record<string, string | number> = { statement, timeout: 30 };
  for (const key of ['warehouse', 'database', 'schema', 'role'] as const) {
    const value = conn.params[key];
    if (value) payload[key] = value;
  }
  const res = await fetchImpl(`https://${host}/api/v2/statements`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${secret}`,
      'x-snowflake-authorization-token-type': 'PROGRAMMATIC_ACCESS_TOKEN',
      accept: 'application/json',
      'content-type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({})) as { message?: string; data?: unknown[][]; resultSetMetaData?: { rowType?: { name?: string }[] }; code?: string };
  if (!res.ok) return { ok: false, error: redact(json.message ?? `Snowflake answered ${res.status}`, secret) };
  const columns = (json.resultSetMetaData?.rowType ?? []).map((c) => c.name ?? '');
  const rows = Array.isArray(json.data) ? json.data : [];
  return tableResult(columns.length ? `${rows.length} rows` : 'Connected', columns, rows);
}

function snowflakeHost(account: string): string | null {
  const a = account.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,120}$/.test(a)) return null;
  if (a.endsWith('.snowflakecomputing.com')) return a;
  if (a.includes('.')) return `${a}.snowflakecomputing.com`;
  return `${a}.snowflakecomputing.com`;
}

async function domo(op: Op, conn: DriverConnection, secret: string, body: Record<string, unknown>, fetchImpl: typeof fetch): Promise<DriverResult> {
  if (op === 'mutate') return { ok: false, error: DOMO_WRITE };
  const host = conn.params.apiHost ?? 'api.domo.com';
  if (!/^[a-z0-9][a-z0-9.-]{1,120}$/.test(host)) return { ok: false, error: 'The Domo API host is not a host name.' };
  const clientId = conn.params.clientId ?? '';
  const tokenRes = await fetchImpl(`https://${host}/oauth/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json'
    },
    body: 'grant_type=client_credentials&scope=data'
  });
  const tokenJson = await tokenRes.json().catch(() => ({})) as { access_token?: string; error_description?: string };
  if (!tokenRes.ok || !tokenJson.access_token) return { ok: false, error: redact(tokenJson.error_description ?? 'Domo refused the client id or secret.', secret) };
  const auth = { authorization: `Bearer ${tokenJson.access_token}`, accept: 'application/json' };
  if (op === 'probe') return { ok: true, summary: 'Connected' };
  if (op === 'schema') {
    const res = await fetchImpl(`https://${host}/v1/datasets?limit=${DATA_ROW_CAP}`, { headers: auth });
    const json = await res.json().catch(() => []) as unknown;
    if (!res.ok) return { ok: false, error: `Domo answered ${res.status}` };
    const list = Array.isArray(json) ? json : [];
    const rows = list.slice(0, DATA_ROW_CAP).map((item) => {
      const row = item && typeof item === 'object' ? item as { id?: unknown; name?: unknown } : {};
      return [String(row.id ?? ''), String(row.name ?? '')];
    });
    return tableResult(`${rows.length} datasets`, ['id', 'name'], rows);
  }
  const datasetId = typeof body.datasetId === 'string' ? body.datasetId.trim() : '';
  if (!/^[A-Za-z0-9-]{8,80}$/.test(datasetId)) return { ok: false, error: 'Send datasetId from list_schema.' };
  if (typeof body.statement !== 'string') return { ok: false, error: 'Send statement as SQL text.' };
  if (classifyStatement(body.statement) !== 'read') return { ok: false, error: 'Domo accepts a single read.' };
  const res = await fetchImpl(`https://${host}/v1/datasets/query/execute/${datasetId}`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ sql: body.statement })
  });
  const json = await res.json().catch(() => ({})) as { columns?: string[]; rows?: unknown[][]; message?: string };
  if (!res.ok) return { ok: false, error: redact(json.message ?? `Domo answered ${res.status}`, secret) };
  return tableResult('Dataset query', json.columns ?? [], Array.isArray(json.rows) ? json.rows : []);
}

async function sqlDriver(
  op: Op,
  provider: 'postgresql' | 'mysql',
  conn: DriverConnection,
  secret: string,
  body: Record<string, unknown>,
  deps: DriverDeps
): Promise<DriverResult> {
  const open = deps.openSql ?? defaultOpenSql;
  const db = await open(provider, conn.params, secret);
  try {
    if (op === 'probe') {
      await db.query('SELECT 1');
      return { ok: true, summary: 'Connected' };
    }
    if (op === 'schema') {
      const sql = provider === 'postgresql'
        ? "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2"
        : "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys') ORDER BY 1, 2";
      const out = await db.query(sql);
      return tableResult(`${out.rows.length} tables`, out.columns, out.rows);
    }
    if (typeof body.statement !== 'string') return { ok: false, error: 'Send statement as SQL text.' };
    const kind = classifyStatement(body.statement);
    if (op === 'query' && kind !== 'read') return { ok: false, error: kind === 'change' ? 'That statement changes data. It needs Can change.' : 'That statement is not a single read.' };
    if (op === 'mutate' && kind !== 'change') return { ok: false, error: 'That statement is not a single insert, update, or delete.' };
    const out = await db.query(body.statement);
    return tableResult(op === 'mutate' ? 'Change sent' : `${out.rows.length} rows`, out.columns, out.rows);
  } finally {
    await db.end();
  }
}

async function mongoDriver(op: Op, conn: DriverConnection, secret: string, body: Record<string, unknown>, deps: DriverDeps): Promise<DriverResult> {
  const open = deps.openMongo ?? defaultOpenMongo;
  const db = await open(conn.params, secret);
  try {
    if (op === 'probe') {
      await db.listCollections();
      return { ok: true, summary: 'Connected' };
    }
    if (op === 'schema') {
      const names = (await db.listCollections()).slice(0, DATA_ROW_CAP);
      return tableResult(`${names.length} collections`, ['collection'], names.map((n) => [n]));
    }
    const collection = typeof body.collection === 'string' ? body.collection.trim() : '';
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(collection)) return { ok: false, error: 'Send collection as a name.' };
    if (op === 'query') {
      const filter = plainObject(body.filter) ?? {};
      if (!mongoFilterAllowed(filter)) return { ok: false, error: 'Mongo filters may not use $where or other server-side JavaScript.' };
      const rows = await db.find(collection, filter, DATA_ROW_CAP);
      return tableResult(`${rows.length} documents`, ['document'], rows.map((row) => [row]));
    }
    const write = body.op;
    if (write !== 'insertOne' && write !== 'updateOne' && write !== 'deleteOne') return { ok: false, error: 'op must be insertOne, updateOne, or deleteOne.' };
    const writeFilter = plainObject(body.filter);
    if (writeFilter && !mongoFilterAllowed(writeFilter)) return { ok: false, error: 'Mongo filters may not use $where or other server-side JavaScript.' };
    const summary = await db.write(collection, write, body);
    return { ok: true, summary };
  } finally {
    await db.end();
  }
}

function plainObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function defaultOpenSql(provider: 'postgresql' | 'mysql', params: Record<string, string>, secret: string): Promise<Queryable> {
  const port = Number(params.port ?? (provider === 'postgresql' ? '5432' : '3306'));
  if (provider === 'postgresql') {
    const mod = await import('pg') as { Client: new (cfg: object) => { connect(): Promise<void>; query(sql: string | { text: string; values: unknown[] }): Promise<{ rows: Record<string, unknown>[]; fields?: { name: string }[] }>; end(): Promise<void> } };
    const client = new mod.Client({
      host: params.host,
      port,
      database: params.database,
      user: params.user,
      password: secret,
      ssl: params.ssl === 'require' ? { rejectUnauthorized: true } : undefined,
      connectionTimeoutMillis: 15_000,
      statement_timeout: 30_000
    });
    await client.connect();
    return {
      query: async (sql) => {
        // Extended protocol (values present) refuses stacked statements.
        const out = await client.query({ text: sql, values: [] });
        const columns = (out.fields ?? []).map((f) => f.name);
        const rows = out.rows.map((row) => columns.map((c) => row[c]));
        return { columns, rows };
      },
      end: () => client.end()
    };
  }
  const mysql = await import('mysql2/promise') as { createConnection(cfg: object): Promise<{ query(sql: string): Promise<[unknown, unknown]>; end(): Promise<void> }> };
  const client = await mysql.createConnection({
    host: params.host,
    port,
    database: params.database,
    user: params.user,
    password: secret,
    connectTimeout: 15_000
  });
  return {
    query: async (sql) => {
      const [packet, fields] = await client.query(sql);
      const columnNames = Array.isArray(fields) ? fields.map((f) => String((f as { name?: string }).name ?? '')) : [];
      if (Array.isArray(packet)) {
        const rows = packet.map((row) => {
          const rec = row && typeof row === 'object' ? row as Record<string, unknown> : {};
          const columns = columnNames.length ? columnNames : Object.keys(rec);
          return columns.map((c) => rec[c]);
        });
        const columns = columnNames.length ? columnNames : (rows[0] ? Object.keys(packet[0] as object) : []);
        return { columns, rows };
      }
      const header = packet && typeof packet === 'object' ? packet as { affectedRows?: number } : {};
      return { columns: ['affectedRows'], rows: [[header.affectedRows ?? 0]] };
    },
    end: () => client.end()
  };
}

async function defaultOpenMongo(params: Record<string, string>, secret: string): Promise<MongoSession> {
  const mod = await import('mongodb') as {
    MongoClient: new (uri: string, opts: object) => {
      connect(): Promise<unknown>;
      db(name: string): {
        listCollections(): { toArray(): Promise<{ name: string }[]> };
        collection(name: string): {
          find(filter: object): { limit(n: number): { toArray(): Promise<unknown[]> } };
          insertOne(doc: object): Promise<unknown>;
          updateOne(filter: object, update: object): Promise<{ matchedCount?: number }>;
          deleteOne(filter: object): Promise<{ deletedCount?: number }>;
        };
      };
      close(): Promise<void>;
    };
  };
  const port = params.port ?? '27017';
  const user = params.user ? `${encodeURIComponent(params.user)}:${encodeURIComponent(secret)}@` : '';
  const auth = params.user ? `?authSource=${encodeURIComponent(params.authSource ?? 'admin')}` : '';
  const uri = `mongodb://${user}${params.host}:${port}/${encodeURIComponent(params.database ?? '')}${auth}`;
  const client = new mod.MongoClient(uri, { serverSelectionTimeoutMS: 15_000 });
  await client.connect();
  const db = client.db(params.database ?? '');
  return {
    listCollections: async () => (await db.listCollections().toArray()).map((c) => c.name),
    find: (collection, filter, limit) => db.collection(collection).find(filter).limit(limit).toArray(),
    write: async (collection, op, body) => {
      const col = db.collection(collection);
      if (op === 'insertOne') {
        const document = plainObject(body.document);
        if (!document) throw new Error('insertOne needs a document object.');
        await col.insertOne(document);
        return 'Inserted one document';
      }
      const filter = plainObject(body.filter);
      if (!filter) throw new Error(`${op} needs a filter object.`);
      if (op === 'deleteOne') {
        const out = await col.deleteOne(filter);
        return `Deleted ${out.deletedCount ?? 0}`;
      }
      const update = plainObject(body.update);
      if (!update) throw new Error('updateOne needs an update object.');
      const out = await col.updateOne(filter, update);
      return `Matched ${out.matchedCount ?? 0}`;
    },
    end: () => client.close()
  };
}

export function liveProviderOrNull(provider: DataConnectionProvider): LiveDataProvider | null {
  return providerIsLive(provider) ? provider : null;
}
