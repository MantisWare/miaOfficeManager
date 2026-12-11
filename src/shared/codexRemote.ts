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

/** Global options must precede `resume`, so prepend the endpoint in all cases.
 *  `--add-dir` stays off this command: a remote TUI refuses it. */
export function withCodexRemoteArgs(args: string[], endpoint: string): string[] {
  const local = withoutCodexAddDir(args);
  if (local.includes('--remote')) return local;
  return ['--remote', endpoint, ...local];
}
