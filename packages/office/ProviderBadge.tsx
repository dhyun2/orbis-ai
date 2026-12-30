import { createContext, useContext } from 'react';
import type { AgentConfig } from '@studio/contracts';
import type { OfficeRole } from './model.ts';
import './provider.css';

type Agent = Pick<AgentConfig, 'provider' | 'model'>;
type Scope = { projectId: string; agents: ReadonlyMap<string, ReadonlyMap<string, Agent>> };
export const ProviderScope = createContext<Scope | null>(null);

export function useProvider(projectId: string | undefined, role: OfficeRole) {
  const scope = useContext(ProviderScope);
  const live = scope?.agents.get(projectId ?? scope.projectId)?.get(role.id);
  return live ?? { provider: role.provider ?? 'codex', model: role.model ?? '' };
}
export function providerName(provider: Agent['provider']) {
  return provider === 'claude' ? 'Claude' : 'Codex';
}

export function ProviderBadge({
  role,
  projectId,
  config,
}: {
  role: OfficeRole;
  projectId?: string;
  config?: Agent;
}) {
  const current = useProvider(projectId, role);
  const { provider, model } = config ?? current;
  const name = providerName(provider);
  if (role.id === 'director') return null;
  return (
    <span
      className="agent-badge"
      data-provider={provider}
      aria-hidden="true"
      title={name + ' · ' + (model || '기본 모델')}
    >
      {name}
    </span>
  );
}
