import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  ChevronLeft,
  ChevronRight,
  BookOpenText,
  ClipboardList,
  DoorOpen,
  MessageCircle,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { Avatar } from './Animals.jsx';
import { useCamera } from './Camera.jsx';
import { floorPlan } from './Path.mjs';
import './campus.css';

const xy = (x, y) => ({ left: x + 'em', top: y + 'em' });
const origin = { x: 320, y: 165 };
const hotkeys = {
  w: [0, -1],
  a: [-1, 0],
  s: [0, 1],
  d: [1, 0],
  arrowup: [0, -1],
  arrowleft: [-1, 0],
  arrowdown: [0, 1],
  arrowright: [1, 0],
};
const idle = [
  '커피 리필 중',
  '새 아이디어!',
  '잠깐 스트레칭',
  '차 한 잔',
  '간식 수색 중',
  '창밖 감상 중',
];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const isTyping = (e) =>
  e.isComposing ||
  e.metaKey ||
  e.ctrlKey ||
  e.altKey ||
  e.target.closest?.('input,textarea,select,[contenteditable=true],dialog,.direct-chat') ||
  document.querySelector('dialog[open]');
export function useWalk({ avatar, scene, onNear, onInteract, plan, camera }) {
  const { route, passable, desks } = plan;
  const position = useRef(plan.origin || origin),
    destination = useRef([]),
    pressed = useRef(new Set()),
    [waypoint, setWaypoint] = useState(null),
    frame = useRef();
  const interact = useRef();
  useLayoutEffect(() => {
    interact.current = onInteract;
  });
  const navigate = (end) => {
    if (!end) return;
    const steps = route(position.current, end);
    destination.current = steps;
    setWaypoint(steps.at(-1));
    frame.current?.();
  };
  useEffect(() => {
    let raf = 0,
      previous = 0;
    const keys = pressed.current;
    function tick(time) {
      raf = 0;
      let delta = Math.min(0.05, (time - previous) / 1000 || 0.016);
      previous = time;
      let at = position.current,
        dx = 0,
        dy = 0;
      for (const key of keys) {
        dx += hotkeys[key][0];
        dy += hotkeys[key][1];
      }
      if (dx || dy) {
        const dist = (delta * (plan.origin ? 214 : 99)) / Math.hypot(dx, dy);
        const nextX = { x: at.x + dx * dist, y: at.y };
        if (passable(nextX)) at = nextX;
        const nextY = { x: at.x, y: at.y + dy * dist };
        if (passable(nextY)) at = nextY;
      } else {
        const steps = destination.current;
        while (delta > 0 && steps.length) {
          const next = steps[0],
            d = distance(at, next),
            speed = plan.origin ? 395 : 189;
          if (d <= speed * delta) {
            at = steps.shift();
            delta -= d / speed;
            if (!steps.length) setWaypoint(null);
          } else {
            const f = (speed * delta) / d;
            at = { x: at.x + (next.x - at.x) * f, y: at.y + (next.y - at.y) * f };
            break;
          }
        }
      }
      const node = avatar.current;
      if (!node) return;
      if (position.current.x !== at.x)
        node.style.setProperty('--face', at.x < position.current.x ? -1 : 1);
      position.current = at;
      camera.current.follow?.(at.x, at.y);
      node.style.left = at.x + 'em';
      node.style.top = at.y + 'em';
      const walking = !!(keys.size || destination.current.length);
      node.classList.toggle('walking', walking);
      if (walking) raf = requestAnimationFrame(tick);
      else {
        previous = 0;
        const nearest = plan.nearby
          ? plan.nearby(at)
          : desks.find((s) => distance(at, { x: s.x, y: s.y + 12 }) < 32);
        onNear(nearest?.key ?? nearest?.index ?? null);
      }
    }
    const start = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    frame.current = start;
    if (destination.current.length) start();
    const halt = () => {
      keys.clear();
    };
    const down = (e) => {
      if (isTyping(e)) return;
      const key = e.key.toLowerCase();
      if (key === 'e' && !e.repeat) {
        interact.current(position.current);
        return;
      }
      if (key === 'escape') {
        onNear(null);
        return;
      }
      if (!Object.hasOwn(hotkeys, key)) return;
      e.preventDefault();
      if (keys.has(key)) return;
      destination.current = [];
      setWaypoint(null);
      keys.add(key);
      onNear(null);
      start();
    };
    const up = (e) => keys.delete(e.key.toLowerCase());
    window.addEventListener('blur', halt);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', halt);
      cancelAnimationFrame(raf);
      frame.current = null;
      keys.clear();
    };
  }, [avatar, onNear, camera, desks, passable, plan]);
  return {
    waypoint,
    navigate,
    point: (e) => {
      const r = scene.current.getBoundingClientRect();
      return {
        x: ((plan.width || 640) * (e.clientX - r.left)) / r.width,
        y: ((plan.height || 344) * (e.clientY - r.top)) / r.height,
      };
    },
  };
}
export function StationCard({ s, close, onRole, onTask, onChat, onAssign, onResearch, onSeat }) {
  const id = s.role.id;
  return (
    <div
      className={'station-card ' + (s.y > (s.projectId ? 374 : 170) ? 'above' : 'below')}
      style={{
        '--spot': s.y,
        left: 'clamp(153px, var(--map-x) + var(--unit) * ' + s.x + ', 100% - 153px)',
        top: 'calc(var(--map-y) + var(--unit) * ' + s.y + ')',
      }}
      role="region"
      aria-label={s.role.name + ' 바로가기'}
    >
      <div>
        <button onClick={() => onRole(id)}>
          <Avatar id={id} look={s.role.look} size={26} />
          {s.role.name}
        </button>
        <small>{s.label}</small>
        <button onClick={close} aria-label="바로가기 닫기">
          <X />
        </button>
      </div>
      <p>
        {s.company && <b>{s.company} · </b>}
        {s.current?.title || s.role.description}
      </p>
      <div className="station-links">
        <button onClick={() => onChat(id)}>
          <MessageCircle />
          대화
        </button>
        <button onClick={() => onAssign(id)}>
          <Send />
          업무 맡기기
        </button>
        <button
          title="업무 기록"
          aria-label="업무 기록"
          onClick={() => (s.record ? onTask(s.record.id) : onRole(id))}
        >
          <ClipboardList />
        </button>
        <button title="조사" aria-label="조사" onClick={() => onResearch(id)}>
          <BookOpenText />
        </button>
        <button title="자리 변경" aria-label="자리 변경" onClick={() => onSeat(s.index)}>
          <Armchair />
        </button>
      </div>
    </div>
  );
}
export default function Campus({
  roles,
  tasks,
  activity,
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
}) {
  const plan = useMemo(() => floorPlan(wings, interiors), [wings, interiors]);
  const desks = plan.desks;
  const avatar = useRef();
  const [selected, set] = useState(null);
  const stations = desks.map((d) => ({
    ...d,
    role: roles[d.index],
    ...(roles[d.index] ? activity(tasks, roles[d.index]) : {}),
  }));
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
    onInteract: (at) => {
      const s = stations.find((s) => s.index === selected);
      if (s?.role) onChat(s.role.id);
      else if (s) onSeat(s.index);
      else if (at.x > 240 && at.x < 400 && at.y < 141) onMeeting();
      else if (at.y > 277 && at.x > 296 && at.x < 344) onLift();
    },
  });
  const walk = (s) => {
    set(s.index);
    navigate({ x: s.x + (s.x < 320 ? -1 : 1) * 29, y: s.y + 15 });
  };
  const visit = useRef();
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
          <button className="campus-meet ais-meeting" onClick={onMeeting} style={xy(320, 94)}>
            {occupants.map((r, i) => (
              <i
                key={r.id}
                className={'seated' + (r.id === speaker ? ' speaker' : '')}
                style={xy(16 + 34 * (i % 3), i < 3 ? -6 : 31)}
              >
                <Avatar id={r.id} look={r.look} size="100%" transparent />
              </i>
            ))}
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
            const away = occupants.some((r) => r.id === role?.id);
            const state = away ? 'busy' : s.active ? 'busy' : s.review ? 'mail' : '';
            return (
              <button
                type="button"
                key={index}
                style={{ ...xy(x, y), '--phase': -(index * 1.82) + 's' }}
                className={'campus-desk ' + state + (role ? '' : ' vacant')}
                aria-label={role ? role.name + ' 자리' : index + 1 + '번 빈자리'}
                aria-pressed={selected === index}
                onClick={() => (role ? walk(s) : onSeat(index))}
                onDoubleClick={() => role && onChat(role.id)}
              >
                {role ? (
                  <>
                    {!away && (
                      <div className="campus-animal">
                        <Avatar id={role.id} look={role.look} size="100%" transparent />
                      </div>
                    )}
                    <span className="plaque">
                      {state && <i />}
                      {role.name}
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
      {active?.role && !quiet && (
        <StationCard s={active} {...rest} onChat={onChat} onSeat={onSeat} close={() => set(null)} />
      )}
    </section>
  );
}
