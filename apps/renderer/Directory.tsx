import type { Props } from './context.ts';
import type { Task, Mission, Role, Floor } from '@studio/contracts';
import type { Tenant } from '@studio/office';
type Activity = { label: string; title: string; note?: string; show: () => void; queued?: boolean };
type MemberData = { role: Role; location: string; active?: Activity | null; report?: Task };
type DirectoryProps = Props<
  | 'running'
  | 'meetings'
  | 'rooms'
  | 'detail'
  | 'onMission'
  | 'onRoom'
  | 'p'
  | 'conn'
  | 'review'
  | 'open'
  | 'person'
  | 'go'
  | 'visit'
  | 'assign'
  | 'chat'
> & {
  current?: Mission;
  floor: Floor;
  walkTo: (floor: Floor, role: Role) => void;
  selected?: string;
  dismiss: () => void;
  focusSearch: boolean;
  onUse: () => void;
  companies: Tenant[] | null;
  switchCompany: (tenant: Tenant) => void;
};
import { useContext, useMemo, useState } from 'react';
import { missionStages } from '@studio/contracts';
import {
  ChevronRight,
  Feather,
  Building2,
  MapPin,
  MessageSquare,
  Network,
  PanelLeftClose,
  Search,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Avatar, ProviderBadge, useProvider, providerName, ProviderScope } from '@studio/office';
import OrgTree from '@studio/office/tree';

const filters = { all: '전체', active: '진행', review: '보고', idle: '대기' };

// A meeting invitation alone doesn't mean someone is working. Only the live
// speaker and the ordered queue are supplied in meetings by the desktop app.
function activities({ running, meetings, rooms, current, detail, onMission, onRoom }: DirectoryProps) {
  const active = new Map<string, Activity>();
  const turns = new Map(rooms.map((room) => ['room:' + room.id, room]));
  for (const item of [...meetings, ...running]) {
    const id = item.roleId;
    const queued = item.status === 'queued';
    if (active.has(id) && (queued || !active.get(id)?.queued)) continue;
    const room = turns.get(item.id);
    let label = queued ? '순서 대기' : '작업 중';
    if (room?.roleIds.length === 1) label = queued ? '답변 대기' : '대화 중';
    if (room && room.roleIds.length > 1) label = queued ? '발언 대기' : '회의 중';
    active.set(id, {
      label,
      queued,
      title: item.title,
      note: room ? item.request : item.runs?.at(-1)?.events.at(-1)?.text,
      show: () => (room ? onRoom(room.id) : detail(item.id)),
    });
  }
  for (const room of rooms) {
    if (room.status !== 'running' || room.roleIds.length < 2) continue;
    for (const id of room.roleIds)
      if (!active.has(id) && room.messages.some((m) => m.roleId === id)) {
        active.set(id, { label: '참석 중', title: room.title, show: () => onRoom(room.id) });
      }
  }
  if (current && !active.has('producer')) {
    active.set('producer', {
      label: missionStages[current.stage] || '진행 중',
      title: current.title,
      note: current.events.at(-1)?.text,
      show: () => onMission(current.id),
    });
  }
  return active;
}

function Member({
  role,
  active,
  report,
  selected,
  location,
  person,
  assign,
  chat,
  walk,
  detail,
}: Props<'person' | 'assign' | 'chat' | 'detail'> &
  MemberData & { selected: boolean; walk: () => void }) {
  const { name, id, description, look } = role;
  const agent = useProvider(undefined, role);
  const runner = providerName(agent.provider);
  const action: Activity | undefined =
    active ||
    (report && {
      label: '보고 도착',
      title: report.title,
      show: () => detail(report.id),
    });
  const status = active ? (active.queued ? 'queued' : 'active') : report ? 'review' : 'idle';
  return (
    <div className={'desk-member' + (selected ? ' visited' : '')} data-state={status}>
      <button
        className="directory-profile"
        aria-label={name + ' 프로필'}
        aria-description={[runner, agent.model, description, location, action?.label || '대기']
          .filter(Boolean)
          .join(' · ')}
        onClick={() => person(id)}
        title={[name, runner, agent.model || '기본 모델', description, location]
          .filter(Boolean)
          .join('\n')}
      >
        <span className="team-portrait">
          <Avatar id={id} size={30} look={look} />
          <i />
        </span>
        <span className="directory-name">
          <strong>{name}</strong>
          <ProviderBadge role={role} />
        </span>
        {!action && <small>대기 · {description || location}</small>}
      </button>
      {action && (
        <button
          className="directory-activity"
          aria-label={name + ' ' + action.label + ' · ' + action.title}
          title={[action.label + ' · ' + action.title, action.note].filter(Boolean).join('\n')}
          onClick={action.show}
        >
          <b>{action.label}</b>
          <span>{action.title}</span>
          <ChevronRight />
        </button>
      )}
      <div className="team-shortcuts">
        <button title="업무 맡기기" aria-label={name + ' 업무 맡기기'} onClick={() => assign(id)}>
          <Send />
        </button>
        <button title={location + '로 이동'} aria-label={name + '에게 이동'} onClick={walk}>
          <MapPin />
        </button>
        <button title="바로 대화" aria-label={name + ' 대화'} onClick={() => chat(id)}>
          <MessageSquare />
        </button>
      </div>
    </div>
  );
}

