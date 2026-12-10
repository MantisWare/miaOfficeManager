/**
 * Data Connections — shared schema.
 *
 * A labeled warehouse, BI platform, or database the owner registers. The record
 * is metadata only. The password or token lives in the encrypted secret store
 * under `dc:<id>` (src/main/integrations.ts). Agents reach a connection through
 * the loopback broker, which is the only place the secret is decrypted.
 *
 * Design: docs/superpowers/specs/2026-12-09-data-connections-design.md.
 */

import { RESEARCH_ID } from './research';
import { INTEGRATION_SLUG_RE } from './integrations';

export const DATA_CONNECTION_PROVIDERS = [
  'snowflake', 'domo', 'postgresql', 'mysql', 'mongodb',
  'generic-sql', 'progress-openedge', 'bigquery', 'redshift',
  'databricks', 'mssql', 'oracle', 'synapse', 'clickhouse',
  'elasticsearch', 'tableau', 'powerbi', 'looker',
  'motherduck', 'trino'
] as const;

export type DataConnectionProvider = (typeof DATA_CONNECTION_PROVIDERS)[number];

/** Drivers that can be tested and given to an agent in this version. */
export const LIVE_DATA_PROVIDERS = ['snowflake', 'domo', 'postgresql', 'mysql', 'mongodb'] as const;
export type LiveDataProvider = (typeof LIVE_DATA_PROVIDERS)[number];

export type DataAuthType = 'none' | 'password' | 'token' | 'keypair' | 'oauth-client';

export type DataConnectionLevel = 'read' | 'change';

export interface DataConnectionGrants { [connectionId: string]: DataConnectionLevel }

export interface DataParamField {
  key: string;
  label: string;
  required?: boolean;
  placeholder?: string;
}

export interface DataConnectionRecord {
  id: string;
  label: string;
  provider: DataConnectionProvider;
  enabled: boolean;
  /** Non-secret fields only (host, account, user, warehouse). */
  params: Record<string, string>;
  authType: DataAuthType;
  /** Handle into the encrypted store. Never the secret. `dc:<id>`. */
  secretRef?: string;
  createdAt: number;
  updatedAt: number;
}

export type DataConnectionRecordView = Omit<DataConnectionRecord, 'secretRef'> & { hasSecret: boolean; live: boolean };

export interface DataConnectionTemplate {
  provider: DataConnectionProvider;
  label: string;
  /** Shown on the gallery tile. */
  blurb: string;
  authType: DataAuthType;
  secretLabel: string;
  secretHelp: string;
  fields: DataParamField[];
  idSuggestion: string;
}

export const DATA_ROW_CAP = 200;
export const DATA_ANSWER_CAP = 100_000;

export const DATA_CONNECTION_ID_TAKEN = 'A data connection with this id already exists, so nothing was saved over it.';

const PARAM_MAX = 200;
const LABEL_MAX = 60;

const HOST_KEYS = new Set(['host', 'account', 'apiHost', 'server']);

export function providerIsLive(provider: string): provider is LiveDataProvider {
  return (LIVE_DATA_PROVIDERS as readonly string[]).includes(provider);
}

export function secretRefForData(id: string): string {
  return `dc:${id}`;
}

export function dataAuthNeedsSecret(authType: DataAuthType): boolean {
  return authType !== 'none';
}

/** A saved password is required, except a local MongoDB with no user. */
export function dataRecordNeedsSecret(rec: { provider: string; authType: DataAuthType; params?: Record<string, string> }): boolean {
  if (rec.provider === 'mongodb' && !(rec.params?.user ?? '').trim()) return false;
  return dataAuthNeedsSecret(rec.authType);
}

const SQL_FIELDS: DataParamField[] = [
  { key: 'host', label: 'Host', required: true, placeholder: 'db.example.com' },
  { key: 'port', label: 'Port', placeholder: '5432' },
  { key: 'database', label: 'Database', required: true },
  { key: 'user', label: 'User', required: true }
];

function sqlTemplate(
  provider: DataConnectionProvider,
  label: string,
  blurb: string,
  port: string,
  idSuggestion: string
): DataConnectionTemplate {
  return {
    provider,
    label,
    blurb,
    authType: 'password',
    secretLabel: 'Password',
    secretHelp: 'The database password. It stays encrypted on this computer.',
    fields: SQL_FIELDS.map((f) => f.key === 'port' ? { ...f, placeholder: port } : f),
    idSuggestion
  };
}

