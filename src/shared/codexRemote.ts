import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const CODEX_REMOTE_SOCKET_RELATIVE =
  'app-server-control/app-server-control.sock';

/** macOS caps a Unix socket path at 104 bytes (`sun_path`), and Codex builds its
 *  control socket as `$CODEX_HOME/app-server-control/app-server-control.sock` —
 *  42 bytes of suffix. So the alias home itself must fit in ~61 bytes.
 *
 *  `$TMPDIR` cannot host it: macOS spells it
 *  `/var/folders/xx/<30-char-hash>/T/` (49 bytes) and the alias came out at 121
 *  — LONGER than the 118-byte real home it was introduced to shorten, so every
 *  daemon start failed with `path must be shorter than SUN_LEN`. Root the alias
 *  at a fixed short prefix instead and keep the digest to 8 hex chars: the whole
 *  socket path then lands at 60 bytes with room to spare. */
export const CODEX_REMOTE_ALIAS_ROOT = '/tmp/mdc';

/** Longest socket path the platform will accept, minus a small safety margin. */
export const CODEX_REMOTE_SOCKET_MAX = 104;

/** Keep the CODEX_HOME spelling short enough for macOS's Unix-socket limit.
 *  `tempRoot` defaults to the short fixed root; callers may override it (tests). */
export function codexRemoteAliasPath(
  realHome: string,
  agentId: string,
  tempRoot: string = CODEX_REMOTE_ALIAS_ROOT
): string {
  const digest = createHash('sha256')
    .update(`${realHome}\0${agentId}`)
    .digest('hex')
    .slice(0, 8);
  return join(tempRoot, digest);
}

/** Whether a candidate home yields a control socket the platform can bind. */
export function codexRemoteSocketFits(shortHome: string): boolean {
  return join(shortHome, CODEX_REMOTE_SOCKET_RELATIVE).length < CODEX_REMOTE_SOCKET_MAX;
}

export function codexRemoteEndpoint(shortHome: string): string {
  return `unix://${join(shortHome, CODEX_REMOTE_SOCKET_RELATIVE)}`;
}

/** Directories granted by `--add-dir` pairs. The following token is the path. */
export function codexAddDirs(args: readonly string[]): string[] {
  const roots: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] !== '--add-dir') continue;
    const dir = args[i + 1];
    i += 1;
    if (typeof dir === 'string' && dir.length > 0 && !roots.includes(dir)) roots.push(dir);
  }
  return roots;
}

function withoutCodexAddDir(args: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--add-dir') {
      i += 1;
      continue;
    }
    const arg = args[i];
    if (typeof arg === 'string') out.push(arg);
  }
  return out;
}

const PERMISSION_VALUE_FLAGS: ReadonlySet<string> = new Set([
  '-a',
  '--ask-for-approval',
  '-s',
  '--sandbox'
]);

const PERMISSION_BARE_FLAGS: ReadonlySet<string> = new Set([
  '--full-auto',
  '--approve-for-me',
  '--dangerously-bypass-approvals-and-sandbox'
]);

/** `-a`/`-s` and the full-bypass flags. Codex rejects these when `resume`
 *  targets a remote task: "Permission overrides are not supported when
 *  resuming a remote task." The resumed task keeps the policy it was
 *  started with. A fresh remote session still receives them. */
function withoutCodexPermissionOverrides(args: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (typeof arg !== 'string') continue;
    if (arg.startsWith('--ask-for-approval=') || arg.startsWith('--sandbox=')) continue;
    if (PERMISSION_VALUE_FLAGS.has(arg)) {
      const next = args[i + 1];
      if (typeof next === 'string' && !next.startsWith('-')) i += 1;
      continue;
    }
    if (PERMISSION_BARE_FLAGS.has(arg)) continue;
    out.push(arg);
  }
  return out;
}

/** Global options must precede `resume`, so prepend the endpoint in all cases.
 *  `--add-dir` stays off this command: a remote TUI refuses it. A resumed
 *  remote task also refuses permission overrides, so those come off too. */
export function withCodexRemoteArgs(args: string[], endpoint: string): string[] {
  let local = withoutCodexAddDir(args);
  if (local.includes('resume')) local = withoutCodexPermissionOverrides(local);
  if (local.includes('--remote')) return local;
  return ['--remote', endpoint, ...local];
}
