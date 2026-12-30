/**
 * Which engines an office may offer in provider/model pickers.
 * Ready means configured enough to run: Claude account or API key,
 * Codex CLI login, or the office OpenRouter key.
 */
import { BUILD_ENGINES, AGENT_PROVIDER_PRESETS, type AgentProvider, type AgentProviderPreset } from './agentProvider';

export type EngineReadiness = Record<AgentProvider, boolean>;

/** Codex login the hive links into each agent home. Presence only; contents stay unread. */
export function codexLoginReady(authPathExists: boolean): boolean {
  return authPathExists === true;
}

/** Claude is usable when the CLI is installed and the owner is signed in,
 *  or when an API key is stored. An unreadable `auth status` does not count
 *  as ready for a picker (unknown must not unlock a switch). */
export function claudeConfigured(s: {
  installed: boolean;
  method?: 'account' | 'apiKey';
  signedIn: boolean | null;
  hasKey: boolean;
}): boolean {
  if (!s.installed) return false;
  if (s.method === 'apiKey') return s.hasKey === true;
  return s.signedIn === true;
}

/** Avatar / floor dots: same as configured, but an unreadable auth status
 *  counts as OK so we do not cry wolf (Get Mia ready already opens then). */
export function claudeReadyDot(s: {
  installed: boolean;
  method?: 'account' | 'apiKey';
  signedIn: boolean | null;
  hasKey: boolean;
}): boolean {
  if (!s.installed) return false;
  if (s.method === 'apiKey') return s.hasKey === true;
  return s.signedIn !== false;
}

/** Codex / OpenRouter need the CLI on PATH; OpenRouter also needs the office key;
 *  Codex needs the login file. Gemini is CLI-only in this build. */
export function agentEngineDots(parts: {
  claude: boolean;
  codexCli: boolean;
  codexLogin: boolean;
  openRouterKey: boolean;
  geminiCli?: boolean;
  hermesCli?: boolean;
  hermesKey?: boolean;
  opencodeCli?: boolean;
  opencodeKey?: boolean;
}): EngineReadiness {
  return {
    claude: parts.claude === true,
    codex: parts.codexCli === true && parts.codexLogin === true,
    openrouter: parts.codexCli === true && parts.openRouterKey === true,
    gemini: parts.geminiCli === true,
    hermes: parts.hermesCli === true && parts.hermesKey !== false,
    opencode: parts.opencodeCli === true && parts.opencodeKey !== false
  };
}

/** Fill every provider. Engines this build does not offer stay false. */
export function engineReadinessMap(parts: {
  claude: boolean;
  codex: boolean;
  openrouter: boolean;
  gemini?: boolean;
  hermes?: boolean;
  opencode?: boolean;
}): EngineReadiness {
  return {
    claude: parts.claude === true,
    codex: parts.codex === true,
    openrouter: parts.openrouter === true,
    gemini: parts.gemini === true,
    hermes: parts.hermes === true,
    opencode: parts.opencode === true
  };
}

/** Providers the picker may list: ready build engines, plus the one the
 *  agent already runs on so Edit never hides their current engine. */
export function selectableProviders(
  readiness: EngineReadiness | null,
  opts: { current?: AgentProvider; researchClaudeOnly?: boolean } = {}
): AgentProviderPreset[] {
  const current = opts.current;
  return AGENT_PROVIDER_PRESETS.filter((preset) => {
    if (opts.researchClaudeOnly && preset.id !== 'claude' && preset.id !== current) return false;
    const offered = BUILD_ENGINES.includes(preset.id) || preset.id === current;
    if (!offered) return false;
    if (preset.id === current) return true;
    // Until readiness loads, only the current engine is listed.
    if (!readiness) return false;
    return readiness[preset.id] === true;
  });
}

/** Build engines that are not ready, for the Settings guidance line.
 *  The current engine is omitted: it is already in use. */
export function missingProviders(readiness: EngineReadiness | null): AgentProvider[] {
  if (!readiness) return [];
  return BUILD_ENGINES.filter((id) => readiness[id] !== true);
}