export function Directory(props: DirectoryProps) {
  const { p, conn, review, open, person, go, walkTo, floor, visit, selected, dismiss, focusSearch } =
    props;
  const [term, setTerm] = useState('');
  const [filter, choose] = useState<keyof typeof filters>('all');
  const [org, setOrg] = useState(false);
  const query = term.trim().toLowerCase();
  const agents = useContext(ProviderScope)?.agents.get(p.id);
  const active = useMemo(() => activities(props), [props]);
  const { reports, byId } = useMemo(() => {
    const reports = new Map<string, Task>();
    for (const task of review) if (!reports.has(task.roleId)) reports.set(task.roleId, task);
    const byId = new Map(p.roles.map((r) => [r.id, r]));
    return { reports, byId };
  }, [review, p.roles]);
  const counts = { all: 0, active: 0, review: 0, idle: 0 };
  const groups = p.floors.map((f, i) => {
    const members: MemberData[] = [];
    f.seats.forEach((id, index) => {
      if (!id) return;
      const role = byId.get(id);
      if (!role) return;
      const activity = active.get(id),
        report = reports.get(id);
      const room = f.rooms?.[Math.floor(index / 3)]?.name;
      const location = [i + 1 + 'F', f.name, room, index + 1 + '번 자리'].filter(Boolean).join(' · ');
      if (
        query &&
        ![
          role.name,
          id,
          role.description,
          agents?.get(id)?.provider ?? role.provider,
          agents?.get(id)?.model ?? role.model,
          role.parentId && byId.get(role.parentId)?.name,
          location,
          activity?.title,
          report?.title,
        ]
          .join(' ')
          .toLowerCase()
          .includes(query)
      )
        return;
      counts.all++;
      if (activity) counts.active++;
      if (report) counts.review++;
      if (!activity && !report) counts.idle++;
      if (
        (filter === 'active' && !activity) ||
        (filter === 'review' && !report) ||
        (filter === 'idle' && (activity || report))
      )
        return;
      members.push({ role, location, active: filter === 'review' ? null : activity, report });
    });
    return { f, i, members };
  });
  return (
    <section className="directory team-sidebar" aria-label="팀원 찾기" onClickCapture={props.onUse}>
      <div className="team-head">
        <button
          onClick={dismiss}
          title="팀원 목록 접기"
          aria-label="팀원 목록 접기"
          aria-expanded="true"
        >
          <PanelLeftClose />
        </button>
        <h2>
          {org ? '조직도' : '우리 팀'} <span>{p.roles.length}</span>
        </h2>
        <button
          aria-label={org ? '자리 목록' : '조직도'}
          title={org ? '자리 목록' : '조직도'}
          onClick={() => setOrg(!org)}
        >
          {org ? <Users /> : <Network />}
        </button>
        <button aria-label="팀원 추가" title="직원 추가" onClick={() => open('role')}>
          <UserPlus />
        </button>
      </div>
      {props.companies && props.companies.length > 1 && (
        <div className="team-companies" role="group" aria-label="입주사 명부">
          {props.companies.map((s) => (
            <button
              key={s.projectId}
              aria-pressed={s.projectId === p.id}
              aria-label={s.name + ' 팀원 보기'}
              title={s.name + ' 팀원 보기'}
              onClick={() => {
                if (s.projectId !== p.id) props.switchCompany(s);
              }}
            >
              {s.writer ? <Feather /> : <Building2 />}
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      )}
      {org ? (
        <OrgTree
          p={p}
          running={[...active.keys()].map((roleId) => ({ roleId }))}
          review={review}
          person={person}
          add={(parentId) => open('role', { parentId })}
        />
      ) : (
        <>
          <div className="team-search">
            <Search />
            <input
              aria-label="직원 검색"
              placeholder="직원, 방, 업무 검색"
              autoFocus={focusSearch}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            {term && (
              <button aria-label="검색 초기화" onClick={() => setTerm('')}>
                <X />
              </button>
            )}
          </div>
          <div className="team-filters" role="group" aria-label="팀원 상태">
            {(Object.keys(filters) as (keyof typeof filters)[]).map((key) => (
              <button key={key} aria-pressed={filter === key} onClick={() => choose(key)}>
                {filters[key]} <b>{counts[key]}</b>
              </button>
            ))}
          </div>
          <div className="team-rows">
            {!counts[filter] && (
              <p>
                해당하는 팀원이 없어요.
                <button
                  onClick={() => {
                    setTerm('');
                    choose('all');
                  }}
                >
                  전체 보기
                </button>
              </p>
            )}
            {groups.map(
              ({ f, i, members }) =>
                members.length > 0 && (
                  <div key={f.id} className="desk-list">
                    <button
                      className="roster-floor"
                      aria-current={floor === f ? 'location' : undefined}
                      onClick={() => visit(f.id)}
                    >
                      <b>{i + 1}F</b>
                      <strong>{f.name}</strong>
                      <span>{members.length}명</span>
                    </button>
                    {members.map((member) => (
                      <Member
                        key={member.role.id}
                        {...member}
                        selected={selected === member.role.id}
                        walk={() => walkTo(f, member.role)}
                        person={person}
                        assign={props.assign}
                        detail={props.detail}
                        chat={props.chat}
                      />
                    ))}
                  </div>
                ),
            )}
          </div>
        </>
      )}
      <button className="director" onClick={() => go('settings')} title="연결 설정">
        <Avatar id="director" size={32} />
        <span>
          <strong>
            디렉터 <small>나</small>
          </strong>
          <small>
            <i className={conn.connected ? 'light' : 'light off'} />
            {conn.pending ? '연결 확인 중' : conn.connected ? 'Codex 연결됨' : 'Codex 로그인 필요'}
          </small>
        </span>
        <ChevronRight />
      </button>
    </section>
  );
}
