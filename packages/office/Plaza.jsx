import { useCallback, useRef, useLayoutEffect, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Feather,
  Gamepad2,
  Plus,
  Building2,
} from 'lucide-react';
import { Avatar } from './Animals.jsx';
import { useWalk, StationCard } from './Campus.jsx';
import { plazaPlan } from './PlazaPlan.mjs';
import { paintPlaza } from './PlazaArt.mjs';
import { usePlazaCamera } from './PlazaCamera.jsx';
import { paintSkyline } from './Skyline.mjs';
import './plaza.css';

const xy = (x, y) => ({ left: x + 'em', top: y + 'em' });
const seatKey = (projectId, index) => projectId + '/' + index;

function FloorArt({ plan }) {
  const canvas = useRef();

  useLayoutEffect(() => {
    paintPlaza(canvas.current.getContext('2d'), plan);
  }, [plan]);

  return <canvas aria-hidden ref={canvas} width={plan.width} height={plan.height} />;
}

const daydreams = ['커피 쿨타임', '창밖 버그 관찰', '간식 드롭 대기', '저장했나…?'];
const musings = ['다음 장 구상 중', '복선 심는 중', '마침표 고민 중', '찻잔 속 세계관'];
function Desk({ s, active, walk, act, quiet }) {
  const { x, y, role, index, suite } = s;
  const thought =
    !quiet && !active && !s.current && index % 4 === (suite.writer ? 1 : 2)
      ? (suite.writer ? musings : daydreams)[Math.floor(index / 4) % 4]
      : null;
  const state = s.away
    ? '회의 중'
    : s.active
      ? s.chat
        ? '대화 중'
        : '작업 중'
      : s.review
        ? '보고 도착'
        : '';
  const title = role
    ? role.name + ' · ' + (state || s.label) + '\n' + (s.current?.title || role.description)
    : index + 1 + '번 자리 배정';
  return (
    <button
      className={
        'campus-desk ' + (role ? (s.away || s.active ? 'busy' : s.review ? 'mail' : '') : 'vacant')
      }
      style={{ ...xy(x, y), '--phase': -(index * 1.84) + 's' }}
      title={suite.name + ' · ' + title}
      aria-label={suite.name + ' ' + (role ? role.name + ' 자리' : index + 1 + '번 빈자리')}
      aria-pressed={active}
      onClick={() => (role ? walk(s) : act(suite, 'seat', index))}
      onDoubleClick={() => role && act(suite, 'chat', role.id)}
    >
      {role ? (
        <>
          {!s.away && (
            <div className="campus-animal">
              <Avatar id={role.id} look={role.look} size="100%" transparent />
            </div>
          )}
          <span className="plaque">
            {state && <i />}
            {role.name}
          </span>
          {state && <span className="desk-signal">{state}</span>}
          {thought && (
            <span aria-hidden className="desk-signal idle">
              {thought}
            </span>
          )}
        </>
      ) : (
        <span className="plaque">
          <Plus />
          {index + 1}번
        </span>
      )}
    </button>
  );
}

function Atrium({ x, onMeeting, onLift, occupants, speaker, company }) {
  return (
    <>
      <button
        className="campus-meet ais-meeting"
        onClick={onMeeting}
        style={xy(x, 194)}
        aria-label={company + ' 회의실 열기'}
        title={company + ' 회의실 열기'}
      >
        {occupants.map((r, i) => (
          <i
            key={r.id}
            className={'seated' + (r.id === speaker ? ' speaker' : '')}
            style={xy(30 + 45 * (i % 3), i < 3 ? -10 : 55)}
          >
            <Avatar id={r.id} look={r.look} size="100%" transparent />
          </i>
        ))}
        <span>
          <DoorOpen />
          {occupants.length ? occupants.length + '명 회의 중' : '공용 회의실'}
        </span>
      </button>
      <i aria-hidden className="plaza-spark" style={xy(x, 535)} />
      <button className="campus-lift" style={xy(x, 725)} onClick={onLift}>
        <span>↕ 층 이동</span>
      </button>
    </>
  );
}

