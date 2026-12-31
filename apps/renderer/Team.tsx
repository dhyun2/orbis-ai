import type { Props, Select, ModalDetails, TeamMember } from './context.ts';
import type { Role, Task, AgentConfig, Provider, Effort, ModelChoice } from '@studio/contracts';
import type { ReactNode, ChangeEvent } from 'react';
type FieldChange = { target: { name: string; value: string } };

import { useId, useMemo, useState } from 'react';
import { randomLook, isActive as working } from '@studio/contracts';
import { placement } from './Building.tsx';
import { Avatar, LookPicker } from '@studio/office';
import {
  Armchair,
  ChevronRight,
  Save,
  Shirt,
  SlidersHorizontal,
  SquareTerminal,
  Folder,
  FolderOpen,
  MessageSquareText,
  Plus,
  RefreshCw,
  UserPlus,
  ShieldCheck,
} from 'lucide-react';
import { Status, Form } from './ui.tsx';
import { List } from './Tasks.tsx';
import { ReportSpec } from './ReportView.tsx';
import './agents.css';

const runners = { codex: 'Codex CLI', claude: 'Claude Code' };
const efforts: Record<Exclude<Effort, ''>, string> = {
  low: '낮음',
  medium: '보통',
  high: '높음',
  xhigh: '매우 높음',
};
const effortLevels = Object.keys(efforts) as Exclude<Effort, ''>[];
const claudeModels: ModelChoice[] = ['sonnet', 'opus', 'haiku'].map((id) => ({ id, name: id }));

function modelLabel({ model, effort }: { model?: string; effort?: Effort }) {
  return [model || '기본 모델', effort && '추론 ' + efforts[effort]].filter(Boolean).join(' · ');
}

// Keep a separate draft for each CLI so switching back restores the previous input.
function useAgent(role: Partial<Role> = {}) {
  const [provider, choose] = useState(role.provider || 'codex');
  const [drafts, setDrafts] = useState<
    Partial<Record<Provider, Partial<Pick<AgentConfig, 'model' | 'effort'>>>>
  >(() => ({
    [provider]: { model: role.model || '', effort: role.effort || '' },
  }));
  const { model = '', effort = '' } = drafts[provider] || {};
  const update = ({ target: { name, value } }: FieldChange) => {
    const next =
      name === 'effort'
        ? { effort: effortLevels.find((level) => level === value) ?? ('' as const) }
        : { model: value };
    setDrafts((prev) => ({ ...prev, [provider]: { ...prev[provider], ...next } }));
  };
  const config: AgentConfig = { provider, model, effort: provider === 'codex' ? effort : '' };
  return { ...config, config, choose, update };
}

