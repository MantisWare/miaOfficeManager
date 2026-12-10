/**
 * One md-data tool call, already authenticated by the broker. Grants are read
 * on every call. The secret is decrypted only to hand to a driver.
 */

import {
  type DataConnectionLevel,
  type DataConnectionRecordView,
  agentDataConnections,
  dataConnectionLevel,
  dataRecordNeedsSecret,
  providerIsLive
} from '../shared/dataConnections';
import { runDriver, type DriverConnection, type DriverDeps } from './dataDrivers';
import type { DataConnectionRecord } from '../shared/dataConnections';

const OPS = ['list_data_connections', 'list_schema', 'query', 'mutate'] as const;
type DataOp = (typeof OPS)[number];

export interface DataRuntimeDeps {
  getRecord: (id: string) => DataConnectionRecord | undefined;
  getSecret: (id: string) => string | undefined;
  level: (agentId: string, id: string) => DataConnectionLevel | undefined;
  list: () => DataConnectionRecordView[];
  drivers?: DriverDeps;
}

export async function handleDataRequest(
  agentId: string,
  op: string,
  body: Record<string, unknown>,
  deps: DataRuntimeDeps
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!(OPS as readonly string[]).includes(op)) return fail(404, 'Unknown data tool.');
  if (op === 'list_data_connections') {
    const cfg = { agentCapabilities: { [agentId]: { dataConnections: grantsOf(agentId, deps) } } };
    return { status: 200, body: { connections: agentDataConnections(cfg, agentId, deps.list()) } };
  }
  const id = typeof body.connection === 'string' ? body.connection : '';
  const level = id ? deps.level(agentId, id) : undefined;
  if (!level) return fail(403, 'The owner has not given you this data connection. It is set on your Access tab. Tell Mia what you need.');
  const rec = deps.getRecord(id);
  if (!rec || !rec.enabled) return fail(403, 'This data connection is turned off.');
  if (!providerIsLive(rec.provider)) return fail(403, 'This provider is not connected yet.');
  if (op === 'mutate' && level !== 'change') return fail(403, 'Read only cannot change this data. Tell Mia if a change is needed.');
  if ((op === 'query' || op === 'list_schema') && level !== 'read' && level !== 'change') return fail(403, 'You cannot read this data connection.');
  const secret = dataRecordNeedsSecret(rec) ? deps.getSecret(id) : undefined;
  const target: DriverConnection = { id: rec.id, label: rec.label, provider: rec.provider, params: rec.params, authType: rec.authType };
  const driverOp = op === 'list_schema' ? 'schema' : op === 'query' ? 'query' : 'mutate';
  const result = await runDriver(driverOp, target, secret, body, deps.drivers);
  if (!result.ok) return fail(400, result.error);
  return { status: 200, body: { ...result } };
}

function grantsOf(agentId: string, deps: DataRuntimeDeps): Record<string, DataConnectionLevel> {
  const out: Record<string, DataConnectionLevel> = {};
  for (const rec of deps.list()) {
    const level = deps.level(agentId, rec.id);
    if (level) out[rec.id] = level;
  }
  return out;
}

function fail(status: number, error: string): { status: number; body: Record<string, unknown> } {
  return { status, body: { error } };
}

export function isDataOp(op: string): op is DataOp {
  return (OPS as readonly string[]).includes(op);
}
