import { useEffect, useMemo, useState } from 'react';
import type { AgentDefinitionV2 } from '@shared/agentDefinition';
import { agentSetupGaps, packCardForAgent, type SetupGap } from '@shared/agentSetupGaps';
import { SHOW_MAILBOXES, SHOW_WHATSAPP } from '@shared/buildFeatures';
import { useHarnessConfig } from '@/hooks/useHarnessConfig';
import type { Agent } from '@/store/store';

interface PackMaps {
  cardsById: Map<string, AgentDefinitionV2>;
  allCards: Map<string, AgentDefinitionV2>;
}

let packMaps: Promise<PackMaps> | null = null;

function loadPackMaps(): Promise<PackMaps> {
  if (!packMaps) {
    packMaps = Promise.all([window.cth.packsList(), window.cth.getConfig()])
      .then(([res, config]) => {
        const type = (config as { businessType?: string }).businessType;
        const pack = res.packs.find((p) => p.pack.businessType === type)?.pack ?? res.core;
        const allCards = new Map<string, AgentDefinitionV2>();
        for (const p of [...res.packs.map((x) => x.pack), res.core]) {
          for (const a of p?.agents ?? []) allCards.set(`${p!.businessType}/${a.id}`, a);
        }
        return {
          cardsById: new Map((pack?.agents ?? []).map((a) => [a.id, a])),
          allCards
        };
      })
      .catch(() => {
        packMaps = null;
        return { cardsById: new Map(), allCards: new Map() };
      });
  }
  return packMaps;
}

/**
 * Per-agent Access setup gaps for the office floor badge.
 * Pack cards load once (same shape as Profile); config updates recompute live.
 */
export function useAgentSetupGaps(agents: Agent[]): Record<string, SetupGap[]> {
  const config = useHarnessConfig();
  const [maps, setMaps] = useState<PackMaps | null>(null);

  useEffect(() => {
    let alive = true;
    void loadPackMaps().then((m) => { if (alive) setMaps(m); });
    return () => { alive = false; };
  }, []);

  return useMemo(() => {
    const out: Record<string, SetupGap[]> = {};
    if (!maps || !config) return out;
    const presentIds = new Set(agents.filter((a) => !a.archived).map((a) => a.id));
    const present = (id: string) => presentIds.has(id);
    for (const a of agents) {
      const card = packCardForAgent(a, maps.cardsById, maps.allCards);
      out[a.id] = agentSetupGaps(config, a.id, {
        connections: card?.connections,
        present,
        showMailboxes: SHOW_MAILBOXES,
        showWhatsApp: SHOW_WHATSAPP
      });
    }
    return out;
  }, [agents, config, maps]);
}
