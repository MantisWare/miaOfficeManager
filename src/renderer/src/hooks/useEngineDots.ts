/**
 * Cached map of which engines are in working order for avatar / floor dots.
 * Polls main every 30s and after engine-setup changes.
 */
import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AgentProvider } from '@shared/agentProvider';
import type { EngineReadiness } from '@shared/providerReadiness';

const POLL_MS = 30_000;

const EngineDotsContext = createContext<EngineReadiness | null>(null);

export function EngineDotsProvider({ children }: { children: ReactNode }) {
  const [dots, setDots] = useState<EngineReadiness | null>(null);
  useEffect(() => {
    let alive = true;
    const load = (): void => {
      void window.cth.enginesDots?.()
        .then((r) => { if (alive) setDots(r); })
        .catch(() => { if (alive) setDots(null); });
    };
    load();
    const id = window.setInterval(load, POLL_MS);
    const off = window.cth.onEngineSetupChanged?.(() => { load(); });
    return () => {
      alive = false;
      window.clearInterval(id);
      off?.();
    };
  }, []);
  return createElement(EngineDotsContext.Provider, { value: dots }, children);
}

/** Full map for floor desks that need many lookups in one render. */
export function useEngineDotsMap(): EngineReadiness | null {
  return useContext(EngineDotsContext);
}

/** Whether this provider's engine is OK for a status dot; null while unknown. */
export function engineOkFromMap(dots: EngineReadiness | null, provider: AgentProvider | undefined): boolean | null {
  if (!dots) return null;
  return dots[provider ?? 'claude'] === true;
}

/** Whether this provider's engine is OK for a status dot; null while unknown. */
export function useEngineDot(provider: AgentProvider | undefined): boolean | null {
  const dots = useEngineDotsMap();
  return useMemo(() => engineOkFromMap(dots, provider), [dots, provider]);
}
