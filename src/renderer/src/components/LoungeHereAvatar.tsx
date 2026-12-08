/** Lounge "Here now" row avatar with the engine readiness dot. */
import type { Agent } from '@/store/store';
import { PersonAvatar } from '@/scene/office/props';
import { useEngineDot } from '@/hooks/useEngineDots';

export function LoungeHereAvatar({ agent }: { agent: Agent }) {
  const engineOk = useEngineDot(agent.provider);
  return <PersonAvatar who={agent} size={28} engineOk={engineOk} />;
}
