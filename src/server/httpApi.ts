/**
 * HTTPS JSON API for signup, login, business create/list, engine keys, health.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { AccountStore } from './accounts';
import {
  checkHarnessBinaries,
  openOfficeRuntime,
  storeEngineKey,
  writeOfficeMarker
} from './officeRuntime';
import { isNewBusinessEngine } from '../shared/cloudPlacement';

export function createHttpHandler(opts: {
  accounts: AccountStore;
  dataRoot: string;
}): (req: IncomingMessage, res: ServerResponse) => void {
  const { accounts, dataRoot } = opts;

  return (req, res) => {
    void handle(req, res).catch((e) => {
      console.error('[http]', e);
      json(res, 500, { ok: false, error: 'internal error' });
    });
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;

    if (req.method === 'GET' && path === '/health') {
      json(res, 200, { ok: true, harness: checkHarnessBinaries() });
      return;
    }

    if (req.method === 'POST' && path === '/api/signup') {
      const body = await readJson(req) as { email?: string; password?: string };
      const result = await accounts.signup(String(body.email ?? ''), String(body.password ?? ''));
      json(res, result.ok ? 200 : 400, result);
      return;
    }

    if (req.method === 'POST' && path === '/api/login') {
      const body = await readJson(req) as { email?: string; password?: string };
      const result = await accounts.login(String(body.email ?? ''), String(body.password ?? ''));
      json(res, result.ok ? 200 : 401, result);
      return;
    }

    const user = await authUser(req, accounts);
    if (!user && path.startsWith('/api/')) {
      json(res, 401, { ok: false, error: 'unauthorized' });
      return;
    }

    if (req.method === 'GET' && path === '/api/me' && user) {
      json(res, 200, { ok: true, user: { id: user.id, email: user.email } });
      return;
    }

    if (req.method === 'GET' && path === '/api/businesses' && user) {
      const list = await accounts.listBusinesses(user.id);
      json(res, 200, {
        ok: true,
        businesses: list.map((b) => ({
          id: b.id,
          name: b.name,
          dataDir: b.data_dir,
          createdAt: b.created_at
        }))
      });
      return;
    }

    if (req.method === 'POST' && path === '/api/businesses' && user) {
      const body = await readJson(req) as {
        name?: string;
        engine?: string;
        apiKey?: string;
        team?: unknown;
      };
      const name = String(body.name ?? '').trim();
      if (!name) {
        json(res, 400, { ok: false, error: 'Business name is required.' });
        return;
      }
      const engine = body.engine;
      if (engine !== undefined && !isNewBusinessEngine(engine)) {
        json(res, 400, { ok: false, error: 'That engine is not available for a cloud business.' });
        return;
      }
      const officesRoot = join(dataRoot, 'offices');
      const biz = await accounts.createBusiness(user.id, name, officesRoot);
      writeOfficeMarker(biz.data_dir, biz.id, name);
      const runtime = openOfficeRuntime(biz.id, biz.data_dir);
      if (typeof body.apiKey === 'string' && body.apiKey && typeof engine === 'string') {
        const ref = engineKeyRef(engine);
        const saved = storeEngineKey(ref, body.apiKey);
        if (!saved.ok) {
          json(res, 400, { ok: false, error: saved.error ?? 'Could not store API key.' });
          return;
        }
        // Keys stay in the encrypted secret store for this office — never
        // process.env (that would leak the last-created key to every tenant).
      }
      json(res, 200, {
        ok: true,
        business: { id: biz.id, name, dataDir: biz.data_dir, home: runtime.home },
        harness: checkHarnessBinaries()
      });
      return;
    }

    if (req.method === 'POST' && path === '/api/engine-key' && user) {
      const body = await readJson(req) as { businessId?: string; engine?: string; apiKey?: string };
      const biz = await accounts.businessForOwner(user.id, String(body.businessId ?? ''));
      if (!biz) {
        json(res, 404, { ok: false, error: 'business not found' });
        return;
      }
      openOfficeRuntime(biz.id, biz.data_dir);
      if (!isNewBusinessEngine(body.engine)) {
        json(res, 400, { ok: false, error: 'invalid engine' });
        return;
      }
      const saved = storeEngineKey(engineKeyRef(body.engine), String(body.apiKey ?? ''));
      json(res, saved.ok ? 200 : 400, saved.ok ? { ok: true } : { ok: false, error: saved.error });
      return;
    }

    json(res, 404, { ok: false, error: 'not found' });
  }
}

function engineKeyRef(engine: string): string {
  return `engine:${engine}`;
}

async function authUser(req: IncomingMessage, accounts: AccountStore) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  return accounts.userForToken(token);
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data)
  });
  res.end(data);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  return JSON.parse(raw) as unknown;
}