export const DATA_CONNECTION_TEMPLATES: readonly DataConnectionTemplate[] = [
  {
    provider: 'snowflake',
    label: 'Snowflake',
    blurb: 'Warehouse SQL with an account and a programmatic token.',
    authType: 'token',
    secretLabel: 'Programmatic access token',
    secretHelp: 'A Snowflake programmatic access token. The account name is not the token.',
    fields: [
      { key: 'account', label: 'Account', required: true, placeholder: 'xy12345.us.east.1' },
      { key: 'warehouse', label: 'Warehouse', placeholder: 'COMPUTE_WH' },
      { key: 'database', label: 'Database' },
      { key: 'schema', label: 'Schema', placeholder: 'PUBLIC' },
      { key: 'role', label: 'Role' }
    ],
    idSuggestion: 'snowflake'
  },
  {
    provider: 'domo',
    label: 'Domo',
    blurb: 'Datasets through a Domo client id and secret. Queries only in this version.',
    authType: 'oauth-client',
    secretLabel: 'Client secret',
    secretHelp: 'The client secret from Domo. The client id goes in the field above, not in the secret.',
    fields: [
      { key: 'clientId', label: 'Client id', required: true },
      { key: 'apiHost', label: 'API host', placeholder: 'api.domo.com' }
    ],
    idSuggestion: 'domo'
  },
  sqlTemplate('postgresql', 'PostgreSQL', 'A Postgres database: host, database, user, and password.', '5432', 'postgres'),
  sqlTemplate('mysql', 'MySQL', 'A MySQL database: host, database, user, and password.', '3306', 'mysql'),
  {
    provider: 'mongodb',
    label: 'MongoDB',
    blurb: 'A MongoDB database. Finds and single document writes.',
    authType: 'password',
    secretLabel: 'Password',
    secretHelp: 'The database user\'s password. Leave the user blank only for a local server with no login.',
    fields: [
      { key: 'host', label: 'Host', required: true, placeholder: 'localhost' },
      { key: 'port', label: 'Port', placeholder: '27017' },
      { key: 'database', label: 'Database', required: true },
      { key: 'user', label: 'User' },
      { key: 'authSource', label: 'Auth database', placeholder: 'admin' }
    ],
    idSuggestion: 'mongo'
  },
  sqlTemplate('generic-sql', 'Generic SQL', 'Any SQL database. Saved now, connected when that driver is ready.', '5432', 'sql'),
  sqlTemplate('progress-openedge', 'Progress OpenEdge', 'A Progress OpenEdge database. Saved now, connected later.', '20931', 'openedge'),
  {
    provider: 'bigquery',
    label: 'Google BigQuery',
    blurb: 'A BigQuery project. Saved now, connected later.',
    authType: 'token',
    secretLabel: 'Access token',
    secretHelp: 'A token that can read the project. Stored encrypted. The driver is not live yet.',
    fields: [{ key: 'project', label: 'Project', required: true }],
    idSuggestion: 'bigquery'
  },
  sqlTemplate('redshift', 'Amazon Redshift', 'A Redshift cluster. Saved now, connected later.', '5439', 'redshift'),
  sqlTemplate('databricks', 'Databricks', 'A Databricks SQL warehouse. Saved now, connected later.', '443', 'databricks'),
  sqlTemplate('mssql', 'SQL Server', 'Microsoft SQL Server. Saved now, connected later.', '1433', 'mssql'),
  sqlTemplate('oracle', 'Oracle Database', 'An Oracle database. Saved now, connected later.', '1521', 'oracle'),
  sqlTemplate('synapse', 'Azure Synapse', 'Azure Synapse or Fabric Warehouse. Saved now, connected later.', '1433', 'synapse'),
  sqlTemplate('clickhouse', 'ClickHouse', 'A ClickHouse server. Saved now, connected later.', '8123', 'clickhouse'),
  {
    provider: 'elasticsearch',
    label: 'Elasticsearch',
    blurb: 'An Elasticsearch cluster. Saved now, connected later.',
    authType: 'token',
    secretLabel: 'API key',
    secretHelp: 'An API key. The driver is not live yet.',
    fields: [{ key: 'host', label: 'Host', required: true, placeholder: 'example.elastic.cloud' }],
    idSuggestion: 'elastic'
  },
  {
    provider: 'tableau',
    label: 'Tableau',
    blurb: 'A Tableau site. Saved now, connected later.',
    authType: 'token',
    secretLabel: 'Personal access token',
    secretHelp: 'A Tableau token. The driver is not live yet.',
    fields: [
      { key: 'server', label: 'Server', required: true, placeholder: 'tableau.example.com' },
      { key: 'site', label: 'Site' }
    ],
    idSuggestion: 'tableau'
  },
  {
    provider: 'powerbi',
    label: 'Power BI',
    blurb: 'A Power BI tenant. Saved now, connected later.',
    authType: 'token',
    secretLabel: 'Access token',
    secretHelp: 'A Power BI token. The driver is not live yet.',
    fields: [{ key: 'tenant', label: 'Tenant id', required: true }],
    idSuggestion: 'powerbi'
  },
  {
    provider: 'looker',
    label: 'Looker',
    blurb: 'A Looker instance. Saved now, connected later.',
    authType: 'token',
    secretLabel: 'API secret',
    secretHelp: 'The Looker API secret. The client id is the user field. The driver is not live yet.',
    fields: [
      { key: 'host', label: 'Host', required: true, placeholder: 'example.looker.com' },
      { key: 'user', label: 'Client id', required: true }
    ],
    idSuggestion: 'looker'
  },
  {
    provider: 'motherduck',
    label: 'MotherDuck',
    blurb: 'A MotherDuck database. Saved now, connected later.',
    authType: 'token',
    secretLabel: 'Service token',
    secretHelp: 'A MotherDuck token. The driver is not live yet.',
    fields: [{ key: 'database', label: 'Database', required: true }],
    idSuggestion: 'motherduck'
  },
  sqlTemplate('trino', 'Trino', 'A Trino or Presto coordinator. Saved now, connected later.', '8080', 'trino')
];

