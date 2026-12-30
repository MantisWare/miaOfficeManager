/**
 * Wire the desktop cloud gateway into IPC and forward server events to the
 * focused window. Local IPC handlers stay unchanged when the open office is
 * not a cloud stub.
 */
import { BrowserWindow, ipcMain } from 'electron';
import { cloudGateway } from './cloudGateway';
import { addCloudBusiness, cloudStubFor } from './officeSettings';
import type { CloudBusinessStub } from '../shared/cloudPlacement';

const DEFAULT_ORIGIN =
  (typeof process.env.OFFICE_HOSTED_ORIGIN === 'string' && process.env.OFFICE_HOSTED_ORIGIN.trim())
    || 'https://office.mantisware.co.za';

let eventUnsub: (() => void) | null = null;
let lastSnapshot: unknown = null;

export function isCloudOfficeOpen(): boolean {
  return cloudStubFor() !== null;
}

export function openCloudPlacement(): ReturnType<typeof cloudStubFor> {
  return cloudStubFor();
}

export function registerCloudIpc(): void {
  if (!eventUnsub) {
    eventUnsub = cloudGateway.onEvent((channel, payload) => {
      for (const win of BrowserWindow.getAllWindows()) {
        try { win.webContents.send(channel, payload); } catch { /* */ }
      }
    });
  }

  ipcMain.handle('cloud:defaultOrigin', () => DEFAULT_ORIGIN);
  ipcMain.on('cloud:defaultOriginSync', (event) => {
    event.returnValue = DEFAULT_ORIGIN;
  });

  ipcMain.handle('cloud:signup', async (_e, body: unknown) => {
    const b = body as { origin?: string; email?: string; password?: string };
    return cloudGateway.signup(String(b.origin ?? ''), String(b.email ?? ''), String(b.password ?? ''));
  });

  ipcMain.handle('cloud:login', async (_e, body: unknown) => {
    const b = body as { origin?: string; email?: string; password?: string };
    return cloudGateway.login(String(b.origin ?? ''), String(b.email ?? ''), String(b.password ?? ''));
  });

  ipcMain.handle('cloud:createBusiness', async (_e, body: unknown) => {
    const b = body as { name?: string; engine?: string; apiKey?: string };
    const created = await cloudGateway.createBusiness({
      name: String(b.name ?? ''),
      engine: String(b.engine ?? 'codex'),
      apiKey: String(b.apiKey ?? '')
    });
    if (!created.ok) return created;
    const stub = created.stub;
    const saved = addCloudBusiness({
      businessId: stub.businessId,
      origin: stub.origin,
      name: stub.name,
      engine: b.engine
    });
    if (!saved.ok) return { ok: false as const, error: saved.error };
    return { ok: true as const, stub };
  });

  ipcMain.handle('cloud:connectBusiness', async (_e, businessId: unknown) => {
    return reconnectCloudBusiness(String(businessId ?? ''));
  });

  ipcMain.handle('cloud:disconnect', () => {
    cloudGateway.disconnect();
    lastSnapshot = null;
    return { ok: true };
  });

  ipcMain.handle('cloud:placement', () => {
    const stub = cloudStubFor();
    if (!stub) return { placement: 'local' as const };
    return {
      placement: 'cloud' as const,
      origin: stub.origin,
      businessId: stub.businessId,
      name: stub.name,
      connected: cloudGateway.isConnected()
    };
  });

  ipcMain.handle('cloud:snapshot', () => lastSnapshot);

  ipcMain.handle('cloud:rpc', async (_e, method: unknown, params: unknown) => {
    return cloudGateway.rpc(String(method ?? ''), (params && typeof params === 'object' ? params as Record<string, unknown> : {}));
  });

  ipcMain.handle('cloud:listStubs', () => {
    cloudGateway.loadStoredSession();
    return { origin: DEFAULT_ORIGIN, session: cloudGateway.loadStoredSession() };
  });
}

/** Connect (or reconnect) and push snapshot + scrollback to every window. */
export async function reconnectCloudBusiness(
  businessId: string
): Promise<{ ok: boolean; snapshot?: unknown; error?: string }> {
  cloudGateway.loadStoredSession();
  const r = await cloudGateway.connectBusiness(businessId);
  if (r.ok && r.snapshot) {
    lastSnapshot = r.snapshot;
    applyScrollbackSnapshot(r.snapshot);
    const registry = (r.snapshot as { registry?: unknown }).registry;
    if (registry) {
      for (const win of BrowserWindow.getAllWindows()) {
        try { win.webContents.send('hive:registry', registry); } catch { /* */ }
      }
    }
  }
  return r;
}

/** Forward bounded PTY scrollback from a reconnect snapshot into the renderer. */
function applyScrollbackSnapshot(snapshot: unknown): void {
  if (!snapshot || typeof snapshot !== 'object') return;
  const scrollback = (snapshot as { scrollback?: Record<string, string> }).scrollback;
  if (!scrollback || typeof scrollback !== 'object') return;
  for (const [id, data] of Object.entries(scrollback)) {
    if (typeof data !== 'string' || !data) continue;
    for (const win of BrowserWindow.getAllWindows()) {
      try { win.webContents.send(`pty:data:${id}`, data); } catch { /* */ }
    }
  }
}

/** When the open office is cloud, forward pty IPC through the gateway. */
export async function cloudPtySpawn(opts: {
  id: string;
  cwd?: string;
  command?: string;
  args?: string[];
  cols?: number;
  rows?: number;
  provider?: string;
  hive?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  const r = await cloudGateway.rpc('pty.spawn', opts as Record<string, unknown>);
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'cloud spawn failed' };
}

export async function cloudPtyWrite(id: string, data: string): Promise<void> {
  await cloudGateway.rpc('pty.write', { id, data });
}

export async function cloudPtyResize(id: string, cols: number, rows: number): Promise<void> {
  await cloudGateway.rpc('pty.resize', { id, cols, rows });
}

export async function cloudPtyKill(id: string): Promise<void> {
  await cloudGateway.rpc('pty.kill', { id });
}

export function asCloudStub(row: {
  placement?: string;
  cloudOrigin?: string;
  cloudBusinessId?: string;
  name: string | null;
  id: string;
}): CloudBusinessStub | null {
  if (row.placement !== 'cloud' || !row.cloudOrigin || !row.cloudBusinessId) return null;
  return {
    placement: 'cloud',
    origin: row.cloudOrigin,
    businessId: row.cloudBusinessId,
    name: row.name ?? row.id,
    hasSession: true
  };
}
