import { resetStride, updateStride } from './SpriteStride.ts';
import {
  useLayoutEffect,
  useState,
  useRef,
  useEffect,
  useCallback,
  type RefObject,
  type MouseEvent,
  type CSSProperties,
} from 'react';
import { Armchair, BookOpenText, ClipboardList, MessageCircle, Send, X } from 'lucide-react';
import { Avatar } from './Animals.tsx';
import type { Point, Slot, Activity, StaffActions, Occupant } from './model.ts';
import './campus.css';

interface WalkOptions<Key> {
  avatar: RefObject<HTMLDivElement | null>;
  scene: RefObject<HTMLDivElement | null>;
  camera: RefObject<{ follow?: (x: number, y: number) => void }>;
  onNear: (id: Key | null) => void;
  onInteract: (at: Point) => void;
  nearest: (at: Point) => Key | null;
  plan: {
    route: (a: Point, b: Point) => Point[];
    passable: (at: Point) => boolean;
    origin?: Point;
    width?: number;
    height?: number;
  };
}

type CardProps = StaffActions & {
  close: () => void;
  s: Slot & Activity & { projectId?: string; company?: string; role: Occupant };
};

export const origin = { x: 320, y: 165 };
const hotkeys: Record<string, [number, number]> = {
  w: [0, -1],
  a: [-1, 0],
  s: [0, 1],
  d: [1, 0],
  arrowup: [0, -1],
  arrowleft: [-1, 0],
  arrowdown: [0, 1],
  arrowright: [1, 0],
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const isTyping = (e: KeyboardEvent) =>
  e.isComposing ||
  e.metaKey ||
  e.ctrlKey ||
  e.altKey ||
  (e.target instanceof Element &&
    e.target.closest('input,textarea,select,[contenteditable=true],dialog,.direct-chat')) ||
  document.querySelector('dialog[open]');
export function useWalk<Key>({
  avatar,
  scene,
  onNear,
  onInteract,
  nearest,
  plan,
  camera,
}: WalkOptions<Key>) {
  const { route, passable } = plan;
  const position = useRef<Point>(plan.origin || origin),
    destination = useRef<Point[]>([]),
    pressed = useRef(new Set<string>()),
    [waypoint, setWaypoint] = useState<Point | null>(null),
    frame = useRef<(() => void) | null>(null);
  const interact = useRef({ onInteract, nearest });
  useLayoutEffect(() => {
    interact.current = { onInteract, nearest };
  });
  const navigate = useCallback(
    (end: Point) => {
      const steps = route(position.current, end);
      destination.current = steps;
      setWaypoint(steps.at(-1) ?? null);
      frame.current?.();
    },
    [route],
  );
  useEffect(() => {
    let raf = 0,
      previous = 0;
    const keys = pressed.current,
      walker = avatar.current;
    function tick(time: number) {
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
            at = next;
            steps.shift();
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
      const walking = !!(keys.size || destination.current.length);
      if (walking)
        updateStride(node, at.x - position.current.x, at.y - position.current.y, plan.origin ? 49 : 30);
      else resetStride(node);
      position.current = at;
      camera.current.follow?.(at.x, at.y);
      node.style.left = at.x + 'em';
      node.style.top = at.y + 'em';

      if (walking) raf = requestAnimationFrame(tick);
      else {
        previous = 0;
        onNear(interact.current.nearest(at));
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
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const key = e.key.toLowerCase();
      if (key === 'e' && !e.repeat) {
        interact.current.onInteract(position.current);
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
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('blur', halt);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', halt);
      cancelAnimationFrame(raf);
      if (walker) resetStride(walker);
      frame.current = null;
      keys.clear();
    };
  }, [avatar, onNear, camera, passable, plan]);
  return {
    waypoint,
    navigate,
    point: (e: MouseEvent<HTMLElement>) => {
      const r = scene.current!.getBoundingClientRect();
      return {
        x: ((plan.width || 640) * (e.clientX - r.left)) / r.width,
        y: ((plan.height || 344) * (e.clientY - r.top)) / r.height,
      };
    },
  };
}
export function StationCard({
  s,
  close,
  onRole,
  onTask,
  onChat,
  onAssign,
  onResearch,
  onSeat,
}: CardProps) {
  if (!s.role) return null;
  const id = s.role.id;
  return (
    <div
      className={'station-card ' + (s.y > (s.projectId ? 374 : 170) ? 'above' : 'below')}
      style={
        {
          '--spot': s.y,
          left: 'clamp(153px, var(--map-x) + var(--unit) * ' + s.x + ', 100% - 153px)',
          top: 'calc(var(--map-y) + var(--unit) * ' + s.y + ')',
        } as CSSProperties
      }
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
