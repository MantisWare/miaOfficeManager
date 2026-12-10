/**
 * Settings client for Data Connections. The bridge never returns a secret.
 */

import {
  DATA_CONNECTION_ID_TAKEN,
  DATA_CONNECTION_TEMPLATES,
  dataAuthNeedsSecret,
  dataConnectionGrantable,
  providerIsLive,
  validateDataConnectionRecord,
  type DataConnectionRecord,
  type DataConnectionRecordView,
  type DataConnectionTemplate
} from '@shared/dataConnections';

export interface DataTestResult { ok: boolean; error?: string }

interface DataBridge {
  dataConnectionsList(): Promise<DataConnectionRecordView[]>;
  dataConnectionsTemplates(): Promise<readonly DataConnectionTemplate[]>;
  dataConnectionsUpsert(record: DataConnectionRecord, opts?: { isNew?: boolean }): Promise<{ ok: true; record: DataConnectionRecord } | { ok: false; error: string }>;
  dataConnectionsCanStoreSecrets(): Promise<{ ok: true } | { ok: false; error: string }>;
  dataConnectionsSetSecret(req: { id: string; secret: string }): Promise<{ ok: boolean; error?: string }>;
  dataConnectionsSetAccess(agentId: string, id: string, level: 'read' | 'change' | null): Promise<{ ok: boolean; restartNeeded: boolean }>;
  dataConnectionsRemove(req: { id: string }): Promise<{ ok: boolean }>;
  dataConnectionsTest(req: { id: string }): Promise<DataTestResult>;
}

function bridge(): DataBridge | undefined {
  const b = (window as { cth?: Partial<DataBridge> }).cth;
  return b && typeof b.dataConnectionsList === 'function' ? b as DataBridge : undefined;
}

export const dataConnectionsClient = {
  listTemplates: (): Promise<readonly DataConnectionTemplate[]> => {
    const b = bridge();
    return b ? b.dataConnectionsTemplates() : Promise.resolve(DATA_CONNECTION_TEMPLATES);
  },
  list: (): Promise<DataConnectionRecordView[]> => {
    const b = bridge();
    return b ? b.dataConnectionsList() : Promise.resolve([]);
  },
  canStoreSecrets: (): Promise<{ ok: true } | { ok: false; error: string }> => {
    const b = bridge();
    return b ? b.dataConnectionsCanStoreSecrets() : Promise.resolve({ ok: true });
  },
  save: async (record: DataConnectionRecord, secret: string, opts?: { isNew?: boolean }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const b = bridge();
    if (!b) {
      const v = validateDataConnectionRecord(record);
      return v.ok ? { ok: true } : v;
    }
    const saved = await b.dataConnectionsUpsert(record, opts);
    if (!saved.ok) return saved.error === DATA_CONNECTION_ID_TAKEN ? { ok: false, error: DATA_CONNECTION_ID_TAKEN } : saved;
    if (secret && dataAuthNeedsSecret(record.authType)) {
      const sec = await b.dataConnectionsSetSecret({ id: record.id, secret });
      if (!sec.ok) return { ok: false, error: sec.error ?? 'Could not save the secret.' };
    }
    return { ok: true };
  },
  remove: (id: string): Promise<{ ok: boolean }> => {
    const b = bridge();
    return b ? b.dataConnectionsRemove({ id }) : Promise.resolve({ ok: true });
  },
  test: (id: string): Promise<DataTestResult> => {
    const b = bridge();
    if (!b) return Promise.resolve({ ok: false, error: 'Not connected.' });
    return b.dataConnectionsTest({ id });
  },
  setAccess: (agentId: string, id: string, level: 'read' | 'change' | null): Promise<{ ok: boolean; restartNeeded: boolean }> => {
    const b = bridge();
    return b ? b.dataConnectionsSetAccess(agentId, id, level) : Promise.resolve({ ok: false, restartNeeded: false });
  }
};

export function connectionIsReady(r: { enabled: boolean; live: boolean; provider: string; authType: DataConnectionRecord['authType']; params?: Record<string, string>; hasSecret: boolean }): boolean {
  return dataConnectionGrantable(r);
}

export { providerIsLive };
