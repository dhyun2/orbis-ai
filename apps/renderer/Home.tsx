import { liveMeetings } from './meetings.ts';
import type { Props, Select } from './context.ts';
import type { Floor, Role, Snapshot } from '@studio/contracts';
import type { OfficeMode, OfficeAction, FocusSeat, Tenant, OfficeTask } from '@studio/office';
type HomeProps = Props<
  | 'p'
  | 'direct'
  | 'closeDirect'
  | 'show'
  | 'visit'
  | 'open'
  | 'floorId'
  | 'onMeeting'
  | 'missions'
  | 'onMission'
  | 'meetings'
  | 'chat'
  | 'research'
  | 'tasks'
  | 'person'
  | 'detail'
  | 'assign'
  | 'onRoom'
  | 'rooms'
  | 'running'
  | 'review'
  | 'conn'
  | 'go'
  | 'act'
  | 'busy'
> & {
  watchId: string;
  watchRoom: Select;
  building: Pick<Snapshot, 'projects' | 'tasks' | 'rooms' | 'missions'>;
  selectProject: Select;
};

import { useMemo, useState, useEffect, lazy, Suspense } from 'react';
import { isActive, missionStages } from '@studio/contracts';
import {
  ChevronDown,
  Paintbrush,
  PanelLeftOpen,
  Search,
  Armchair,
  DoorOpen,
  SlidersHorizontal,
  Pencil,
  Layers3,
  UserPlus,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import { activeAgents } from './live-agents.ts';
import Studio, { Avatar, ProviderScope } from '@studio/office';
import { Directory } from './Directory.tsx';
import './directory.css';

import { tenantFloor, companyActivity } from './tenants.ts';
const MeetingPeek = lazy(() => import('./MeetingPeek.tsx'));
const Direct = lazy(() => import('./Direct.tsx').then(({ Direct }) => ({ default: Direct })));
const directoryPreference = 'studio-directory';

export function Home(props: HomeProps) {
  const {
    p,
    direct,
    closeDirect,
    show,
    visit,
    open,
    floorId,
    onMeeting,
    watchRoom,
    watchId,
    missions,
    onMission,
    meetings,
    chat,
    research,
    tasks,
    person,
    detail,
    assign,
  } = props;
  const [mode, set] = useState<OfficeMode>('plaza');
  const [visible, toggle] = useState(() => localStorage.getItem(directoryPreference) !== 'closed');
  const [search, focusSearch] = useState(0);
  const [options, settings] = useState(false);
  const watched = props.rooms.find(
    (room) => room.id === watchId && room.projectId === p.id && room.roleIds.length > 1,
  );
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !e.isComposing) {
        settings(false);
        if (watchId) watchRoom('');
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [watchRoom, watchId]);

  const [target, aim] = useState<FocusSeat | null>(null);
  const [viewRoom, lookAt] = useState<{ floorId: string; index: number } | null>(null);
  const setMode = (next: OfficeMode) => {
    settings(false);
    set(next);
  };
  const directory = (next: boolean) => {
    settings(false);
    localStorage.setItem(directoryPreference, next ? 'open' : 'closed');
    if (!next) focusSearch(0);
    toggle(next);
  };
  const floor = p.floors.find((f) => f.id === floorId) || p.floors[0];
  const decorate = (start = 0, targetFloor = floor) => {
    settings(false);
    closeDirect();
    open('interior', {
      floorId: targetFloor.id,
      start,
      onDone: (index) => {
        aim(null);
        setMode(mode === 'plaza' ? 'plaza' : 'campus');
        lookAt({ floorId: targetFloor.id, index });
      },
    });
  };
  const byId = useMemo(() => new Map(p.roles.map((role) => [role.id, role])), [p.roles]);
  const staff = useMemo(
    () => floor.seats.map((id) => (id ? (byId.get(id) ?? null) : null)),
    [floor, byId],
  );
  const { building, selectProject } = props;
  const providerScope = useMemo(
    () => ({ projectId: p.id, agents: activeAgents(building.tasks, building.rooms) }),
    [p.id, building.tasks, building.rooms],
  );
  const level = p.floors.indexOf(floor);
  const tenants = useMemo(
    () => tenantFloor(building.projects, level, p.id),
    [building.projects, level, p.id],
  );

  const others = useMemo(
    () => companyActivity(building, tenants, watchId),
    [building, tenants, watchId],
  );
  const jumpToCompany = (suite: Tenant) => {
    aim(null);
    lookAt(null);
    settings(false);
    selectProject(suite.projectId);
    visit(suite.floor.id);
  };
  // Select the owner and dispatch the requested action in one React event.
  // Both teams may have a 'producer', so the desk's project is authoritative.
  const officeAction: OfficeAction = (suite, ...[action, id]) => {
    if (suite.projectId !== p.id) jumpToCompany(suite);
    switch (action) {
      case 'decorate':
        return decorate(id, suite.floor);
      case 'seat':
        return open('seat', {
          floorId: suite.floor.id,
          index: suite.roles[id] ? -1 : id,
          roleId: suite.roles[id]?.id,
        });
      case 'profile':
        return person(id);
      case 'chat':
        return chat(id);
      case 'task':
        return detail(id);
      case 'mission':
        return onMission(id);
      case 'research':
        return research(id);
      case 'assign':
        return assign(id);
      case 'room':
        return watchRoom(id);
    }
  };
  const current = missions.find(isActive);
  const activeRooms = useMemo(
    () => liveMeetings(props.rooms, p.id, watchId),
    [props.rooms, p.id, watchId],
  );
  const meeting = activeRooms[0];
  const inspect = () => {
    settings(false);
    if (meeting) watchRoom(meeting.id);
    else onMeeting();
  };
  const occupants = useMemo(
    () => meeting?.roleIds.map((id) => byId.get(id)).filter((r) => r !== undefined) || [],
    [meeting, byId],
  );
  const ready = missions.find((m) => m.release === 'ready');
  const spotlight = current || ready;
  const officeTasks = useMemo(() => {
    const oversight: OfficeTask[] = current
      ? [
          {
            id: 'oversight',
            roleId: 'producer',
            status: 'running',
            title: current.title,
            request: missionStages[current.stage] + ' · ' + current.events.at(-1)?.text,
          },
        ]
      : [];
    return [...oversight, ...meetings, ...tasks];
  }, [current, meetings, tasks]);
  const jump = (id: string) => {
    aim(null);
    closeDirect();
    lookAt(null);
    visit(id);
  };
  const walkTo = (f: Floor, r: Role) => {
    closeDirect();
    lookAt(null);
    visit(f.id);
    aim({ floorId: f.id, index: f.seats.indexOf(r.id), id: r.id, nonce: Date.now() });
  };
  const focusSeat =
    target?.floorId === floor.id && staff[target.index]?.id === target.id ? target : null;
  const layout = (
    <div className="map-layout">
      {visible && (
        <Directory
          key={p.id + '/' + search}
          {...props}
          onRoom={(id) =>
            activeRooms.some((room) => room.id === id) ? watchRoom(id) : props.onRoom(id)
          }
          {...{ floor, current, walkTo }}
          companies={mode === 'plaza' ? tenants : null}
          switchCompany={jumpToCompany}
          focusSearch={search > 0}
          onUse={() => settings(false)}
          visit={jump}
          selected={direct || focusSeat?.id}
          dismiss={() => directory(false)}
        />
      )}
      <section className={'office view-' + mode}>
        {options && (
          <button className="campus-catcher" aria-label="메뉴 닫기" onClick={() => settings(false)} />
        )}
        <div className="map-hud">
          <div className="hud-group">
            {!visible && (
              <button
                className="directory-open"
                title="팀원 목록 펼치기"
                aria-label="팀원 목록 펼치기"
                aria-expanded={false}
                onClick={() => directory(true)}
              >
                <PanelLeftOpen />
                <span>팀</span>
              </button>
            )}
            <button onClick={() => open('switch')} title={p.path}>
              <img src="./icon.svg" alt="" width="24" />
              <strong>{p.name}</strong>
              <ChevronDown />
            </button>
            <button onClick={() => open('lift', { floorId: floor.id })} title="층 이동">
              <b>{p.floors.indexOf(floor) + 1}F</b>
              <span>{floor.name}</span>
              <ChevronDown />
            </button>
          </div>
          {meeting ? (
            <button
              className="mission-band meeting-band"
              aria-label={'진행 중인 회의 보기 · ' + meeting.title}
              title={meeting.title}
              onClick={inspect}
            >
              <i aria-hidden="true" />
              <b>
                {activeRooms.length > 1
                  ? activeRooms.length + '개 회의'
                  : (byId.get(meeting.activeRoleId)?.name ?? '발언 대기')}
              </b>
              <span>{meeting.title}</span>
              <ArrowRight />
            </button>
          ) : (
            spotlight && (
              <button className="mission-band" onClick={() => onMission(spotlight.id)}>
                <MapPin />
                <b>{current ? missionStages[current.stage] : '승인 대기'}</b>
                <span>{spotlight.title}</span>
                <ArrowRight />
              </button>
            )
          )}
          <div className="hud-group">
            <button
              onClick={() => {
                directory(true);
                focusSearch((i) => i + 1);
              }}
              aria-expanded={visible}
              title="직원 검색 및 조직도"
            >
              <Search />
              팀원 {p.roles.length}
            </button>
            <button onClick={inspect} aria-label="회의실" className={meeting ? 'meeting-active' : ''}>
              <DoorOpen />
              {meeting ? '회의 중' : '회의실'}
            </button>
            <button
              className="interior-toggle"
              aria-label="사무실 꾸미기"
              title="방 꾸미기 및 좌우 확장"
              onClick={() => decorate()}
            >
              <Paintbrush />
              <span>꾸미기</span>
            </button>
            <button
              title="사무실 설정"
              aria-label="사무실 설정"
              aria-expanded={options}
              onClick={() => {
                closeDirect();
                settings(!options);
              }}
            >
              <SlidersHorizontal />
            </button>
          </div>
        </div>
        {options && (
          <div className="campus-settings">
            <b>사무실 보기</b>
            <div>
              {(
                [
                  ['plaza', '공유층'],
                  ['campus', '숲속'],
                  ['3d', '3D'],
                  ['2d', '픽셀'],
                ] as const
              ).map(([k, v]) => (
                <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
                  {v}
                </button>
              ))}
            </div>
            <button onClick={() => decorate()}>
              <Paintbrush />방 꾸미기 · 좌우 확장
            </button>
            <button
              onClick={() => {
                settings(false);
                open('seat', { floorId: floor.id });
              }}
            >
              <Armchair />
              자리 배치
            </button>
            <button
              onClick={() => {
                settings(false);
                open('floor', { floorId: floor.id });
              }}
            >
              <Pencil />층 이름 변경
            </button>
            <button
              onClick={() => {
                settings(false);
                open('floor');
              }}
            >
              <Layers3 />층 추가
            </button>
            <button
              onClick={() => {
                settings(false);
                open('role');
              }}
            >
              <UserPlus />
              직원 추가
            </button>
            <small>
              방향키 또는 WASD로 이동
              <br />
              직원 곁에서 E로 대화
            </small>
          </div>
        )}
        <button
          className="handoff"
          onClick={() => (current ? onMission(current.id) : assign('producer'))}
        >
          <Avatar id="producer" look={p.roles.find((r) => r.id === 'producer')?.look} size={25} />
          {current ? '진행 상황 보기' : '총괄에게 맡기기'}
        </button>
        <div className="my-badge" title="바닥 클릭 또는 WASD로 걷고 직원 곁에서 E로 대화">
          <Avatar id="director" size={26} />
          <span>디렉터</span>
          <i className={props.conn.connected ? 'light' : 'light off'} />
        </div>
        <Studio
          key={mode === 'plaza' ? mode + p.floors.indexOf(floor) : floor.id + mode}
          tenants={tenants}
          projectId={p.id}
          otherActivity={others}
          onSelectCompany={(suite) => {
            if (suite.projectId === p.id) return;
            jumpToCompany(suite);
          }}
          onOfficeAction={officeAction}
          watchingMeeting={!!watched && watched === meeting}
          occupants={occupants}
          speaker={meeting?.status === 'running' ? meeting.activeRoleId : undefined}
          interiors={floor.rooms}
          wings={floor.wings}
          onDecorate={decorate}
          viewRoom={viewRoom?.floorId === floor.id ? viewRoom : null}
          quiet={!!direct || options || !!watched}
          mode={mode}
          focusSeat={focusSeat}
          floorIndex={p.floors.indexOf(floor)}
          onLift={() => open('lift', { floorId: floor.id })}
          onFallback={() => {
            setMode('campus');
            show('3D를 시작할 수 없어 숲속 보기로 열었습니다.');
          }}
          roles={staff}
          onMeeting={inspect}
          onSeat={(index) =>
            open('seat', {
              floorId: floor.id,
              index: staff[index] ? -1 : index,
              roleId: staff[index]?.id,
            })
          }
          tasks={officeTasks}
          onRole={person}
          onTask={(id) => (id === 'oversight' && current ? onMission(current.id) : detail(id))}
          onChat={chat}
          onResearch={research}
          onAssign={assign}
        />
      </section>
      {watched && !direct && (
        <Suspense fallback={null}>
          <MeetingPeek
            key={watched.id}
            room={watched}
            active={activeRooms}
            byId={byId}
            select={watchRoom}
            full={props.onRoom}
          />
        </Suspense>
      )}
      {direct && (
        <Suspense
          fallback={
            <span role="status" className="sr-only">
              대화 여는 중
            </span>
          }
        >
          <Direct key={direct} {...props} roleId={direct} close={closeDirect} />
        </Suspense>
      )}
    </div>
  );
  return <ProviderScope value={providerScope}>{layout}</ProviderScope>;
}
