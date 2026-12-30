/**
 * WebSocket hub — fans hostEmit events to connected desktop gateways, and
 * accepts RPC invokes (spawn, pty write, snapshot).
 */
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { AccountStore, UserRow } from './accounts';
import { openOfficeRuntime } from './officeRuntime';
import { getHostContext, setHostContext } from '../main/hostContext';
import type { CloudSpawnOptions } from '../main/cloudSpawn';
import type { AgentProvider } from '../shared/agentProvider';
import { setSecret } from '../main/integrations';

interface Client {
  ws: WebSocket;
  user: UserRow;
  businessId: string | null;
}

export class WsHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<Client>();

  constructor(
    private accounts: AccountStore,
    private dataRoot: string
  ) {}

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws, req) => {
      void this.onConnection(ws, req);
    });

    const prev = getHostContext();
    setHostContext({
      ...prev,
      emit: (channel, payload, businessId) => {
        // Require a business id on the server so events never cross tenants.
        if (!businessId) return;
        this.broadcast(channel, payload, businessId);
      }
    });
  }

  private async onConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const token = url.searchParams.get('token') ?? '';
    const user = await this.accounts.userForToken(token);
    if (!user) {
      ws.close(4401, 'unauthorized');
      return;
    }
    const client: Client = { ws, user, businessId: null };
    this.clients.add(client);
    ws.on('close', () => this.clients.delete(client));
    ws.on('message', (raw) => {
      void this.onMessage(client, raw.toString());
    });
    this.send(client, { type: 'hello', user: { id: user.id, email: user.email } });
  }

  private async onMessage(client: Client, raw: string): Promise<void> {
    let msg: { type?: string; id?: string; method?: string; params?: Record<string, unknown> };
    try {
      msg = JSON.parse(raw) as typeof msg;
    } catch {
      return;
    }
    if (msg.type === 'subscribe' && typeof msg.params?.businessId === 'string') {
      const biz = await this.accounts.businessForOwner(client.user.id, msg.params.businessId);
      if (!biz) {
        this.send(client, { type: 'error', error: 'business not found' });
        return;
      }
      client.businessId = biz.id;
      const runtime = openOfficeRuntime(biz.id, biz.data_dir);
      this.send(client, { type: 'snapshot', snapshot: runtime.snapshot() });
      return;
    }
    if (msg.type === 'rpc' && msg.id && msg.method) {
      const result = await this.handleRpc(client, msg.method, msg.params ?? {});
      this.send(client, { type: 'rpcResult', id: msg.id, ...result });
    }
  }

  private async handleRpc(
    client: Client,
    method: string,
    params: Record<string, unknown>
  ): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    const businessId = typeof params.businessId === 'string' ? params.businessId : client.businessId;
    if (!businessId) return { ok: false, error: 'businessId required' };
    const biz = await this.accounts.businessForOwner(client.user.id, businessId);
    if (!biz) return { ok: false, error: 'business not found' };
    const runtime = openOfficeRuntime(biz.id, biz.data_dir);
    client.businessId = biz.id;

    switch (method) {
      case 'office.snapshot':
        return { ok: true, result: runtime.snapshot() };
      case 'pty.spawn': {
        const hiveIn = params.hive && typeof params.hive === 'object'
          ? params.hive as Record<string, unknown>
          : null;
        const provider = (hiveIn?.provider ?? params.provider) as AgentProvider | undefined;
        const r = await runtime.spawn({
          id: String(params.id ?? ''),
          cwd: String(params.cwd ?? runtime.home),
          command: typeof params.command === 'string' ? params.command : undefined,
          args: Array.isArray(params.args) ? params.args.map(String) : undefined,
          provider,
          cols: typeof params.cols === 'number' ? params.cols : undefined,
          rows: typeof params.rows === 'number' ? params.rows : undefined,
          model: typeof params.model === 'string' ? params.model : undefined,
          hive: hiveIn
            ? {
                id: String(hiveIn.id ?? params.id ?? ''),
                name: String(hiveIn.name ?? params.id ?? ''),
                cwd: String(hiveIn.cwd ?? params.cwd ?? runtime.home),
                provider: provider as CloudSpawnOptions['provider'],
                isGod: !!hiveIn.isGod,
                role: typeof hiveIn.role === 'string' ? hiveIn.role : undefined
              }
            : undefined
        });
        return r.ok ? { ok: true, result: r } : { ok: false, error: r.error };
      }
      case 'pty.write': {
        const r = runtime.writePty(String(params.id ?? ''), String(params.data ?? ''));
        return r.ok ? { ok: true } : { ok: false, error: r.error };
      }
      case 'pty.resize': {
        const r = runtime.resizePty(
          String(params.id ?? ''),
          Number(params.cols ?? 80),
          Number(params.rows ?? 24)
        );
        return r.ok ? { ok: true } : { ok: false, error: 'resize failed' };
      }
      case 'pty.kill': {
        const r = runtime.killPty(String(params.id ?? ''));
        return r.ok ? { ok: true } : { ok: false, error: 'kill failed' };
      }
      case 'hive.registry':
        return { ok: true, result: runtime.snapshot().registry };
      case 'hive.log': {
        try {
          return { ok: true, result: runtime.hive.registry() };
        } catch (e) {
          return { ok: false, error: e instanceof Error ? e.message : String(e) };
        }
      }
      case 'office.needsYou': {
        // Needs-you rows live in hive ask state; expose registry for catch-up.
        try {
          return { ok: true, result: runtime.snapshot().registry };
        } catch {
          return { ok: true, result: null };
        }
      }
      case 'schedules.list': {
        try {
          const cfg = runtime.snapshot().config as { missions?: unknown };
          return { ok: true, result: cfg?.missions ?? [] };
        } catch {
          return { ok: true, result: [] };
        }
      }
      case 'secrets.set': {
        const ref = String(params.ref ?? '');
        const value = String(params.value ?? '');
        if (!ref || !value) return { ok: false, error: 'ref and value required' };
        const saved = setSecret(ref, value);
        return saved.ok ? { ok: true } : { ok: false, error: saved.error };
      }
      default:
        return { ok: false, error: `unknown method: ${method}` };
    }
  }

  broadcast(channel: string, payload: unknown, businessId?: string): void {
    const msg = JSON.stringify({ type: 'event', channel, payload });
    for (const c of this.clients) {
      if (c.ws.readyState !== WebSocket.OPEN) continue;
      if (businessId && c.businessId !== businessId) continue;
      try { c.ws.send(msg); } catch { /* */ }
    }
  }

  private send(client: Client, msg: unknown): void {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    try { client.ws.send(JSON.stringify(msg)); } catch { /* */ }
  }
}
