import { ProviderBadge } from './ProviderBadge.tsx';
import { useMeetingWalk } from './MeetingWalk.tsx';
import { indexActivity } from './Activity.ts';
import { useMemo, useRef, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, DoorOpen, Plus } from 'lucide-react';
import { Avatar } from './Animals.tsx';
import { useCamera } from './Camera.tsx';
import { floorPlan } from './Path.ts';
import { useWalk, StationCard, origin } from './WalkSurface.tsx';
import type { Slot, OfficeProps } from './model.ts';

const xy = (x: number, y: number) => ({ left: x + 'em', top: y + 'em' });
const idle = [
  '커피 리필 중',
  '새 아이디어!',
  '잠깐 스트레칭',
  '차 한 잔',
  '간식 수색 중',
  '창밖 감상 중',
];
export default function Campus({
  roles,
  tasks,
  focusSeat,
  onMeeting,
  onSeat,
  onChat,
  onLift,
  floorIndex = 0,
  wings,
  interiors,
  viewRoom,
  onDecorate,
  quiet,
  occupants = [],
  speaker,
  ...rest
}: OfficeProps) {
  const plan = useMemo(() => floorPlan(wings, interiors), [wings, interiors]);
  const desks = plan.desks;
  const avatar = useRef<HTMLDivElement>(null);
  const [selected, set] = useState<number | null>(null);
  const stations = useMemo(() => {
    const activity = indexActivity(tasks);
    return desks.map((d) => ({
      ...d,
      role: roles[d.index],
      ...activity(roles[d.index]),
    }));
  }, [desks, roles, tasks]);
  const attendance = useMemo(
    () =>
      occupants.map((role, index) => ({
        key: role.id,
        projectId: rest.projectId,
        role,
        desk: stations.find((station) => station.role?.id === role.id),
        hub: 320,
        index,
        roomId: rest.otherActivity.get(rest.projectId)?.meeting?.id ?? '',
        speaking: speaker === role.id,
      })),
    [stations, occupants, speaker, rest.otherActivity, rest.projectId],
  );
  const { actors, away: atMeeting, back } = useMeetingWalk(plan, false, attendance, onMeeting);
  const seats = roles.map((r) => (r ? '1' : '0')).join('');
  const { camera, scroll, host, canvas, scene, track } = useCamera({
    plan,
    seats,
    floorIndex,
    interiors,
    viewRoom,
    set,
  });
  const { waypoint, navigate, point } = useWalk({
    plan,
    camera,
    avatar,
    scene,
    onNear: set,
    nearest: (at) => desks.find((s) => Math.hypot(at.x - s.x, at.y - s.y - 12) < 32)?.index ?? null,
    onInteract: (at) => {
      const s = stations.find((s) => s.index === selected);
      if (s?.role && atMeeting.has(s.role.id)) onMeeting();
      else if (s?.role) onChat(s.role.id);
      else if (s) onSeat(s.index);
      else if (at.x > 240 && at.x < 400 && at.y < 141) onMeeting();
      else if (at.y > 277 && at.x > 296 && at.x < 344) onLift();
    },
  });
  const walk = (s: Slot) => {
    set(s.index);
    navigate({ x: s.x + (s.x < 320 ? -1 : 1) * 29, y: s.y + 15 });
  };
  const visit = useRef(walk);
  useLayoutEffect(() => {
    visit.current = walk;
  });
  useEffect(() => {
    const chosen = desks.find((s) => s.index === focusSeat?.index);
    if (chosen) visit.current(chosen);
  }, [focusSeat, desks]);
  const active = stations.find((s) => s.index === selected);
  return (
    <section
      ref={host}
      className="campus"
      aria-label="숲속 스튜디오. 바닥을 누르거나 방향키로 걷고 직원 옆에서 E로 대화합니다."
    >
      <div className="campus-track" ref={track}>
        <canvas ref={canvas} aria-hidden="true" />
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
          {plan.rooms.map(({ x, y, index }) => {
            const room = interiors[index];
            if (room.removed) return null;
            return (
              <button
                key={index}
                className="room-sign"
                style={xy(x + 96, y + 12)}
                title={room.name + ' 꾸미기'}
                aria-label={room.name + ' 꾸미기'}
                onClick={() => onDecorate(index)}
              >
                <span>{room.name}</span>
              </button>
            );
          })}
          <button
            className={'campus-meet ais-meeting' + (occupants.length ? ' is-live' : '')}
            onClick={onMeeting}
            style={xy(320, 94)}
          >
            <span>
              <DoorOpen />
              {occupants.length ? occupants.length + '명 회의 중' : '회의실'}
            </span>
          </button>
          <button className="campus-lift" style={xy(320, 303)} onClick={onLift}>
            <span>↕ 층 이동</span>
          </button>
          {stations.map((s) => {
            const { role, index, x, y } = s;
            const away = !!role && atMeeting.has(role.id);
            const returning = !!role && back.has(role.id);
            const state = away ? 'busy' : s.active ? 'busy' : s.review ? 'mail' : '';
            return (
              <button
                type="button"
                key={index}
                style={{ ...xy(x, y), '--phase': -(index * 1.82) + 's' } as CSSProperties}
                className={'campus-desk ' + state + (role ? '' : ' vacant')}
                title={role?.name}
                aria-label={role ? role.name + ' 자리' : index + 1 + '번 빈자리'}
                aria-pressed={selected === index}
                onClick={() => (away ? onMeeting() : role ? walk(s) : onSeat(index))}
                onDoubleClick={() => !away && role && onChat(role.id)}
              >
                {role ? (
                  <>
                    {!away && !returning && (
                      <div className="campus-animal">
                        <Avatar id={role.id} look={role.look} size="100%" transparent />
                      </div>
                    )}
                    <span className="plaque">
                      <span className="desk-name">
                        {state && <i />}
                        {role.name}
                      </span>
                      <ProviderBadge projectId={rest.projectId} role={role} />
                    </span>
                    {state ? (
                      <span className="desk-signal">
                        {away ? '회의 중' : s.active ? (s.chat ? '대화 중' : '작업 중') : '보고 도착'}
                      </span>
                    ) : (
                      !quiet &&
                      index % 2 === 0 && (
                        <span className="desk-signal idle">{idle[(index / 2) % idle.length]}</span>
                      )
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
          })}
          {actors}
          {waypoint && <i className="where" style={xy(waypoint.x, waypoint.y)} />}
          <div className="campus-me" ref={avatar} style={xy(origin.x, origin.y)}>
            <Avatar id="director" size="100%" transparent />
            <b>나</b>
          </div>
        </div>
      </div>
      {(plan.left !== 0 || plan.right !== 0) && (
        <>
          <button
            className="pan-west"
            title="왼쪽 방 보기"
            aria-label="왼쪽 방 보기"
            onClick={() => scroll(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="pan-east"
            title="오른쪽 방 보기"
            aria-label="오른쪽 방 보기"
            onClick={() => scroll(1)}
          >
            <ChevronRight />
          </button>
        </>
      )}
      {active?.role && !atMeeting.has(active.role.id) && !quiet && (
        <StationCard s={active} {...rest} onChat={onChat} onSeat={onSeat} close={() => set(null)} />
      )}
    </section>
  );
}
