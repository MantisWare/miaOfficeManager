/**
 * Who in the office may use the internet (issue #230,
 * docs/designs/research-agent-privacy.md): Research, and any person whose
 * desktop is on (shared/desktopAccess.ts). Two layers hold everyone else:
 *
 *   - the app's own PreToolUse hook refuses WebFetch and WebSearch to everyone
 *     but Research, Mia included; this works on every platform and every
 *     engine whose bridge posts PreToolUse;
 *   - Claude Code's sandbox refuses every host to the shell (curl, python,
 *     node) of every team member but Research, through `sandbox.network` with
 *     an empty `allowedDomains` and `strictAllowlist` (verified live on
 *     2.1.296: an empty strict list refuses every host; it never covers
 *     WebFetch). Mia included (owner, D9.1): his commands stay in the
 *     sandbox. In every office, whatever its pack (owner, ship 2 D16). Windows has
 *     no sandbox yet (#187).
 *
 * Pure: no fs, no electron, so the hook, the spawn and the tests share it.
 */

import { REFUSAL_WEB_TOOL, REFUSAL_WEB_TOOL_OFF } from './research';

/** The reason when the office settings cannot be read: the gate fails closed. */
export const WEB_SETTINGS_UNREADABLE = 'The app could not read the office settings, so web pages and searches are refused for now. Try again shortly.';

/** The web tools the hook gates. `web_search` is Codex's name for the same search. */
export const WEB_TOOLS: ReadonlySet<string> = new Set(['WebFetch', 'WebSearch', 'web_search']);

/**
 * The hook's decision for one tool call. Tools other than WebFetch and
 * WebSearch pass. Research passes. A person with a desktop passes, because
 * the desktop and the internet are the same switch. Everyone else, Mia
 * included while her desktop is off, is refused, with a reason that says
 * how to ask Research or that it is off.
 */
export function webAccess(isResearch: boolean, researchOn: boolean, tool: string, hasDesktop = false): { ok: true } | { ok: false; reason: string } {
  if (!WEB_TOOLS.has(tool) || isResearch || hasDesktop) return { ok: true };
  return { ok: false, reason: researchOn ? REFUSAL_WEB_TOOL : REFUSAL_WEB_TOOL_OFF };
}

/** Claude Code's `sandbox.network`. */
export interface SandboxNetwork { allowedDomains: string[]; strictAllowlist: true }

/** The shell network settings for a person without a desktop. An empty strict
 *  list refuses every host (verified live). Research's spawn sets none, and so
 *  does a person whose desktop is on. */
export function sandboxNetwork(): SandboxNetwork {
  return { allowedDomains: [], strictAllowlist: true };
}