function AgentFields({
  agent,
  busy,
  conn,
  claude,
  models = [],
  children,
}: Props<'busy' | 'conn' | 'claude'> & {
  agent: ReturnType<typeof useAgent>;
  models?: ModelChoice[];
  children?: ReactNode;
}) {
  const { provider, model, effort, choose, update } = agent;
  const connected = provider === 'claude' ? claude?.connected : conn?.connected;
  const modelList = useId();
  const choices = provider === 'claude' ? claudeModels : models;
  const supported = choices.find((item) => item.id === model)?.efforts;
  function selectModel(event: ChangeEvent<HTMLInputElement>) {
    const allowed = choices.find((item) => item.id === event.target.value)?.efforts;
    update(event);
    if (effort && allowed && !allowed.includes(effort)) {
      update({ target: { name: 'effort', value: '' } });
    }
  }
  return (
    <fieldset className="agent-fields" disabled={busy}>
      <legend>로컬 실행기</legend>
      <div className="agent-choices">
        {(Object.keys(runners) as (keyof typeof runners)[]).map((id) => (
          <label key={id} className={'inline agent-option ' + id}>
            <input
              type="radio"
              name="provider"
              value={id}
              checked={provider === id}
              onChange={() => choose(id)}
            />
            <span>
              {runners[id]}
              <small>{id === 'codex' ? 'ChatGPT 로그인' : '검토 전용'}</small>
            </span>
          </label>
        ))}
      </div>
      {connected === false && (
        <small className="agent-warning" role="status">
          {runners[provider]} 실행 전 로그인한 뒤 설정에서 연결을 확인하세요.
        </small>
      )}
      <details>
        <summary>
          <SlidersHorizontal /> 기본 모델 · 고급 옵션
          <span title={modelLabel(agent)}>{modelLabel(agent)}</span>
          <ChevronRight />
        </summary>
        <div className="agent-settings">
          <label>
            모델 이름
            <input
              name="model"
              list={modelList}
              value={model}
              onChange={selectModel}
              placeholder="모델 선택 또는 직접 입력"
              maxLength={96}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              pattern={String.raw`[a-zA-Z0-9][a-zA-Z0-9._\-]{0,95}`}
              onInvalid={(event) => {
                const details = event.currentTarget.closest('details');
                if (details) details.open = true;
              }}
            />
            <small className="agent-error">
              영문·숫자로 시작하고 영문, 숫자, 점(.), 밑줄(_), 하이픈(-)만 사용하세요.
            </small>
            <datalist id={modelList}>
              {choices.map((item) => (
                <option key={item.id} value={item.id} label={item.name || item.id} />
              ))}
            </datalist>
          </label>
          {provider === 'codex' ? (
            <label>
              추론 강도
              <select name="effort" value={effort} onChange={update}>
                <option value="">기본값</option>
                {effortLevels
                  .map((id) => [id, efforts[id]] as const)
                  .filter(([id]) => !supported || supported.includes(id) || effort === id)
                  .map(([id, name]) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <input name="effort" type="hidden" value="" />
          )}
        </div>
        <small>목록에서 고르거나 모델 ID를 입력하세요. 비우면 실행기 기본 모델을 사용해요.</small>
      </details>
      {children}
    </fieldset>
  );
}

function ProfileAgent({
  role,
  busy,
  act,
  conn,
  claude,
  models,
}: Props<'busy' | 'act' | 'conn' | 'claude'> & TeamMember & { models: ModelChoice[] }) {
  const agent = useAgent(role);
  const [saved, setSaved] = useState(false);
  const changed =
    agent.provider !== (role.provider || 'codex') ||
    agent.model !== (role.model || '') ||
    agent.effort !== (role.effort || '');
  return (
    <Form
      submit={() => {
        if (changed && !busy)
          act('provider', { roleId: role.id, ...agent.config }, () => setSaved(true));
      }}
    >
      <AgentFields agent={agent} busy={busy} conn={conn} claude={claude} models={models}>
        {saved && !changed && (
          <small className="agent-saved" role="status">
            실행기 설정을 저장했습니다.
          </small>
        )}
        {changed && (
          <div className="agent-save">
            <small>저장 후 다음 업무부터 적용됩니다.</small>
            <button type="submit" className="primary">
              <Save />
              설정 저장
            </button>
          </div>
        )}
      </AgentFields>
    </Form>
  );
}

export function People({ p, tasks, person }: Props<'p' | 'tasks' | 'person'>) {
  const latestByRole = useMemo(() => {
    const byRole = new Map<string, Task>();
    for (const task of tasks) {
      const previous = byRole.get(task.roleId);
      if (!previous || (!working(previous) && working(task))) byRole.set(task.roleId, task);
    }
    return byRole;
  }, [tasks]);
  return (
    <div className="people">
      {p.roles.map((r) => {
        const latest = latestByRole.get(r.id);
        return (
          <button className="box employee" key={r.id} onClick={() => person(r.id)}>
            <span className="byline">
              <Avatar id={r.id} look={r.look} size={42} />
              <span className="agent-identity">
                <b>{r.name}</b>
                <small>{placement(p, r.id)?.label}</small>
              </span>
              <ChevronRight />
            </span>
            <span className="agent-line">
              <strong className={'agent-chip ' + (r.provider || 'codex')}>
                <SquareTerminal />
                {runners[r.provider || 'codex']}
              </strong>
              <span title={modelLabel(r)}>{modelLabel(r)}</span>
            </span>
            <p>{r.description}</p>
            <div>
              {latest ? (
                <>
                  <Status task={latest} />
                  <span>{latest.title}</span>
                </>
              ) : (
                <small>배정 대기</small>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
export function Person({
  p,
  role,
  tasks,
  meetings,
  missions,
  onMission,
  onRoom,
  detail,
  chat,
  research,
  open,
  act,
  api,
  show,
  busy,
  conn,
  claude,
}: Props<
  | 'p'
  | 'tasks'
  | 'meetings'
  | 'missions'
  | 'onMission'
  | 'onRoom'
  | 'detail'
  | 'chat'
  | 'research'
  | 'open'
  | 'act'
  | 'api'
  | 'show'
  | 'busy'
  | 'conn'
  | 'claude'
> &
  TeamMember) {
  const all = tasks.filter((t) => t.roleId === role.id);
  const current = all.find(working);
  const meeting = meetings.find((m) => m.roleId === role.id);
  const lead = role.id === 'producer' && missions.find(working);
  const [folderError, setFolderError] = useState('');
  const areas = p.areas.filter((a) => a.ids.includes(role.id)).map((a) => a.path);
  function openDesk() {
    setFolderError('');
    api({ action: 'openDesk', projectId: p.id, roleId: role.id }).catch((error) => {
      setFolderError(error.message);
      show(error.message);
    });
  }
  return (
    <div className="form">
      <div className="byline">
        <Avatar id={role.id} look={role.look} size={54} />
        <span>{role.description}</span>
      </div>
      {role.persona && (
        <div className="note">
          <b>페르소나</b>
          <p>{role.persona}</p>
        </div>
      )}
      <div className="between">
        <button className="secondary" onClick={() => open('look', { id: role.id })}>
          <Shirt />
          캐릭터 꾸미기
        </button>
        <button className="link" onClick={() => open('seat', { roleId: role.id })}>
          <Armchair />
          {placement(p, role.id)?.label} · 변경
        </button>
      </div>
      {lead && (
        <div className="note">
          <b>총괄 진행 중 · {lead.title}</b>
          <p>{lead.events.at(-1)?.text}</p>
          <button className="link" onClick={() => onMission(lead.id)}>
            진행 상황 보기
          </button>
        </div>
      )}
      {meeting && (
        <div className="note">
          <b>
            {meeting.status === 'running' ? '발언 중' : '발언 대기'} · {meeting.title}
          </b>
          <p>{meeting.request}</p>
          <button className="link" onClick={() => onRoom(meeting.id.slice(5))}>
            대화 기록 보기
          </button>
        </div>
      )}
      {current && (
        <div className="note">
          <b>{current.title}</b>
          <p>{current.runs.at(-1)?.events.at(-1)?.text || '실행을 기다리는 중입니다.'}</p>
          <button className="link" onClick={() => detail(current.id)}>
            업무 기록 보기
          </button>
        </div>
      )}
      <div className="byline">
        {role.parentId ? (
          <span>상위 직군 · {p.roles.find((r) => r.id === role.parentId)?.name}</span>
        ) : (
          <button className="link" onClick={() => open('role', { parentId: role.id })}>
            <Plus />
            서브에이전트 등록
          </button>
        )}
      </div>
      {role.folder && (
        <button
          type="button"
          className="profile-folder"
          disabled={busy}
          title={role.folder.root}
          aria-label="작업 폴더 열기"
          onClick={openDesk}
        >
          <FolderOpen />
          <span>
            <strong>{role.folder.scope || '개인 폴더'}</strong>
            <small dir="ltr">{role.folder.root}</small>
          </span>
          <b>폴더 열기</b>
          <ChevronRight />
        </button>
      )}
      {folderError && (
        <div role="alert" className="issue">
          {folderError}
        </div>
      )}
      <ProfileAgent
        key={role.id}
        role={role}
        busy={busy}
        act={act}
        conn={conn}
        claude={claude}
        models={p.models}
      />
      <ReportSpec p={p} role={role} act={act} show={show} busy={busy} />
      <div className="byline">
        <button className="primary" onClick={() => chat(role.id)}>
          <MessageSquareText />
          대화
        </button>
        <button className="secondary" onClick={() => research(role.id)}>
          조사 자료
        </button>
      </div>
      {areas.length > 0 && <small>프로젝트 담당 범위 · {areas.join(' · ')}</small>}
      <small>
        {role.id === p.mapMasterId
          ? '팀과 직원 생성 · 자리 배치'
          : role.provider === 'claude' || !role.canWrite
            ? '검토 전용'
            : '파일 작성·수정 가능'}
      </small>
      <h3>업무와 보고서 {all.length}건</h3>
      {all.length ? (
        <List p={p} tasks={all} detail={detail} />
      ) : (
        <p className="muted">배정한 업무가 없습니다.</p>
      )}
    </div>
  );
}
export function Register({ act, select, busy }: Props<'act' | 'busy'> & { select: Select }) {
  const [path, set] = useState('');
  return (
    <Form
      className="form"
      submit={(d) =>
        act('register', { path: d.path, name: d.name, importRoles: !!d.importRoles }, (r) =>
          select(r.id),
        )
      }
    >
      <label>
        프로젝트 폴더
        <div className="field-row">
          <input
            name="path"
            value={path}
            onChange={(e) => set(e.target.value)}
            placeholder="/Users/me/Projects/my-app"
            required
          />
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => act('choose', {}, (r) => r.path && set(r.path))}
          >
            <FolderOpen />
            선택
          </button>
        </div>
      </label>
      <label>
        표시 이름
        <input name="name" maxLength={80} placeholder="기본값은 폴더 이름입니다" />
      </label>
      <label className="inline">
        <input type="checkbox" name="importRoles" defaultChecked />
        기존 직군 불러오기
      </label>
      <p className="note">
        신뢰하는 프로젝트의 .codex/agents/*.toml에서 직군과 지침을 읽습니다. 체크를 끄거나 파일이 없으면
        기본 팀으로 시작해요. 등록해도 원본 파일을 옮기거나 작업을 시작하지 않습니다.
      </p>
      <button className="primary" disabled={busy}>
        프로젝트 등록
      </button>
    </Form>
  );
}
export function NewRole({
  p,
  act,
  busy,
  person,
  parentId,
  seat,
  conn,
  claude,
}: Props<'p' | 'act' | 'busy' | 'person' | 'conn' | 'claude'> &
  Pick<ModalDetails, 'parentId' | 'seat'>) {
  const [look, setLook] = useState(() => randomLook(p.roles));
  const [parent, setParent] = useState(parentId || '');
  const parentRole = p.roles.find((r) => r.id === parent);
  const agent = useAgent();
  const [allowWrite, setAllowWrite] = useState(false);
  const canEdit = agent.provider === 'codex' && (!parentRole || !!parentRole.canWrite);
  return (
    <Form
      className="form"
      submit={(d) =>
        act(
          'role',
          {
            ...agent.config,
            name: d.name,
            description: d.description,
            parentId: parent,
            instructions: d.instructions,
            look,
            seat,
            canWrite: !!d.canWrite,
          },
          (r) => person(r.id),
        )
      }
    >
      {seat && (
        <b>
          {p.floors.find((f) => f.id === seat.floorId)?.name} · {seat.index + 1}번에 배치
        </b>
      )}
      <LookPicker look={look} onChange={setLook} roles={p.roles} />
      <label>
        상위 직군
        <select value={parent} name="parentId" onChange={(e) => setParent(e.target.value)}>
          <option value="">독립 직군으로 등록</option>
          {p.roles
            .filter((r) => !r.parentId)
            .map((r) => (
              <option value={r.id} key={r.id}>
                {r.name}
              </option>
            ))}
        </select>
      </label>
      {parent && (
        <small>
          상위 직군의 대화 기록과 다른 팀의 보고서를 상속하지 않습니다. 독립적으로 판단할 관점을 적어
          주세요.
        </small>
      )}
      <label>
        직원 이름
        <input name="name" placeholder="예시 · 출시 매니저" maxLength={40} required />
      </label>
      <label>
        담당 업무
        <input
          name="description"
          placeholder="출시 일정과 스토어 자료를 검토합니다."
          maxLength={300}
          required
        />
      </label>
      <label>
        역할 지침
        <textarea
          name="instructions"
          placeholder="담당 범위, 확인할 자료, 보고서에 담을 내용을 적으세요."
          maxLength={5000}
          rows={5}
        />
      </label>
      <AgentFields agent={agent} busy={busy} conn={conn} claude={claude} models={p.models} />
      <label className="inline">
        <input
          type="checkbox"
          name="canWrite"
          checked={canEdit && allowWrite}
          onChange={(e) => setAllowWrite(e.target.checked)}
          disabled={!canEdit}
        />
        업무를 맡길 때 담당 폴더에 파일 저장 허용
      </label>
      <button className="primary" disabled={busy}>
        <UserPlus />이 프로젝트에 등록
      </button>
    </Form>
  );
}
export function Settings({
  p,
  conn,
  act,
  busy,
  show,
  claude,
}: Props<'p' | 'conn' | 'act' | 'busy' | 'show' | 'claude'>) {
  return (
    <div className="stack">
      <section className="box info">
        <div className="between">
          <h2>로컬 Codex</h2>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => act('refresh', {}, () => show('연결 상태를 확인했습니다.'))}
          >
            <RefreshCw />
            다시 확인
          </button>
        </div>
        <p>
          {conn.connected ? conn.auth + ' 계정 연결됨' : conn.error || '확인 중'} · {conn.version}
        </p>
        <small>
          로그인이 필요하면 터미널에서 codex login을 실행하세요. 보고서는 이 컴퓨터에 저장되며 요청과
          관련 파일 내용은 모델 실행 시 전송됩니다.
        </small>
      </section>
      <section className="box info">
        <div className="between">
          <h2>Claude Code</h2>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => act('refresh', {}, () => show('연결 상태를 확인했습니다.'))}
          >
            <RefreshCw />
            다시 확인
          </button>
        </div>
        <p>
          {claude.connected ? 'Claude.ai 연결됨' : claude.error || '연결 확인 중'} · {claude.version}
        </p>
        <small>
          터미널에서 claude auth login을 실행한 후 직원 프로필의 실행기를 바꿀 수 있습니다. Claude는
          읽기 전용입니다.
        </small>
      </section>
      <section className="box info">
        <div className="between">
          <h2>{p.name}</h2>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => act('reload', {}, () => show('폴더 역할을 갱신했습니다.'))}
          >
            <RefreshCw />
            역할 다시 읽기
          </button>
        </div>
        <p className="folder">
          <Folder />
          {p.path}
        </p>
        <small>
          로컬 .codex/agents 폴더에서 역할을 불러옵니다. 앱에서 추가한 직원은 별도로 유지합니다.
        </small>
        {p.guard && (
          <p className="notice">
            <ShieldCheck />
            {p.guard}
          </p>
        )}
      </section>
      <section className="box info">
        <h2>실행과 저장</h2>
        <p>한 팀은 최대 4명 동시 작업 · 같은 파일은 한 명씩 편집</p>
        <small>
          앱을 종료하면 실행 중인 작업도 중지됩니다. 중단된 작업은 수동으로 다시 요청하세요. 지시,
          피드백, 보고서, 운영비 내역을 운영체제의 AI Studio 사용자 폴더 안 studio.sqlite에 보관합니다.
        </small>
      </section>
    </div>
  );
}
