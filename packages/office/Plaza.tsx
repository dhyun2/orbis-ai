import { pairedOffice } from '@studio/contracts';
import { compactRoleName, ProviderBadge } from './ProviderBadge.tsx';
import { useMeetingWalk, type Attendee } from './MeetingWalk.tsx';
import type { LiveTable, Point } from './model.ts';
import { useSpaceChat } from './useSpaceChat.ts';
import { indexActivity } from './Activity.ts';
import type { Desk as Seat, DeskActivity, PlazaProps, OfficeAction, Suite } from './model.ts';
import {
  memo,
  lazy,
  Suspense,
  type CSSProperties,
  useCallback,
  useRef,
  useLayoutEffect,
  useEffect,
  useMemo,
  useState,
} from 'react';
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
  Crown,
} from 'lucide-react';
import { Avatar } from './Animals.tsx';
import { useWalk, StationCard } from './WalkSurface.tsx';
import { deskTitle, plazaPlan, type PlazaPlan } from './PlazaPlan.ts';
import { paintPlaza } from './PlazaArt.ts';
import { usePlazaCamera } from './PlazaCamera.tsx';
import './plaza.css';
const PlazaMap = lazy(() => import('./PlazaMap.tsx'));

const xy = (x: number, y: number) => ({ left: x + 'em', top: y + 'em' });

const FloorArt = memo(function FloorArt({ plan }: { plan: PlazaPlan }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) paintPlaza(ctx, plan);
  }, [plan]);

  return <canvas aria-hidden ref={canvas} width={plan.width} height={plan.height} />;
});

