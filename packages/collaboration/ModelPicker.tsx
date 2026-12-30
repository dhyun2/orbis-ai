import type { AgentConfig, Effort, ModelChoice, Message, Role, Room } from '@studio/contracts';
type Override = (AgentConfig & { manual?: boolean }) | null;
type Member = {
  role: Role;
  config: AgentConfig;
  inherited: boolean;
  manual: boolean;
  options: ModelChoice[];
  levels: Effort[];
  invalid: boolean;
};

import { useMemo, useState } from 'react';
import './model-picker.css';

const claude: ModelChoice[] = [
  { id: 'sonnet', name: 'Sonnet' },
  { id: 'opus', name: 'Opus' },
  { id: 'haiku', name: 'Haiku' },
];
const strengths = { low: '낮음', medium: '보통', high: '높음', xhigh: '매우 높음' };
const validId = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;
const efforts = Object.keys(strengths) as (keyof typeof strengths)[];
const effortsFor = (entry?: ModelChoice): Effort[] =>
  efforts.filter((value) => !entry?.efforts || entry.efforts.includes(value));

export function ReplyModel({ message }: { message: Message }) {
  if (!message.provider && !message.model) return null;
  const label = [
    message.provider === 'claude' ? 'Claude' : 'Codex',
    message.model || '기본 모델',
    message.effort && strengths[message.effort],
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="reply-model" title={label}>
      {label}
    </span>
  );
}

// A missing draft inherits the saved room override. An explicit null asks
// the engine to forget it and follow the employee's profile from now on.
export function useRoomModels(
  p: { roles: Role[]; models: ModelChoice[] },
  room: Room | null | undefined,
  speakers: string[],
) {
  const [changes, setChanges] = useState<Record<string, Override>>({});
  const overrides = room?.models;
  const members = useMemo(() => {
    const members: Member[] = [];
    for (const id of speakers) {
      const role = p.roles.find((r) => r.id === id);
      if (!role) continue;
      const saved = overrides && Object.hasOwn(overrides, id) ? overrides[id] : null;
      const setting: Override = Object.hasOwn(changes, id) ? changes[id] : saved;
      const { provider = 'codex', model = '', effort = '' } = setting || role;
      const options = provider === 'claude' ? claude : p.models || [];
      const entry = options.find((option) => option.id === model);
      const manual = !!setting && (setting.manual || (!!model && !entry));
      const levels = effortsFor(entry);
      const invalid =
        (manual && !validId.test(model)) ||
        (provider === 'codex' && !!effort && !levels.includes(effort));
      const config: AgentConfig = { provider, model, effort: provider === 'claude' ? '' : effort };
      members.push({ role, config, inherited: !setting, manual, options, levels, invalid });
    }
    return members;
  }, [changes, speakers, overrides, p.roles, p.models]);
  function update(id: string, value: Override) {
    setChanges((prev) => ({ ...prev, [id]: value }));
  }
  function submitted() {
    setChanges((prev) => {
      const rest = { ...prev };
      for (const id of speakers) delete rest[id];
      return rest;
    });
  }
  const models = Object.fromEntries(
    members.map(({ role, config, inherited }) => [role.id, inherited ? null : config]),
  );
  return { members, update, submitted, models, invalid: members.find((m) => m.invalid) };
}

export function ModelPicker({
  selection,
  disabled,
}: {
  selection: ReturnType<typeof useRoomModels>;
  disabled?: boolean;
}) {
  const [selected, choose] = useState('');
  const { members, update, invalid } = selection;
  const member = members.find((m) => m.role.id === selected) || members[0];
  if (!member) return null;
  const { role, config, options, levels, inherited, manual } = member;
  const { provider, model, effort } = config;
  const set = (value: Override) => update(role.id, value);
  const setModel = (id: string) => {
    if (id === '@default') return set(null);
    if (id === '@custom') return set({ provider, model: '', effort: '', manual: true });
    const supported = effortsFor(options.find((option) => option.id === id));
    set({ provider, model: id, effort: supported.includes(effort) ? effort : '' });
  };
  return (
    <fieldset className="talk-models" disabled={disabled} aria-label="이 대화의 모델 설정">
      <div className="talk-model-row">
        {members.length > 1 && (
          <select
            className="talk-person"
            aria-label="모델을 설정할 직원"
            value={role.id}
            title="직원마다 따로 선택할 수 있어요"
            onChange={(e) => choose(e.target.value)}
          >
            {members.map((m) => (
              <option key={m.role.id} value={m.role.id}>
                {m.role.name} ·{' '}
                {m.config.model || (m.config.provider === 'claude' ? 'Claude' : 'Codex')}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="대화 실행기"
          value={provider}
          onChange={(e) =>
            set({ provider: e.target.value === 'claude' ? 'claude' : 'codex', model: '', effort: '' })
          }
        >
          <option value="codex">Codex</option>
          <option value="claude">Claude</option>
        </select>
        <select
          className="talk-model"
          aria-label="대화 모델"
          title={role.name + ' · ' + (model || '기본 모델') + ' · 전송하면 이 방에 적용'}
          value={inherited ? '@default' : manual ? '@custom' : model}
          onChange={(e) => setModel(e.target.value)}
        >
          <option value="@default">직원 기본{role.model ? ' · ' + role.model : ' 모델'}</option>
          <option value="">실행기 기본</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name || option.id}
            </option>
          ))}
          <option value="@custom">직접 입력</option>
        </select>
        {provider === 'codex' && (
          <select
            aria-label="대화 추론 강도"
            title="추론 강도"
            value={effort}
            onChange={(e) =>
              set({ ...config, manual, effort: levels.find((l) => l === e.target.value) ?? '' })
            }
          >
            <option value="">추론 기본</option>
            {effort && !levels.includes(effort) && (
              <option disabled value={effort}>
                강도 재선택
              </option>
            )}
            {levels.map((level) => (
              <option key={level} value={level}>
                {level && strengths[level]}
              </option>
            ))}
          </select>
        )}
      </div>
      {manual && (
        <input
          type="text"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          aria-label="대화 모델 이름"
          aria-invalid={member.invalid || undefined}
          placeholder="모델 ID 직접 입력"
          maxLength={96}
          value={model}
          onChange={(e) => set({ ...config, manual: true, model: e.target.value })}
        />
      )}
      {invalid && (
        <small role="alert">
          {invalid.role.name} ·{' '}
          {invalid.manual && !validId.test(invalid.config.model)
            ? '모델 ID는 영문이나 숫자로 시작하세요. 점, 밑줄, 붙임표도 쓸 수 있어요.'
            : '이 모델에서 지원하는 추론 강도를 선택하세요.'}
        </small>
      )}
    </fieldset>
  );
}
