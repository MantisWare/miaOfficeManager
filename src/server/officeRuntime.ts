/**
 * One cloud office running inside the host process: hive, hooks, pty, and
 * the same spawn door as the desktop. Stays up with zero clients attached.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HiveManager } from '../main/hive';
import { HookServer } from '../main/hooks';
import { PtyManager } from '../main/pty';
import { ControlRegistry } from '../main/control';
import { PersistStore } from '../main/db';
import { hostEmit } from '../main/hostContext';
import { cloudSpawnAgent, type CloudSpawnOptions } from '../main/cloudSpawn';
import { getSecret, setSecret } from '../main/integrations';
import { writeConfig, readConfig } from '../main/config';
import type { AgentProvider } from '../shared/agentProvider';

export interface OfficeRuntime {
  businessId: string;
  home: string;
  hive: HiveManager;
  hooks: HookServer;
  pty: PtyManager;
  db: PersistStore;
  stop: () => void;
  snapshot: () => OfficeSnapshot;
  spawn: (opts: CloudSpawnOptions) => Promise<{ ok: boolean; error?: string }>;
  writePty: (id: string, data: string) => { ok: boolean; error?: string };
  resizePty: (id: string, cols: number, rows: number) => { ok: boolean };
  killPty: (id: string) => { ok: boolean };
}

export interface OfficeSnapshot {
  businessId: string;
  home: string;
  registry: unknown;
  scrollback: Record<string, string>;
  config: unknown;
  at: number;
}

const runtimes = new Map<string, OfficeRuntime>();

export function getOfficeRuntime(businessId: string): OfficeRuntime | undefined {
  return runtimes.get(businessId);
}

export function listOfficeRuntimes(): OfficeRuntime[] {
  return [...runtimes.values()];
}

/**
 * Open (or return) the runtime for a business. `dataDir` is the office's
 * directory on the volume (`/data/offices/<id>`). Harness home is
 * `<dataDir>/home`.
 */
export function openOfficeRuntime(businessId: string, dataDir: string): OfficeRuntime {
  const existing = runtimes.get(businessId);
  if (existing) return existing;

  const home = join(dataDir, 'home');
  mkdirSync(home, { recursive: true });
  mkdirSync(join(dataDir, 'private'), { recursive: true });

  // Register this office so secret refs and openOfficeId resolve. Note: a
  // shared process still has one harnessHome — last open wins for that field;
  // secrets are keyed by office id once officesMigrated is set.
  try {
    const marker = readOfficeMarker(dataDir);
    const displayName = marker?.name ?? businessId;
    if (!readOfficeMarker(home)) writeOfficeMarker(home, businessId, displayName);
    const prev = readConfig();
    const prior = prev.offices?.[businessId];
    writeConfig({
      harnessHome: home,
      officesMigrated: 1,
      offices: {
        ...(prev.offices ?? {}),
        [businessId]: {
          home,
          placement: 'cloud',
          cloudBusinessId: businessId,
          settings: {
            onboardingComplete: true,
            businessName: displayName,
            ...(prior?.settings ?? {})
          }
        }
      }
    });
  } catch (e) {
    console.error('[officeRuntime] writeConfig harnessHome:', e);
  }

  const hive = new HiveManager(
    () => home,
    (channel, payload) => {
      hostEmit(channel, payload, businessId);
      return true;
    }
  );
  hive.setBusinessOffice(true);

  const pty = new PtyManager();
  pty.businessId = businessId;
  const control = new ControlRegistry();
  const hooks = new HookServer(
    hive,
    () => null,
    () => readConfig(),
    control
  );
  hooks.start();

  const db = new PersistStore(join(dataDir, 'harness.db'));
  db.open();

  const runtime: OfficeRuntime = {
    businessId,
    home,
    hive,
    hooks,
    pty,
    db,
    stop: () => {
      try { hooks.stop(); } catch { /* */ }
      try { pty.killAll?.(); } catch { /* */ }
      try { db.close(); } catch { /* */ }
      runtimes.delete(businessId);
    },
    snapshot: () => ({
      businessId,
      home,
      registry: safeRegistry(hive),
      scrollback: pty.allScrollback(),
      config: readConfig(),
      at: Date.now()
    }),
    spawn: (opts) => cloudSpawnAgent(opts, {
      hive,
      hooks,
      pty,
      baseEnv: engineEnvFor(opts.provider ?? opts.hive?.provider)
    }),
    writePty: (id, data) => {
      try {
        pty.write(id, data);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    resizePty: (id, cols, rows) => {
      try {
        pty.resize(id, cols, rows);
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },
    killPty: (id) => {
      try {
        pty.kill(id);
        return { ok: true };
      } catch {
        return { ok: false };
      }
    }
  };

  runtimes.set(businessId, runtime);
  console.log(`[officeRuntime] opened ${businessId} at ${home}`);
  return runtime;
}

function safeRegistry(hive: HiveManager): unknown {
  try {
    return hive.registry();
  } catch {
    return { agents: {}, godId: 'god' };
  }
}

/** Store a BYOK key for the open office (encrypted via host secret box). */
export function storeEngineKey(ref: string, key: string): { ok: boolean; error?: string } {
  return setSecret(ref, key);
}

/** Per-spawn env from the office secret store — never process-wide env. */
function engineEnvFor(provider: AgentProvider | string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const codex = getSecret('engine:codex');
  const openrouter = getSecret('engine:openrouter');
  const gemini = getSecret('engine:gemini');
  const hermes = getSecret('engine:hermes');
  const opencode = getSecret('engine:opencode');
  if (provider === 'codex' && codex) out.OPENAI_API_KEY = codex;
  if (provider === 'openrouter' && openrouter) {
    out.OPENROUTER_API_KEY = openrouter;
    out.OPENAI_API_KEY = openrouter;
  }
  if (provider === 'gemini' && gemini) out.GEMINI_API_KEY = gemini;
  if (provider === 'hermes') {
    const key = hermes ?? openrouter ?? codex;
    if (key) {
      out.OPENROUTER_API_KEY = key;
      out.OPENAI_API_KEY = key;
    }
  }
  if (provider === 'opencode') {
    const key = opencode ?? openrouter ?? codex;
    if (key) {
      out.OPENROUTER_API_KEY = key;
      out.OPENAI_API_KEY = key;
    }
  }
  return out;
}

/** Ensure harness CLIs exist on PATH (boot check). */
export function checkHarnessBinaries(): Record<string, boolean> {
  const bins = ['codex', 'hermes', 'gemini', 'opencode'];
  const out: Record<string, boolean> = {};
  for (const b of bins) {
    out[b] = which(b);
  }
  return out;
}

function which(bin: string): boolean {
  const path = process.env.PATH ?? '';
  for (const dir of path.split(':')) {
    if (existsSync(join(dir, bin))) return true;
  }
  return false;
}

/** Persist a small office.json marker in the data dir. */
export function writeOfficeMarker(dataDir: string, businessId: string, name: string): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(
    join(dataDir, 'office.json'),
    JSON.stringify({ id: businessId, name, placement: 'cloud', at: Date.now() }, null, 2),
    'utf8'
  );
}

export function readOfficeMarker(dataDir: string): { id: string; name: string } | null {
  try {
    const raw = JSON.parse(readFileSync(join(dataDir, 'office.json'), 'utf8')) as { id?: string; name?: string };
    if (typeof raw.id === 'string' && typeof raw.name === 'string') return { id: raw.id, name: raw.name };
  } catch { /* */ }
  return null;
}