export function templateForProvider(provider: string): DataConnectionTemplate | undefined {
  return DATA_CONNECTION_TEMPLATES.find((t) => t.provider === provider);
}

export function validateDataConnectionRecord(
  rec: unknown
): { ok: true; value: Omit<DataConnectionRecord, 'createdAt' | 'updatedAt'> } | { ok: false; error: string } {
  if (!rec || typeof rec !== 'object') return { ok: false, error: 'record must be an object' };
  const r = rec as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!INTEGRATION_SLUG_RE.test(id)) {
    return { ok: false, error: 'id must be a lowercase slug: 2 to 40 characters, letters a to z, digits 0 to 9 and hyphens, not starting or ending with a hyphen' };
  }
  const label = typeof r.label === 'string' ? r.label.trim() : '';
  if (!label || label.length > LABEL_MAX) return { ok: false, error: 'label is required and must be <= 60 chars' };
  const provider = r.provider;
  if (typeof provider !== 'string' || !(DATA_CONNECTION_PROVIDERS as readonly string[]).includes(provider)) {
    return { ok: false, error: 'provider is not a known data connection' };
  }
  const template = templateForProvider(provider);
  if (!template) return { ok: false, error: 'provider is not a known data connection' };
  if (r.authType !== template.authType) return { ok: false, error: 'authType does not match this provider' };
  const params = readParams(r.params, template);
  if (!params.ok) return params;
  const needsSecret = dataAuthNeedsSecret(template.authType);
  return {
    ok: true,
    value: {
      id,
      label,
      provider: provider as DataConnectionProvider,
      enabled: r.enabled === true,
      params: params.value,
      authType: template.authType,
      ...(needsSecret ? { secretRef: secretRefForData(id) } : {})
    }
  };
}

function readParams(
  raw: unknown,
  template: DataConnectionTemplate
): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  if (raw == null) return { ok: false, error: 'params are required' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'params must be an object' };
  const allowed = new Set(template.fields.map((f) => f.key));
  const value: Record<string, string> = {};
  for (const [key, item] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowed.has(key)) return { ok: false, error: `unknown field ${key}` };
    if (typeof item !== 'string') return { ok: false, error: `${key} must be text` };
    const text = item.trim();
    if (text.length > PARAM_MAX) return { ok: false, error: `${key} is too long` };
    if (/[\r\n]/.test(text)) return { ok: false, error: `${key} must be one line` };
    if (HOST_KEYS.has(key) && (text.includes(' ') || text.includes('@') || text.includes('/') || text.includes('\\'))) {
      return { ok: false, error: `${key} must be a host name, not a URL or a user` };
    }
    if (key === 'port' && text && !/^\d{1,5}$/.test(text)) return { ok: false, error: 'port must be a number' };
    if (text) value[key] = text;
  }
  for (const field of template.fields) {
    if (field.required && !value[field.key]) return { ok: false, error: `${field.label} is required` };
  }
  return { ok: true, value };
}

