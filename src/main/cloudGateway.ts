/**
 * Desktop gateway for a cloud business — holds the session token and forwards
 * IPC-shaped calls over HTTPS + WebSocket to the office host.
 */
import { safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';
import { hostUserDataPath } from './hostContext';
import type { CloudBusinessStub } from '../shared/cloudPlacement';

const TOKEN_FILE = 'cloud-session.json';

interface StoredSession {
  origin: string;
  tokenCipher: string;
  email?: string;
}

type RpcResult = { ok: boolean; result?: unknown; error?: string };

export class CloudGateway {
  private ws: WebSocket | null = null;
  private origin = '';
  private token = '';
  private businessId: string | null = null;
  private pending = new Map<string, (r: RpcResult) => void>();
  private rpcSeq = 0;
  private listeners = new Set<(channel: string, payload: unknown) => void>();

  onEvent(fn: (channel: string, payload: unknown) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  currentBusinessId(): string | null {
    return this.businessId;
  }

  async signup(origin: string, email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const res = await fetchJson(origin, '/api/signup', { email, password });
    if (!res.ok || !res.token) return { ok: false, error: String(res.error ?? 'signup failed') };
    this.persistSession(origin, String(res.token), email);
    return { ok: true };
  }

  async login(origin: string, email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const res = await fetchJson(origin, '/api/login', { email, password });
    if (!res.ok || !res.token) return { ok: false, error: String(res.error ?? 'login failed') };
    this.persistSession(origin, String(res.token), email);
    return { ok: true };
  }

  loadStoredSession(): { origin: string; email?: string } | null {
    const stored = readSession();
    if (!stored) return null;
    try {
      this.token = safeStorage.decryptString(Buffer.from(stored.tokenCipher, 'base64'));
      this.origin = stored.origin;
      return { origin: stored.origin, email: stored.email };
    } catch {
      return null;
    }
  }

  async createBusiness(input: {
    name: string;
    engine: string;
    apiKey: string;
  }): Promise<{ ok: true; stub: CloudBusinessStub } | { ok: false; error: string }> {
    if (!this.token || !this.origin) return { ok: false, error: 'Not signed in to the cloud host.' };
    const res = await fetchJson(this.origin, '/api/businesses', input, this.token);
    if (!res.ok || !res.business) return { ok: false, error: String(res.error ?? 'create failed') };
    const biz = res.business as { id: string; name: string };
    const stub: CloudBusinessStub = {
      placement: 'cloud',
      origin: this.origin,
      businessId: biz.id,
      name: biz.name,
      hasSession: true
    };
    return { ok: true, stub };
  }

  async connectBusiness(businessId: string): Promise<{ ok: boolean; snapshot?: unknown; error?: string }> {
    if (!this.token || !this.origin) return { ok: false, error: 'Not signed in.' };
    await this.ensureWs();
    this.businessId = businessId;
    return new Promise((resolve) => {
      const onSnap = (raw: string): void => {
        try {
          const msg = JSON.parse(raw) as { type?: string; snapshot?: unknown; error?: string };
          if (msg.type === 'snapshot') {
            this.ws?.off('message', onSnap);
            resolve({ ok: true, snapshot: msg.snapshot });
          } else if (msg.type === 'error') {
            this.ws?.off('message', onSnap);
            resolve({ ok: false, error: msg.error });
          }
        } catch { /* */ }
      };
      this.ws?.on('message', onSnap);
      this.ws?.send(JSON.stringify({ type: 'subscribe', params: { businessId } }));
      setTimeout(() => {
        this.ws?.off('message', onSnap);
        resolve({ ok: false, error: 'Timed out waiting for office snapshot.' });
      }, 15000);
    });
  }

  async rpc(method: string, params: Record<string, unknown> = {}): Promise<RpcResult> {
    await this.ensureWs();
    const id = `rpc-${++this.rpcSeq}`;
    const businessId = params.businessId ?? this.businessId;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.ws?.send(JSON.stringify({
        type: 'rpc',
        id,
        method,
        params: { ...params, businessId }
      }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          resolve({ ok: false, error: 'rpc timeout' });
        }
      }, 60000);
    });
  }

  disconnect(): void {
    try { this.ws?.close(); } catch { /* */ }
    this.ws = null;
    this.businessId = null;
  }

  private persistSession(origin: string, token: string, email?: string): void {
    this.origin = origin.replace(/\/$/, '');
    this.token = token;
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Cannot store the cloud session on this computer.');
    }
    const dir = hostUserDataPath();
    mkdirSync(dir, { recursive: true });
    const stored: StoredSession = {
      origin: this.origin,
      tokenCipher: safeStorage.encryptString(token).toString('base64'),
      email
    };
    writeFileSync(join(dir, TOKEN_FILE), JSON.stringify(stored), { mode: 0o600 });
  }

  private async ensureWs(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) return;
    if (!this.origin || !this.token) throw new Error('Not signed in.');
    const url = this.origin.replace(/^http/, 'ws') + `/ws?token=${encodeURIComponent(this.token)}`;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.on('open', () => {
        this.ws = ws;
        resolve();
      });
      ws.on('error', (e) => reject(e));
      ws.on('message', (data) => this.onWsMessage(data.toString()));
      ws.on('close', () => {
        this.ws = null;
      });
    });
  }

  private onWsMessage(raw: string): void {
    let msg: {
      type?: string;
      id?: string;
      ok?: boolean;
      result?: unknown;
      error?: string;
      channel?: string;
      payload?: unknown;
    };
    try {
      msg = JSON.parse(raw) as typeof msg;
    } catch {
      return;
    }
    if (msg.type === 'rpcResult' && msg.id && this.pending.has(msg.id)) {
      const done = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      done({ ok: !!msg.ok, result: msg.result, error: msg.error });
      return;
    }
    if (msg.type === 'event' && typeof msg.channel === 'string') {
      for (const fn of this.listeners) {
        try { fn(msg.channel, msg.payload); } catch { /* */ }
      }
    }
  }
}

function readSession(): StoredSession | null {
  const p = join(hostUserDataPath(), TOKEN_FILE);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as StoredSession;
  } catch {
    return null;
  }
}

async function fetchJson(
  origin: string,
  path: string,
  body?: unknown,
  token?: string
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${origin.replace(/\/$/, '')}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return (await res.json()) as Record<string, unknown>;
}

export const cloudGateway = new CloudGateway();
