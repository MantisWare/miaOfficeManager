/**
 * Cloud office accounts — Postgres users, sessions, and business registry.
 * Office files stay on the volume; this is the account plane only.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export interface UserRow {
  id: string;
  email: string;
  created_at: number;
}

export interface BusinessRow {
  id: string;
  owner_id: string;
  name: string;
  data_dir: string;
  created_at: number;
}

export interface SessionRow {
  token: string;
  user_id: string;
  created_at: number;
  expires_at: number;
}

export class AccountStore {
  private pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async migrate(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at BIGINT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at BIGINT NOT NULL,
          expires_at BIGINT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE TABLE IF NOT EXISTS businesses (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          data_dir TEXT NOT NULL,
          created_at BIGINT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_id);
      `);
    } finally {
      client.release();
    }
  }

  async signup(email: string, password: string): Promise<{ ok: true; user: UserRow; token: string } | { ok: false; error: string }> {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes('@') || password.length < 8) {
      return { ok: false, error: 'Email and a password of at least 8 characters are required.' };
    }
    const id = randomId();
    const now = Date.now();
    const passwordHash = hashPassword(password);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO users (id, email, password_hash, created_at) VALUES ($1, $2, $3, $4)',
        [id, normalized, passwordHash, now]
      );
      const token = await this.createSession(client, id);
      await client.query('COMMIT');
      return { ok: true, user: { id, email: normalized, created_at: now }, token };
    } catch (e) {
      await client.query('ROLLBACK');
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('unique') || msg.includes('duplicate')) {
        return { ok: false, error: 'An account with that email already exists.' };
      }
      return { ok: false, error: msg };
    } finally {
      client.release();
    }
  }

  async login(email: string, password: string): Promise<{ ok: true; user: UserRow; token: string } | { ok: false; error: string }> {
    const normalized = email.trim().toLowerCase();
    const res = await this.pool.query<{ id: string; email: string; password_hash: string; created_at: string }>(
      'SELECT id, email, password_hash, created_at FROM users WHERE email = $1',
      [normalized]
    );
    const row = res.rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      return { ok: false, error: 'Email or password is wrong.' };
    }
    const client = await this.pool.connect();
    try {
      const token = await this.createSession(client, row.id);
      return {
        ok: true,
        user: { id: row.id, email: row.email, created_at: Number(row.created_at) },
        token
      };
    } finally {
      client.release();
    }
  }

  async userForToken(token: string): Promise<UserRow | null> {
    if (!token) return null;
    const res = await this.pool.query<{ id: string; email: string; created_at: string; expires_at: string }>(
      `SELECT u.id, u.email, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = $1`,
      [token]
    );
    const row = res.rows[0];
    if (!row) return null;
    if (Number(row.expires_at) < Date.now()) {
      await this.pool.query('DELETE FROM sessions WHERE token = $1', [token]);
      return null;
    }
    return { id: row.id, email: row.email, created_at: Number(row.created_at) };
  }

  async createBusiness(ownerId: string, name: string, dataDir: string): Promise<BusinessRow> {
    const id = randomId();
    const now = Date.now();
    // data_dir always includes the id so the volume path is known before insert.
    const dir = dataDir.includes(id) ? dataDir : `${dataDir.replace(/\/$/, '')}/${id}`;
    await this.pool.query(
      'INSERT INTO businesses (id, owner_id, name, data_dir, created_at) VALUES ($1, $2, $3, $4, $5)',
      [id, ownerId, name.trim(), dir, now]
    );
    return { id, owner_id: ownerId, name: name.trim(), data_dir: dir, created_at: now };
  }

  async listBusinesses(ownerId: string): Promise<BusinessRow[]> {
    const res = await this.pool.query<{ id: string; owner_id: string; name: string; data_dir: string; created_at: string }>(
      'SELECT id, owner_id, name, data_dir, created_at FROM businesses WHERE owner_id = $1 ORDER BY created_at',
      [ownerId]
    );
    return res.rows.map(mapBusiness);
  }

  /** Every business on this host (for reopen-on-boot). */
  async listAllBusinesses(): Promise<BusinessRow[]> {
    const res = await this.pool.query<{ id: string; owner_id: string; name: string; data_dir: string; created_at: string }>(
      'SELECT id, owner_id, name, data_dir, created_at FROM businesses ORDER BY created_at'
    );
    return res.rows.map(mapBusiness);
  }

  async businessForOwner(ownerId: string, businessId: string): Promise<BusinessRow | null> {
    const res = await this.pool.query<{ id: string; owner_id: string; name: string; data_dir: string; created_at: string }>(
      'SELECT id, owner_id, name, data_dir, created_at FROM businesses WHERE id = $1 AND owner_id = $2',
      [businessId, ownerId]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      owner_id: r.owner_id,
      name: r.name,
      data_dir: r.data_dir,
      created_at: Number(r.created_at)
    };
  }

  private async createSession(client: PoolClient, userId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    const expires = now + 30 * 24 * 60 * 60 * 1000;
    await client.query(
      'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)',
      [token, userId, now, expires]
    );
    return token;
  }
}

function mapBusiness(r: { id: string; owner_id: string; name: string; data_dir: string; created_at: string }): BusinessRow {
  return {
    id: r.id,
    owner_id: r.owner_id,
    name: r.name,
    data_dir: r.data_dir,
    created_at: Number(r.created_at)
  };
}

function randomId(): string {
  return randomBytes(16).toString('hex');
}

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize('NFC'), salt, 32, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  const actual = scryptSync(password.normalize('NFC'), salt, expected.length, SCRYPT);
  return timingSafeEqual(expected, actual);
}

/** Stable fingerprint for logs (never the raw token). */
export function tokenFingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 12);
}
