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

// Use short, unambiguous job titles on small map labels only. A custom
// employee keeps the name the director chose, including on the way to a meeting.
const shortNames = new Map([
  ['총괄 프로듀서', '총괄'],
  ['수석 게임 기획', '수석 기획'],
  ['전투·레벨 기획', '전투 기획'],
  ['경제·밸런스 기획', '밸런스'],
  ['UI·UX 디자인', 'UI·UX'],
  ['아트 디렉터', '아트'],
  ['Unity 게임 로직 개발', 'Unity 개발'],
  ['사운드·연출', '사운드'],
  ['통합·빌드', '빌드'],
  ['총괄 편집장', '편집장'],
  ['세계관 편집자', '세계관'],
]);
export function compactRoleName(role: OfficeRole) {
  return shortNames.get(role.name) ?? role.name;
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