/** Read, change, or refused. A second statement, or DDL, is refused. */
export type StatementKind = 'read' | 'change' | 'forbidden' | 'empty';

export function classifyStatement(sql: string): StatementKind {
  // Flatten MySQL versioned comments so INTO/*!*/OUTFILE and name/*!*/( still match,
  // while keeping their inner text visible (SELECT 1 /*! INTO OUTFILE … */).
  const flattened = flattenVersionedComments(sql);
  const stripped = stripSqlComments(flattened).trim();
  if (!stripped) return 'empty';
  if (semicolonCount(stripped) > 1 || (semicolonCount(stripped) === 1 && !stripped.endsWith(';'))) return 'forbidden';
  const one = stripped.replace(/;$/, '').trim();
  if (!one) return 'empty';
  // Shape checks ignore single-quoted literals so 'INTO OUTFILE' text is not a hit,
  // while identifiers in double quotes or backticks still match.
  const shape = blankSqlStrings(one);
  const head = one.replace(/^\(+/, '').trim().toLowerCase();
  const first = head.split(/\s+/)[0] ?? '';
  if (isDdl(shape)) return 'forbidden';
  if (isSelectMutation(shape)) return 'forbidden';
  if (isExplainAnalyze(shape)) return 'forbidden';
  if (isDangerousRead(shape)) return 'forbidden';
  if (first === 'with') {
    if (/\b(insert|update|delete|replace|merge)\b/i.test(shape)) return 'change';
    return 'read';
  }
  if (first === 'insert' || first === 'update' || first === 'delete' || first === 'replace' || first === 'merge') return 'change';
  if (first === 'select' || first === 'show' || first === 'describe' || first === 'desc' || first === 'explain' || first === 'values') return 'read';
  return 'forbidden';
}

/** Replace '…' literals (doubled quotes inside) with spaces. Leaves "id" and `id` alone. */
function blankSqlStrings(sql: string): string {
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (c !== "'") {
      out += c;
      continue;
    }
    out += ' ';
    i += 1;
    while (i < sql.length) {
      if (sql[i] === "'" && sql[i + 1] === "'") {
        i += 2;
        continue;
      }
      if (sql[i] === "'") break;
      i += 1;
    }
  }
  return out;
}

function isDdl(sql: string): boolean {
  return /\b(drop|alter|create|truncate|grant|revoke|comment|call|exec|execute|copy|vacuum|attach|detach|pragma|load)\b/i.test(sql)
    && !/^\s*(select|show|describe|desc|explain|values)\b/i.test(sql);
}

/** SELECT INTO table / OUTFILE / DUMPFILE change data or write files. */
function isSelectMutation(sql: string): boolean {
  if (/\binto\s+(outfile|dumpfile)\b/i.test(sql)) return true;
  // Not INSERT … SELECT: that is a normal change, classified by its first verb.
  if (/\binsert\s+into\b/i.test(sql)) return false;
  return /\bselect\b[\s\S]*?\binto\s+(?!outfile\b|dumpfile\b)/i.test(sql);
}

/** EXPLAIN ANALYZE runs the plan, including writes. Plain EXPLAIN stays a read. */
function isExplainAnalyze(sql: string): boolean {
  return /^\s*explain\b/i.test(sql) && /\banalyze\b/i.test(sql);
}

/** Functions that can write or read server files under a SELECT.
 *  Quoted names (`load_file`, "pg_read_file") count the same. */
function isDangerousRead(sql: string): boolean {
  return /(?:^|[^a-z0-9_])[`"]?(dblink_exec|dblink_connect|dblink_send_query|dblink|lo_export|lo_import|lo_unlink|pg_read_file|pg_read_binary_file|pg_write_file|copy_file|load_file)[`"]?\s*\(/i.test(sql);
}

/** Expand MySQL versioned comments so their inner text is still classified. */
function flattenVersionedComments(sql: string): string {
  return sql.replace(/\/\*!(\d+)?([\s\S]*?)\*\//g, ' $2 ');
}

/** Live, enabled, and its secret present when the provider needs one. */
export function dataConnectionGrantable(rec: {
  enabled: boolean;
  provider: string;
  authType: DataAuthType;
  params?: Record<string, string>;
  hasSecret?: boolean;
  secretRef?: string;
}): boolean {
  if (!rec.enabled || !providerIsLive(rec.provider)) return false;
  if (!dataRecordNeedsSecret(rec)) return true;
  // An explicit vault miss wins over a leftover secretRef on the record.
  if (rec.hasSecret === false) return false;
  if (rec.hasSecret === true) return true;
  return typeof rec.secretRef === 'string' && rec.secretRef.length > 0;
}

const MONGO_JS_KEYS = ['$where', '$function', '$accumulator'] as const;

/** Mongo filters must not run server-side JavaScript. */
export function mongoFilterAllowed(filter: Record<string, unknown>): boolean {
  return MONGO_JS_KEYS.every((key) => !objectHasKey(filter, key));
}

function objectHasKey(value: unknown, key: string): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((row) => objectHasKey(row, key));
  const rec = value as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(rec, key)) return true;
  return Object.values(rec).some((child) => objectHasKey(child, key));
}

