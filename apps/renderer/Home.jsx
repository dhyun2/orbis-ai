import { useMemo, useState, useEffect } from 'react';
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
import Studio, { Avatar } from '@studio/office';
import { Directory } from './Directory.jsx';
import { Direct } from './Direct.jsx';
import './directory.css';

import { tenantFloor, companyActivity } from './tenants.mjs';
const directoryPreference = 'studio-directory';

export function Home(props) {
  const {
    p,
    direct,
    closeDirect,
    show,
    visit,
    open,
    floorId,
    onMeeting,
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
  const [mode, set] = useState('plaza');
  const [visible, toggle] = useState(() => localStorage.getItem(directoryPreference) !== 'closed');
  const [search, focusSearch] = useState(0);
  const [options, settings] = useState(false);
  useEffect(() => {
    const escape = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !e.isComposing) {
        settings(false);
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);

  const [target, aim] = useState(null);
  const [viewRoom, lookAt] = useState(null);
  const setMode = (next) => {
    settings(false);
    set(next);
  };
  const directory = (next) => {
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
  const staff = useMemo(
    () => floor.seats.map((id) => p.roles.find((r) => r.id === id) || null),
    [floor, p.roles],
  );
  const { building, selectProject } = props;
  const level = p.floors.indexOf(floor);
  const tenants = useMemo(
    () => tenantFloor(building.projects, level, p.id),
    [building.projects, level, p.id],
  );
  const others = useMemo(() => companyActivity(building, tenants), [building, tenants]);
  const jumpToCompany = (suite) => {
    aim(null);
    lookAt(null);
    settings(false);
    selectProject(suite.projectId);
    visit(suite.floor.id);
  };
  // Select the owner and dispatch the requested action in one React event.
  // Both teams may have a 'producer', so the desk's project is authoritative.
  const officeAction = (suite, action, id) => {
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
        return props.onRoom(id);
    }
  };
  const current = missions.find(isActive);
  const meeting = props.rooms.find((r) => isActive(r) && r.roleIds.length > 1);
  const occupants =
    meeting?.roleIds.map((id) => p.roles.find((r) => r.id === id)).filter(Boolean) || [];
  const ready = missions.find((m) => m.release === 'ready');
  const spotlight = current || ready;
  const oversight = current
    ? [
        {
          id: 'oversight',
          roleId: 'producer',
          status: 'running',
          title: current.title,
          request: missionStages[current.stage] + ' · ' + current.events.at(-1).text,
        },
      ]
    : [];
  const jump = (id) => {
    aim(null);
    closeDirect();
    lookAt(null);
    visit(id);
  };
  const walkTo = (f, r) => {
    closeDirect();
    lookAt(null);
    visit(f.id);
    aim({ floorId: f.id, index: f.seats.indexOf(r.id), id: r.id, nonce: Date.now() });
  };
  const focusSeat =
    target?.floorId === floor.id && staff[target.index]?.id === target.id ? target : null;
  return (
    <div className="map-layout">
      {visible && (
        <Directory
          key={p.id + '/' + search}
          {...props}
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
          {spotlight && (
            <button className="mission-band" onClick={() => onMission(spotlight.id)}>
              <MapPin />
              <b>{current ? missionStages[current.stage] : '승인 대기'}</b>
              <span>{spotlight.title}</span>
              <ArrowRight />
            </button>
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
            <button onClick={onMeeting}>
              <DoorOpen />
              회의실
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
              {[
                ['plaza', '공유층'],
                ['campus', '숲속'],
                ['3d', '3D'],
                ['2d', '픽셀'],
              ].map(([k, v]) => (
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
          occupants={occupants}
          speaker={meeting?.activeRoleId}
          interiors={floor.rooms}
          wings={floor.wings}
          onDecorate={decorate}
          viewRoom={viewRoom?.floorId === floor.id ? viewRoom : null}
          quiet={!!direct || options}
          mode={mode}
          focusSeat={focusSeat}
          floorIndex={p.floors.indexOf(floor)}
          onLift={() => open('lift', { floorId: floor.id })}
          onFallback={() => {
            setMode('campus');
            show('3D를 시작할 수 없어 숲속 보기로 열었습니다.');
          }}
          roles={staff}
          onMeeting={meeting ? () => props.onRoom(meeting.id) : onMeeting}
          onSeat={(index) =>
            open('seat', {
              floorId: floor.id,
              index: staff[index] ? -1 : index,
              roleId: staff[index]?.id,
            })
          }
          tasks={[...oversight, ...meetings, ...tasks]}
          onRole={person}
          onTask={(id) => (id === 'oversight' ? onMission(current.id) : detail(id))}
          onChat={chat}
          onResearch={research}
          onAssign={assign}
        />
      </section>
      {direct && <Direct key={direct} {...props} roleId={direct} close={closeDirect} />}
    </div>
  );
}
