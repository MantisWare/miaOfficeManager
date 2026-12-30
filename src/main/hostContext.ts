/**
 * Host context — the composition root for desktop (Electron) and the cloud
 * office host (Node without Electron). Modules that today call
 * `app.getPath('userData')`, `safeStorage`, or `webContents.send` read those
 * through this context so the same hive / spawn / hooks code boots on the
 * server.
 *
 * Desktop sets the context at process start. The server sets it before any
 * office opens. Tests may set a temp directory.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Emit a channel to connected clients (Electron windows or WebSocket).
 *  `businessId` scopes server fan-out so one office never sees another's events. */
export type HostEmit = (channel: string, payload: unknown, businessId?: string) => void;

/** Encrypt / decrypt secrets at rest. Fail closed when unavailable. */
export interface SecretBox {
  isAvailable(): boolean;
  encrypt(plaintext: string): string;
  decrypt(cipherBase64: string): string;
}

export interface HostContext {
  /** App data root: Electron userData, or `/data` on the server. */
  userDataPath: string;
  /** Secret encryption for integration / mailbox / BYOK keys. */
  secretBox: SecretBox;
  /**
   * Push an IPC-shaped event to clients. Desktop routes to WebContents;
   * the server fans out over the office WebSocket. No-op when nobody is listening.
   */
  emit: HostEmit;
  /** Desktop may show an OS notification; the server never does (no client). */
  notify?: (title: string, body: string) => void;
  /** 'electron' | 'server' | 'test' — used for cloud-only policy gates. */
  kind: 'electron' | 'server' | 'test';
}

let current: HostContext | null = null;

/** Install the host for this process. Call once at boot. */
export function setHostContext(ctx: HostContext): void {
  current = ctx;
}

/** The active host. Throws if nothing has been set (caller forgot to boot). */
export function getHostContext(): HostContext {
  if (!current) {
    throw new Error('Host context is not set. Call setHostContext before using the office.');
  }
  return current;
}

/** True when a host has been installed. */
export function hasHostContext(): boolean {
  return current !== null;
}

/** App data directory from the host, with a safe fallback for early imports. */
export function hostUserDataPath(): string {
  if (current) return current.userDataPath;
  // Early import before setHostContext (rare): prefer Electron if present.
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require('electron') as typeof import('electron');
    if (app?.getPath) return app.getPath('userData');
  } catch { /* not electron */ }
  return join(homedir(), '.miaofficemanager');
}

/** Emit through the host, or drop when none is listening. */
export function hostEmit(channel: string, payload: unknown, businessId?: string): void {
  if (!current) return;
  try { current.emit(channel, payload, businessId); } catch { /* client gone */ }
}

/**
 * AES-256-GCM secret box keyed by a 32-byte hex ENCRYPTION_KEY (or any
 * string hashed to 32 bytes). Used on the server and in tests. Matches the
 * backup archive idea: sealed at rest, fail closed without a key.
 */
export function createAesSecretBox(encryptionKey: string): SecretBox {
  const key = keyMaterial(encryptionKey);
  return {
    isAvailable: () => key !== null,
    encrypt(plaintext: string): string {
      if (!key) throw new Error('ENCRYPTION_KEY is not set');
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      // iv.tag.data — all base64, joined so decrypt can split them.
      return [iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join('.');
    },
    decrypt(cipherBase64: string): string {
      if (!key) throw new Error('ENCRYPTION_KEY is not set');
      const [ivB64, tagB64, dataB64] = cipherBase64.split('.');
      if (!ivB64 || !tagB64 || !dataB64) throw new Error('bad cipher');
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(dataB64, 'base64')),
        decipher.final()
      ]).toString('utf8');
    }
  };
}

function keyMaterial(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return Buffer.from(trimmed, 'hex');
  return createHash('sha256').update(trimmed, 'utf8').digest();
}

/** Electron secret box wrapping safeStorage. */
export function createElectronSecretBox(
  safeStorage: {
    isEncryptionAvailable: () => boolean;
    encryptString: (s: string) => Buffer;
    decryptString: (b: Buffer) => string;
  }
): SecretBox {
  return {
    isAvailable: () => {
      try { return safeStorage.isEncryptionAvailable(); } catch { return false; }
    },
    encrypt(plaintext: string): string {
      return safeStorage.encryptString(plaintext).toString('base64');
    },
    decrypt(cipherBase64: string): string {
      return safeStorage.decryptString(Buffer.from(cipherBase64, 'base64'));
    }
  };
}

/** Build the Electron host. Call from main process boot. */
export function createElectronHost(opts: {
  userDataPath: string;
  safeStorage: {
    isEncryptionAvailable: () => boolean;
    encryptString: (s: string) => Buffer;
    decryptString: (b: Buffer) => string;
  };
  emit: HostEmit;
  notify?: (title: string, body: string) => void;
}): HostContext {
  return {
    kind: 'electron',
    userDataPath: opts.userDataPath,
    secretBox: createElectronSecretBox(opts.safeStorage),
    emit: opts.emit,
    notify: opts.notify
  };
}

/** Build the server host. Call from the cloud office entry. */
export function createServerHost(opts: {
  userDataPath: string;
  encryptionKey: string;
  emit?: HostEmit;
}): HostContext {
  return {
    kind: 'server',
    userDataPath: opts.userDataPath,
    secretBox: createAesSecretBox(opts.encryptionKey),
    emit: opts.emit ?? (() => { /* no clients yet */ })
  };
}
