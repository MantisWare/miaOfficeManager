/**
 * Cloud office host entry — Node without Electron.
 * Boots Postgres accounts, HTTP API, WebSocket hub, and keeps office runtimes
 * alive after every desktop disconnects.
 */
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServerHost, setHostContext } from '../main/hostContext';
import { AccountStore } from './accounts';
import { createHttpHandler } from './httpApi';
import { WsHub } from './wsHub';
import { checkHarnessBinaries, openOfficeRuntime } from './officeRuntime';

async function main(): Promise<void> {
  const dataRoot = process.env.DATA_DIR ?? '/data';
  const encryptionKey = process.env.ENCRYPTION_KEY ?? '';
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 3100);

  if (!encryptionKey) {
    console.error('[office-host] ENCRYPTION_KEY is required');
    process.exit(1);
  }
  if (!databaseUrl) {
    console.error('[office-host] DATABASE_URL is required');
    process.exit(1);
  }

  mkdirSync(dataRoot, { recursive: true });
  mkdirSync(join(dataRoot, 'offices'), { recursive: true });

  setHostContext(createServerHost({
    userDataPath: dataRoot,
    encryptionKey,
    emit: () => { /* replaced when WsHub attaches */ }
  }));

  const harness = checkHarnessBinaries();
  console.log('[office-host] harness binaries:', harness);

  const accounts = new AccountStore(databaseUrl);
  await accounts.migrate();

  // Re-open businesses so schedules/agents keep running with no client.
  const all = await reopenAllBusinesses(accounts);
  console.log(`[office-host] reopened ${all} office(s)`);

  const hub = new WsHub(accounts, dataRoot);
  const server = createServer(createHttpHandler({ accounts, dataRoot }));
  hub.attach(server);

  server.listen(port, '0.0.0.0', () => {
    console.log(`[office-host] listening on :${port}`);
  });

  const shutdown = (): void => {
    console.log('[office-host] shutting down');
    server.close();
    void accounts.close().then(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

async function reopenAllBusinesses(accounts: AccountStore): Promise<number> {
  const rows = await accounts.listAllBusinesses();
  let n = 0;
  for (const row of rows) {
    try {
      openOfficeRuntime(row.id, row.data_dir);
      n += 1;
    } catch (e) {
      console.error(`[office-host] failed to reopen ${row.id}:`, e);
    }
  }
  return n;
}

void main().catch((e) => {
  console.error('[office-host] fatal:', e);
  process.exit(1);
});
