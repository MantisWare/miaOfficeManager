import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { agentDesktopOn } from '@shared/desktopAccess';
import { useHarnessConfig } from '@/hooks/useHarnessConfig';
import { useStore } from '@/store/store';
import { Toggle } from '../triggers/ui';

/** The desktop and internet switch. The job's template is the default until
 *  the owner chooses. A running person picks the change up after a restart. */
export const DesktopAccessSwitch = ({ agentId, name }: { agentId: string; name: string }) => {
  const { t } = useTranslation();
  const config = useHarnessConfig();
  const agent = useStore((s) => s.agents.find((a) => a.id === agentId) ?? s.archivedAgents.find((a) => a.id === agentId));
  const [busy, setBusy] = useState(false);
  const on = agentDesktopOn(config?.agentCapabilities?.[agentId]?.desktop, {
    id: agentId,
    sourceCard: agent?.sourceCard,
    character: agent?.character
  });

  const toggle = (): void => {
    setBusy(true);
    void window.cth.desktopSet(agentId, on !== true).then((res) => {
      if (res?.ok !== true) return;
      const store = useStore.getState();
      if (res.restartNeeded && agent?.ptyId) store.setPendingRestart(agentId, { at: Date.now(), reason: 'desktop' });
      else if (store.pendingRestart[agentId]?.reason === 'desktop') store.setPendingRestart(agentId, undefined);
    }).catch(() => {}).finally(() => setBusy(false));
  };

  return (
    <Toggle
      on={on}
      disabled={busy}
      onClick={toggle}
      label={t('capabilities.desktopSwitch', { name })}
    />
  );
};
