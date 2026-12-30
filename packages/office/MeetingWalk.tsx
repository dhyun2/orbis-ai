import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from './Animals.tsx';
import { updateStride, resetStride } from './SpriteStride.ts';
import { meetingPath } from './MeetingPath.ts';
import type { Point, OfficeRole } from './model.ts';
import { compactRoleName, ProviderBadge, useProvider, providerName } from './ProviderBadge.tsx';
import './meeting-walk.css';

export interface Attendee {
  key: string;
  projectId: string;
  role: OfficeRole;
  desk?: Point;
  hub: number;
  index: number;
  roomId: string;
  speaking: boolean;
}
type Routes = Parameters<typeof meetingPath>[0];

// Keep an actor visible until the return trip ends. Their seat must not
// gain a second copy of them while they are still crossing the corridor.
export function useMeetingWalk(
  plan: Routes,
  plaza: boolean,
  attending: Attendee[],
  open: (a: Attendee) => void,
) {
  const [previous, remember] = useState(attending);
  const [returning, setReturning] = useState<Attendee[]>([]);
  if (previous !== attending) {
    const next = new Set(attending.map((a) => a.key));
    const leaving = [...returning, ...previous].filter((a) => !next.has(a.key));
    if (leaving.length || returning.length) setReturning(leaving);
    remember(attending);
  }
  const home = useCallback(
    (key: string) => setReturning((current) => current.filter((a) => a.key !== key)),
    [],
  );
  const away = new Map(attending.map((a) => [a.key, a]));
  const back = new Set(returning.map((a) => a.key));
  const actors = [...attending, ...returning].map((a) => (
    <Walker
      key={a.key}
      person={a}
      plan={plan}
      plaza={plaza}
      returning={back.has(a.key)}
      home={home}
      open={open}
    />
  ));
  return { away, back, actors };
}
function Walker({
  person,
  plan,
  plaza,
  returning,
  home,
  open,
}: {
  person: Attendee;
  plan: Routes;
  plaza: boolean;
  returning: boolean;
  home: (key: string) => void;
  open: (a: Attendee) => void;
}) {
  const { role, desk, hub, index, key, speaking } = person;
  const x = desk?.x,
    y = desk?.y;
  const path = useMemo(
    () =>
      meetingPath(plan, plaza, hub, index, x === undefined || y === undefined ? undefined : { x, y }),
    [plan, plaza, hub, index, x, y],
  );
  const node = useRef<HTMLButtonElement>(null),
    travel = useRef(0);
  useLayoutEffect(() => {
    const el = node.current!;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0,
      prev = 0;
    // Distance, not time, controls the pose. Reversing mid-walk retraces
    // the same route even if a round ends before everyone arrives.
    const speed = Math.max(plaza ? 265 : 144, path.total / 3.25);
    const draw = (time: number) => {
      const dt = prev ? Math.min(0.08, (time - prev) / 1000) : 0;
      prev = time;
      const a = path.position(travel.current);
      const target = returning ? 0 : path.total;
      const step = dt * speed;
      travel.current = media.matches
        ? target
        : returning
          ? Math.max(0, travel.current - step)
          : Math.min(target, travel.current + step);
      const b = path.position(travel.current);
      el.style.transform = 'translate3d(' + b.x + 'em,' + b.y + 'em,0) translate(-50%,-91%)';
      if (travel.current === target) {
        resetStride(el);
        el.dataset.motion = returning ? 'home' : 'seated';
        if (returning) home(key);
        return;
      }
      el.dataset.motion = returning ? 'returning' : 'arriving';
      updateStride(el, b.x - a.x, b.y - a.y, plaza ? 32 : 19);
      frame = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [home, key, path, plaza, returning]);
  const name = compactRoleName(role);
  const config = useProvider(person.projectId, role);
  const label =
    role.name +
    (returning ? ' · 자리로 돌아가는 중' : speaking ? ' · 발언 중 · 회의 보기' : ' · 회의 보기');
  return (
    <button
      type="button"
      ref={node}
      className="meeting-walker"
      aria-label={label}
      title={label + ' · ' + providerName(config.provider)}
      data-long={name.length > 2}
      data-speaker={!returning && speaking}
      disabled={returning}
      onClick={() => open(person)}
    >
      <Avatar moving id={role.id} look={role.look} size="100%" transparent />
      <span aria-hidden="true" className="walker-plate">
        <strong>{name}</strong>
        <ProviderBadge role={role} projectId={person.projectId} />
      </span>
      {!returning && speaking && (
        <i aria-hidden="true">
          <b />
          <b />
          <b />
        </i>
      )}
    </button>
  );
}