const daydreams = ['커피 쿨타임', '창밖 버그 관찰', '간식 드롭 대기', '저장했나…?'];
const musings = ['다음 장 구상 중', '복선 심는 중', '마침표 고민 중', '찻잔 속 세계관'];
interface DeskProps {
  desk: Seat;
  suite: Suite;
  selected: boolean;
  quiet: boolean;
  away: boolean;
  returning: boolean;
  meetingId?: string;
  busy?: boolean;
  chat?: boolean;
  review?: boolean;
  label?: string;
  taskTitle?: string;
  walk: (seat: Seat) => void;
  act: OfficeAction;
}
// A task event changes the project snapshot. Each desk only subscribes to its
// visible fields and immutable layout, so unchanged desks can skip rendering.
const Desk = memo(function Desk({
  desk,
  suite,
  selected,
  quiet,
  away,
  returning,
  meetingId,
  busy,
  chat,
  review,
  label,
  taskTitle,
  walk,
  act,
}: DeskProps) {
  const { x, y, index, lead, role } = desk;
  const titleName = deskTitle(desk);
  const thought =
    !lead &&
    !away &&
    !returning &&
    !quiet &&
    !selected &&
    taskTitle === undefined &&
    index % 4 === (suite.writer ? 1 : 2)
      ? (suite.writer ? musings : daydreams)[Math.floor(index / 4) % 4]
      : null;
  const state = returning
    ? '복귀 중'
    : away
      ? '회의 중'
      : busy
        ? chat
          ? '대화 중'
          : '작업 중'
        : review
          ? '보고 도착'
          : '';
  const title = role
    ? titleName + ' · ' + (state || label) + '\n' + (taskTitle || role.description)
    : index + 1 + '번 자리 배정';
  return (
    <button
      className={'campus-desk ' + (role ? (away || busy ? 'busy' : review ? 'mail' : '') : 'vacant')}
      style={{ ...xy(x, y), '--phase': -(index * 1.84) + 's' } as CSSProperties}
      title={suite.name + ' · ' + title}
      aria-label={suite.name + ' ' + (role ? titleName + ' 자리' : index + 1 + '번 빈자리')}
      data-lead={lead || undefined}
      aria-pressed={selected}
      data-away={away}
      data-front={!!lead || index % 3 === 2}
      onClick={() =>
        meetingId ? act(suite, 'room', meetingId) : role ? walk(desk) : act(suite, 'seat', index)
      }
      onDoubleClick={() => role && !meetingId && act(suite, 'chat', role.id)}
    >
      {role ? (
        <>
          {!away && !returning && (
            <div className="campus-animal">
              <Avatar id={role.id} look={role.look} size="100%" transparent />
            </div>
          )}
          <span className="plaque">
            {lead && <Crown className="leader-symbol" />}
            <span className="desk-name">
              {state && <i />}
              <span className="desk-full">{titleName}</span>
              <span className="desk-short">{lead ? titleName : compactRoleName(role)}</span>
            </span>
            <ProviderBadge projectId={suite.projectId} role={role} />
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
});
type AtriumProps = Pick<PlazaProps, 'onMeeting' | 'onLift'> & {
  x: number;
  meeting?: LiveTable;
  company: string;
};
function Atrium({ x, onMeeting, onLift, meeting, company }: AtriumProps) {
  return (
    <>
      <button
        className={'campus-meet ais-meeting' + (meeting ? ' is-live' : '')}
        onClick={onMeeting}
        style={xy(x, 194)}
        aria-label={company + ' 회의실 열기'}
        title={company + ' · ' + (meeting?.title ?? '회의실 열기')}
      >
        <span>
          <DoorOpen />
          {meeting ? meeting.roleIds.length + '명 회의 중' : '공용 회의실'}
        </span>
      </button>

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
  focusSeat,
  viewRoom,
  onOfficeAction,
  onSelectCompany,
  onNavigate,
  quiet,
  directRoleId,
  onLeaveDesk,
  questions,
  onLift,
  onMeeting,
  watchingMeeting,
}: PlazaProps) {
  const plan = useMemo(() => plazaPlan(tenants), [tenants]);
  const [mapAt, setMapAt] = useState<Point | null>(null);
  const mapDestination = useRef<Seat | null>(null);
  const avatar = useRef<HTMLDivElement>(null),
    visit = useRef<((index: number) => void) | null>(null);
  const action = useRef(onOfficeAction);
  useLayoutEffect(() => {
    action.current = onOfficeAction;
  }, [onOfficeAction]);
  const act = useCallback<OfficeAction>((suite, ...args) => action.current(suite, ...args), []);
  const [focus, setFocus] = useState<{ owner: string; key: string } | null>(null);
  const selected = focus?.owner === projectId ? focus.key : null;
  const set = useCallback(
    (key: string | null) => setFocus(key ? { owner: projectId, key } : null),
    [projectId],
  );
  const { host, track, scene, camera, tools, cmd } = usePlazaCamera({
    plan,
    projectId,
    viewRoom,
    clear: setFocus,
  });
  const mine = plan.suites.find((s) => s.projectId === projectId)!;
  // One physical table per hub. Prioritize the selected company, then
  // fill remaining hubs with nearby companies using project-scoped IDs.
  const tables = useMemo(() => {
    const map = new Map<number, { suite: Suite; meeting: LiveTable }>();
    for (const suite of [mine, ...plan.suites.filter((s) => s !== mine)]) {
      const meeting = otherActivity.get(suite.projectId)?.meeting;
      if (!meeting) continue;
      const center = suite.x + suite.width / 2;
      const hub = plan.hubs
        .filter((h) => !map.has(h.x))
        .sort((a, b) => Math.abs(a.x + 128 - center) - Math.abs(b.x + 128 - center))[0];
      if (hub) map.set(hub.x, { suite, meeting });
    }
    return map;
  }, [plan, mine, otherActivity]);
  const watchedHub = watchingMeeting
    ? Array.from(tables).find(([, value]) => value.suite === mine)?.[0]
    : undefined;
  useLayoutEffect(() => {
    camera.current.table?.(watchedHub === undefined ? undefined : watchedHub + 128);
  }, [watchedHub, camera, plan.width, plan.height, plan.origin.x, plan.origin.y]);
  const attendees = useMemo(
    () =>
      Array.from(tables, ([x, { suite, meeting }]) =>
        meeting.participants.map((role, index): Attendee => ({
          role,
          key: suite.projectId + '/' + role.id,
          projectId: suite.projectId,
          hub: x + 128,
          index,
          roomId: meeting.id,
          desk: plan.desks.find((d) => d.projectId === suite.projectId && d.role?.id === role.id),
          speaking: meeting.speaker === role.id,
        })),
      ).flat(),
    [tables, plan],
  );
  const { actors, away, back } = useMeetingWalk(plan, true, attendees, (a) => {
    const table = tables.get(a.hub - 128);
    if (table) act(table.suite, 'room', a.roomId);
  });
  const enter = (hub: number) => {
    const table = tables.get(hub);
    if (table) act(table.suite, 'room', table.meeting.id);
    else onMeeting();
  };
  const stations = useMemo<DeskActivity[]>(() => {
    const companies = new Map(
      plan.suites.map((suite) => {
        const data = otherActivity.get(suite.projectId);
        return [
          suite.projectId,
          { suite, activity: indexActivity(data?.tasks ?? []), meeting: data?.meeting },
        ];
      }),
    );
    return plan.desks.map((d) => {
      const { suite, activity, meeting } = companies.get(d.projectId)!;
      const role = d.role;
      return {
        ...d,
        role,
        suite,
        company: suite.name,
        ...activity(role),
        away: !!(
          role &&
          meeting &&
          attendees.some((a) => a.projectId === d.projectId && a.role.id === role.id)
        ),
      };
    });
  }, [plan, otherActivity, attendees]);
  const active = stations.find((d) => d.key === selected);
  const chattingHere = active?.projectId === projectId && active.role?.id === directRoleId;
  const { waypoint, navigate, point, nearby, stopHere } = useWalk({
    plan,
    avatar,
    scene,
    camera,
    onNear: set,
    onKeyboardMove: directRoleId ? onLeaveDesk : undefined,
    nearest: (at) => plan.nearby(at)?.key ?? null,
    onInteract: (at) => {
      if (active?.away && active.role) {
        const a = away.get(active.projectId + '/' + active.role.id);
        if (a) act(active.suite, 'room', a.roomId);
      } else if (active?.role) act(active.suite, 'chat', active.role.id);
      else if (active) act(active.suite, 'seat', active.index);
      else if (plan.hubs.some((h) => Math.abs(at.x - h.x - 128) < 102)) {
        if (at.y < 302) enter(plan.hubs.find((h) => Math.abs(at.x - h.x - 128) < 102)!.x);
        if (at.y > 657) onLift();
      }
    },
  });
  useSpaceChat(quiet || !!mapAt, () => {
    const key = nearby();
    const desk = stations.find((s) => s.key === key);
    const role = desk?.role;
    if (desk && role && !desk.away) return () => act(desk.suite, 'chat', role.id);
  });
  // Wait for the modal to unmount before focusing the walking surface.
  useLayoutEffect(() => {
    if (mapAt || !mapDestination.current) return;
    const desk = mapDestination.current;
    mapDestination.current = null;
    navigate(desk.approach);
  }, [mapAt, navigate]);
  const walk = useCallback(
    (d: Seat) => {
      set(d.key);
      navigate(d.approach);
    },
    [set, navigate],
  );
  useLayoutEffect(() => {
    visit.current = (index) => {
      const d = stations.find((s) => s.projectId === projectId && s.index === index);
      if (d) walk(d);
    };
  });
  useEffect(() => {
    if (focusSeat) visit.current?.(focusSeat.index);
  }, [focusSeat]);

  function switchTo(s: Suite) {
    set(null);
    onSelectCompany(s);
    if (s === mine) camera.current.company?.();
  }

  const direction = (suite: Suite, i: number) => {
    const Status = suite.writer
      ? Feather
      : tenants.length === 2 && tenants[1].writer
        ? Gamepad2
        : Building2;
    const current = suite === mine;
    const group = stations.filter((d) => d.suite === suite && d.occupied);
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
          ({ x, y, index, style, hidden, width = 256 }) =>
            !hidden &&
            !style.removed && (
              <button
                key={index}
                className="room-sign"
                style={xy(x + width / 2, y + 16)}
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
    <>
      <section
        ref={host}
        className="campus plaza"
        aria-label="공유층. 바닥을 눌러 걷거나 끌어 둘러보세요. 휠로 확대하고 직원 곁에서 스페이스바 또는 E로 대화합니다."
      >
        <div className="campus-track" ref={track} style={{ '--length': plan.width } as CSSProperties}>
          <FloorArt plan={plan} />
          <div
            className="campus-scene"
            ref={scene}
            tabIndex={-1}
            onClick={(e) => {
              if (e.target === scene.current) {
                set(null);
                navigate(point(e));
              }
            }}
          >
            {plan.suites.map(direction)}
            {plan.hubs.map(({ x }) => (
              <Atrium
                key={x}
                x={x + 128}
                meeting={tables.get(x)?.meeting}
                company={tables.get(x)?.suite.name ?? mine.name}
                onMeeting={() => enter(x)}
                onLift={onLift}
              />
            ))}
            {stations.map((s, i) => (
              <Desk
                quiet={quiet || !!directRoleId}
                key={s.key}
                desk={plan.desks[i]}
                suite={s.suite}
                selected={selected === s.key}
                away={s.away}
                meetingId={s.role ? away.get(s.projectId + '/' + s.role.id)?.roomId : undefined}
                returning={!!s.role && back.has(s.projectId + '/' + s.role.id)}
                busy={s.active}
                review={s.review}
                chat={s.chat}
                label={s.label}
                taskTitle={s.current?.title}
                walk={walk}
                act={act}
              />
            ))}
            {!!questions?.size &&
              stations.map((s) => {
                const role = s.role;
                if (!role || s.projectId !== projectId) return null;
                const question = questions.get(role.id);
                if (!question) return null;
                return (
                  <button
                    key={s.key}
                    type="button"
                    className="desk-question"
                    style={xy(s.x - 27, s.y - 45)}
                    aria-label={deskTitle(s) + ' 질문에 답하기'}
                    aria-description={question}
                    title={question}
                    onClick={() => act(s.suite, 'chat', role.id)}
                  >
                    <span aria-hidden="true">?</span>
                  </button>
                );
              })}
            {actors}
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
        {tools(() => {
          onNavigate();
          setMapAt(stopHere());
        })}
        {active?.role && !active.away && !quiet && !chattingHere && (
          <StationCard
            s={active}
            arrived={!waypoint && !mapAt}
            close={() => set(null)}
            onRole={(id) => act(active.suite, 'profile', id)}
            onChat={(id) => act(active.suite, 'chat', id)}
            onTask={(id) => {
              if (id !== 'oversight') return act(active.suite, 'task', id);
              const mission = otherActivity.get(active.projectId)?.mission;
              if (mission) act(active.suite, 'mission', mission.id);
            }}
            onResearch={(id) => act(active.suite, 'research', id)}
            onSeat={(index) => act(active.suite, 'seat', index)}
          />
        )}
      </section>
      {mapAt && (
        <Suspense fallback={null}>
          <PlazaMap
            plan={plan}
            here={mapAt}
            projectId={projectId}
            initialKey={selected}
            away={new Set(stations.filter((s) => s.away).map((s) => s.key))}
            close={() => setMapAt(null)}
            go={(desk) => {
              mapDestination.current = desk;
              setMapAt(null);
              set(null);
            }}
          />
        </Suspense>
      )}
    </>
  );
}

export default function Plaza(props: PlazaProps) {
  // Re-spawn only when the geometry changes. Status updates and company changes keep the camera and walker.
  const shape = props.tenants.map(({ projectId, floor, roles }) => [
    pairedOffice(floor, roles)?.members.length,
    projectId,
    floor.id,
    floor.wings,
    floor.rooms.map((r) => [r.left, r.right, r.removed]),
  ]);
  return <SharedFloor key={JSON.stringify(shape)} {...props} />;
}