function SharedFloor({
  tenants,
  projectId,
  otherActivity,
  activity,
  focusSeat,
  viewRoom,
  onOfficeAction: act,
  onSelectCompany,
  quiet,
  onLift,
  onMeeting,
  occupants = [],
  speaker,
}) {
  const plan = useMemo(() => {
    const p = plazaPlan(tenants);
    for (const d of p.desks) d.key = seatKey(d.projectId, d.index);
    return p;
  }, [tenants]);
  const avatar = useRef(),
    visit = useRef(),
    sky = useRef();
  useLayoutEffect(() => paintSkyline(sky.current.getContext('2d')), []);
  const [focus, setFocus] = useState(null);
  const selected = focus?.owner === projectId ? focus.key : null;
  const set = useCallback((key) => setFocus(key ? { owner: projectId, key } : null), [projectId]);
  const { host, track, scene, camera, tools, cmd } = usePlazaCamera({
    plan,
    projectId,
    viewRoom,
    clear: setFocus,
  });
  const suites = new Map(plan.suites.map((s) => [s.projectId, s]));
  const mine = suites.get(projectId);
  const stations = plan.desks.map((d) => {
    const suite = suites.get(d.projectId);
    const { tasks, meeting } = otherActivity.get(d.projectId);
    return {
      ...d,
      suite,
      company: suite.name,
      ...(d.role ? activity(tasks, d.role) : {}),
      away: d.role && d.projectId === projectId && meeting?.roleIds.includes(d.role.id),
    };
  });
  const active = stations.find((d) => d.key === selected);
  const { waypoint, navigate, point } = useWalk({
    plan,
    avatar,
    scene,
    camera,
    onNear: set,
    onInteract: (at) => {
      if (active?.role) act(active.suite, 'chat', active.role.id);
      else if (active) act(active.suite, 'seat', active.index);
      else if (plan.hubs.some((h) => Math.abs(at.x - h.x - 128) < 102)) {
        if (at.y < 302) onMeeting();
        if (at.y > 657) onLift();
      }
    },
  });
  function walk(d) {
    set(d.key);
    navigate(d.approach);
  }
  useLayoutEffect(() => {
    visit.current = (index) => {
      const d = stations.find((s) => s.projectId === projectId && s.index === index);
      if (d) walk(d);
    };
  });
  useEffect(() => {
    if (focusSeat) visit.current(focusSeat.index);
  }, [focusSeat]);

  function switchTo(s) {
    set(null);
    onSelectCompany(s);
    if (s === mine) camera.current.company();
  }
  const hubIndex = Math.min(plan.suites.indexOf(mine), plan.hubs.length - 1);
  const direction = (suite, i) => {
    const Status = suite.writer
      ? Feather
      : tenants.length === 2 && tenants[1].writer
        ? Gamepad2
        : Building2;
    const current = suite === mine;
    const group = stations.filter((d) => d.suite === suite && d.role);
    const working = group.filter((d) => d.active || d.away).length;
    return (
      <div key={suite.projectId}>
        <button
          className={'company-sign' + (suite.writer ? ' publisher' : '')}
          aria-pressed={current}
          style={xy(suite.x + suite.width / 2, 36)}
          title={current ? suite.name + ' 구역 확대' : suite.name + ' 업무와 팀원 보기'}
          aria-label={suite.name + ' 회사 선택'}
          onClick={() => switchTo(suite)}
        >
          <Status />
          <strong>{suite.name}</strong>
          <span>{group.length}명</span>
          {current ? <Check /> : <ArrowLeftRight />}
        </button>
        <button
          className="company-aisle"
          style={xy(suite.x + suite.width / 2, 388)}
          onClick={() => switchTo(suite)}
          title={suite.name + ' · ' + (working ? working + '명 활동 중' : '대기 중')}
        >
          <b>{String.fromCharCode(65 + i)}</b>
          <span>{suite.floor.name}</span>
          {working > 0 && <em>{working}명 활동 중</em>}
        </button>
        {suite.rooms.map(
          ({ x, y, index, style }) =>
            !style.removed && (
              <button
                key={index}
                className="room-sign"
                style={xy(x + 128, y + 16)}
                title={suite.name + ' · ' + style.name + ' 꾸미기'}
                aria-label={(current ? '' : suite.name + ' ') + style.name + ' 꾸미기'}
                onClick={() => act(suite, 'decorate', index)}
              >
                <span>{style.name}</span>
              </button>
            ),
        )}
      </div>
    );
  };
  return (
    <section
      ref={host}
      className="campus plaza"
      aria-label="공유층. 바닥을 눌러 걷거나 끌어 둘러보세요. 휠로 확대하고 직원 곁에서 E로 대화합니다."
    >
      <canvas className="plaza-sky" aria-hidden ref={sky} width="640" height="512" />
      <div className="campus-track" ref={track} style={{ '--length': plan.width }}>
        <FloorArt plan={plan} />
        <div
          className="campus-scene"
          ref={scene}
          onClick={(e) => {
            if (e.target === scene.current) {
              set(null);
              navigate(point(e));
            }
          }}
        >
          {plan.suites.map(direction)}
          {plan.hubs.map(({ x }, i) => (
            <Atrium
              key={x}
              x={x + 128}
              occupants={i === hubIndex ? occupants : []}
              speaker={speaker}
              company={mine.name}
              onMeeting={onMeeting}
              onLift={onLift}
            />
          ))}
          {stations.map((s) => (
            <Desk quiet={quiet} key={s.key} s={s} active={selected === s.key} walk={walk} act={act} />
          ))}
          {waypoint && <i className="where" style={xy(waypoint.x, waypoint.y)} />}
          <div className="campus-me" ref={avatar} style={xy(plan.origin.x, plan.origin.y)}>
            <Avatar id="director" size="100%" transparent />
            <b>나</b>
          </div>
        </div>
      </div>
      <button className="pan-west" aria-label="왼쪽 구역 보기" onClick={cmd('step', -1)}>
        <ChevronLeft />
      </button>
      <button className="pan-east" aria-label="오른쪽 구역 보기" onClick={cmd('step', 1)}>
        <ChevronRight />
      </button>
      {tools}
      {active?.role && !quiet && (
        <StationCard
          s={active}
          close={() => set(null)}
          onRole={(id) => act(active.suite, 'profile', id)}
          onChat={(id) => act(active.suite, 'chat', id)}
          onTask={(id) =>
            id === 'oversight'
              ? act(active.suite, 'mission', otherActivity.get(active.projectId).mission.id)
              : act(active.suite, 'task', id)
          }
          onResearch={(id) => act(active.suite, 'research', id)}
          onAssign={(id) => act(active.suite, 'assign', id)}
          onSeat={(index) => act(active.suite, 'seat', index)}
        />
      )}
    </section>
  );
}

export default function Plaza(props) {
  // Re-spawn only when the geometry changes. Status updates and company changes keep the camera and walker.
  const shape = props.tenants.map(({ projectId, floor }) => [
    projectId,
    floor.id,
    floor.wings,
    floor.rooms.map((r) => [r.left, r.right, r.removed]),
  ]);
  return <SharedFloor key={JSON.stringify(shape)} {...props} />;
}
