/**
 * Data connection registry. Metadata in config. Secrets go through the
 * integrations secret store under `dc:<id>`, never back over IPC.
 */

import {
  DATA_CONNECTION_ID_TAKEN,
  type DataConnectionRecord,
  type DataConnectionRecordView,
  providerIsLive,
  secretRefForData,
  validateDataConnectionRecord
} from '../shared/dataConnections';
import { readConfig, writeConfig } from './config';
import { deleteSecret, getSecret, hasSecret, setSecret } from './integrations';

export function listRecords(): DataConnectionRecord[] {
  return readConfig().dataConnections ?? [];
}

export function getRecord(id: string): DataConnectionRecord | undefined {
  return listRecords().find((r) => r.id === id);
}

export function listRecordsRedacted(): DataConnectionRecordView[] {
  return listRecords().map(({ secretRef, ...rest }) => ({
    ...rest,
    hasSecret: !!secretRef && hasSecret(secretRef),
    live: providerIsLive(rest.provider)
  }));
}

export function upsertRecord(input: unknown, opts: { isNew?: boolean } = {}): { ok: true; record: DataConnectionRecord } | { ok: false; error: string } {
  const v = validateDataConnectionRecord(input);
  if (!v.ok) return v;
  const now = Date.now();
  const existing = getRecord(v.value.id);
  if (opts.isNew && existing) return { ok: false, error: DATA_CONNECTION_ID_TAKEN };
  const record: DataConnectionRecord = {
    ...v.value,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  const next = listRecords().filter((r) => r.id !== record.id);
  next.push(record);
  writeConfig({ dataConnections: next });
  return { ok: true, record };
}

export function removeRecord(id: string): { ok: boolean } {
  const next = listRecords().filter((r) => r.id !== id);
  writeConfig({ dataConnections: next });
  if (!deleteSecret(secretRefForData(id))) console.error('[data-connections] the record was removed, but its stored secret could not be:', id);
  return { ok: true };
}

export function saveSecret(id: string, secret: string): { ok: boolean; error?: string } {
  if (!getRecord(id)) return { ok: false, error: 'unknown data connection' };
  return setSecret(secretRefForData(id), secret);
}

export function readSecret(id: string): string | undefined {
  return getSecret(secretRefForData(id));
}