function stripSqlComments(sql: string): string {
  // Versioned comments are already flattened into their inner text. Strip any
  // remaining ordinary block comments and line comments.
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

/** Semicolons outside quotes. A trailing semicolon still counts as one.
 *  Quote rules follow standard SQL (doubled quotes), not MySQL backslash
 *  escapes, so a Postgres backslash-before-quote stack is still seen. */
function semicolonCount(sql: string): number {
  let n = 0;
  let quote: "'" | '"' | '`' | null = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      if (c === quote) {
        if (sql[i + 1] === quote) { i += 1; continue; }
        quote = null;
      }
      continue;
    }
    if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === ';') n += 1;
  }
  return n;
}

interface DataGrantConfig {
  agentCapabilities?: { [agentId: string]: { dataConnections?: DataConnectionGrants } };
}

export function dataConnectionLevel(cfg: DataGrantConfig, agentId: string, connectionId: string): DataConnectionLevel | undefined {
  if (agentId === RESEARCH_ID) return undefined;
  const grants = cfg.agentCapabilities?.[agentId]?.dataConnections;
  if (!grants || !Object.prototype.hasOwnProperty.call(grants, connectionId)) return undefined;
  const level = grants[connectionId];
  return level === 'read' || level === 'change' ? level : undefined;
}

export function hasDataConnectionTools(cfg: DataGrantConfig, agentId: string): boolean {
  return Object.keys(cfg.agentCapabilities?.[agentId]?.dataConnections ?? {}).some((id) => !!dataConnectionLevel(cfg, agentId, id));
}

export function withDataConnectionLevel<C extends { dataConnections?: DataConnectionGrants }>(
  caps: { [agentId: string]: C } | undefined,
  agentId: string,
  connectionId: string,
  level: DataConnectionLevel | null
): { [agentId: string]: C } {
  const cur = caps?.[agentId];
  const prev = { ...(cur?.dataConnections ?? {}) };
  if (level === null) delete prev[connectionId];
  else prev[connectionId] = level;
  const nextAgent = { ...(cur ?? {}), dataConnections: prev } as C;
  if (Object.keys(prev).length === 0) delete nextAgent.dataConnections;
  return { ...(caps ?? {}), [agentId]: nextAgent };
}

export function withoutDataConnection<C extends { dataConnections?: DataConnectionGrants }>(
  caps: { [agentId: string]: C } | undefined,
  connectionId: string
): { [agentId: string]: C } | undefined {
  if (!caps) return caps;
  const next: { [agentId: string]: C } = {};
  for (const [agentId, cap] of Object.entries(caps)) {
    if (!cap.dataConnections || !Object.prototype.hasOwnProperty.call(cap.dataConnections, connectionId)) {
      next[agentId] = cap;
      continue;
    }
    const dataConnections = { ...cap.dataConnections };
    delete dataConnections[connectionId];
    const agent = { ...cap, dataConnections } as C;
    if (Object.keys(dataConnections).length === 0) delete agent.dataConnections;
    next[agentId] = agent;
  }
  return next;
}

export interface AgentDataConnection {
  id: string;
  label: string;
  provider: DataConnectionProvider;
  access: DataConnectionLevel;
  live: boolean;
  ready: boolean;
}

export function agentDataConnections(
  cfg: DataGrantConfig,
  agentId: string,
  records: DataConnectionRecordView[]
): AgentDataConnection[] {
  return records.flatMap((rec) => {
    const access = dataConnectionLevel(cfg, agentId, rec.id);
    if (!access) return [];
    const ready = dataConnectionGrantable(rec);
    return [{ id: rec.id, label: rec.label, provider: rec.provider, access, live: rec.live, ready }];
  });
}
