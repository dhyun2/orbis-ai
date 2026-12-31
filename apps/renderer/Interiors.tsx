import type { Props, Select, ModalDetails } from './context.ts';
import type { Floor, Role } from '@studio/contracts';
type Interior = Floor['rooms'][number];
type Direction = Floor['wings'][number];
type Confirmation =
  | { op: 'remove'; moves: ReturnType<typeof roomMoves> }
  | { op: 'shrink'; moves?: never };

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Plus,
  RotateCcw,
  Undo2,
  BookOpenText,
  DoorOpen,
  Coffee,
  ArrowLeft,
  ArrowRight,
  Armchair,
  Trash2,
  Shrink,
} from 'lucide-react';
import {
  floorFinishes,
  furniture,
  maxWings,
  pairedOffice,
  roomDefaults,
  roomMoves,
  removableWing,
  roomThemes,
  validInterior,
  wingWidth,
} from '@studio/contracts';
import { Avatar } from '@studio/office';
import { floorPlan, paintRoomPreview, plazaPlan, paintPlaza } from '@studio/office/interiors';
import './interiors.css';

function Preview({ room, lower }: { room: Interior; lower: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!ctx || !c) return;
    ctx.clearRect(0, 0, c.width, c.height);
    paintRoomPreview(ctx, room, lower);
  }, [room, lower]);
  return <canvas width="193" height="129" aria-label="선택한 방 미리보기" ref={canvas} />;
}

function TeamPreview({ floor, roles, room }: { floor: Floor; roles: Role[]; room: Interior }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const plan = useMemo(() => {
    // Only the original bays are needed to draw the shared office preview.
    const seats = floor.seats.slice(0, 12);
    const byId = new Map(roles.map((r) => [r.id, r]));
    return plazaPlan([
      {
        projectId: floor.id,
        name: floor.name,
        writer: false,
        floor: { ...floor, seats, rooms: [room, ...floor.rooms.slice(1, 4)], wings: [] },
        roles: seats.map((id) => (id ? (byId.get(id) ?? null) : null)),
      },
    ]);
  }, [floor, roles, room]);
  const slot = plan.suites[0].rooms[0];
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.translate(-slot.x, -slot.y);
    paintPlaza(ctx, plan);
    ctx.restore();
  }, [plan, slot]);
  return (
    <div className="team-preview">
      <canvas width={512} height={272} ref={canvas} aria-label="선택한 방 미리보기" />
      {slot.desks.map(
        ({ key, x, y, role }) =>
          role && (
            <span
              key={key}
              title={role.name}
              style={{ left: ((x - slot.x) * 100) / 512 + '%', top: ((y - slot.y) * 100) / 272 + '%' }}
            >
              <Avatar id={role.id} look={role.look} size="100%" transparent />
            </span>
          ),
      )}
    </div>
  );
}

export function Interiors({
  p,
  floorId,
  start = 0,
  act,
  busy,
  show,
  onDone,
  open,
}: Props<'p' | 'act' | 'busy' | 'show' | 'open'> & Pick<ModalDetails, 'floorId' | 'start' | 'onDone'>) {
  const base = p.floors.find((f) => f.id === floorId) ?? p.floors[0];
  const paired = pairedOffice(base, p.roles);
  const [original] = useState(() =>
    paired
      ? { ...base, rooms: base.rooms.map((r, i) => (i === 0 ? { ...r, name: paired.name } : r)) }
      : base,
  );
  const [rooms, setRooms] = useState(original.rooms);
  const [selected, choose] = useState(start);
  const index = paired && selected === 1 ? 0 : selected;
  const wide = index === 0 && paired;
  const [confirmation, ask] = useState<Confirmation | null>(null);
  const bays = rooms.filter((r) => !r.removed).length;
  const changed =
    rooms.length !== original.rooms.length ||
    rooms.some((r, i) => JSON.stringify(r) !== JSON.stringify(original.rooms[i]));
  const [steps, setSteps] = useState<{ direction: Direction; previous: number }[]>([]);
  const add = steps.map((step) => step.direction);
  const room = rooms[index];
  const wings = [...original.wings, ...add];
  const plan = floorPlan(wings);
  const atLimit = wings.length === maxWings;
  const endSeat = wide ? 6 : index * 3 + 3;
  const seats = base.seats
    .slice(index * 3, endSeat)
    .map((id) => p.roles.find((r) => r.id === id)?.name)
    .filter(Boolean);
  function change(patch: Partial<Interior>) {
    setRooms(rooms.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  function extend(direction: Direction) {
    if (atLimit) return;
    const first = rooms.length;
    setRooms([...rooms, roomDefaults(first), roomDefaults(first + 1)]);
    setSteps([...steps, { direction, previous: index }]);
    choose(first);
  }
  function undo() {
    setSteps(steps.slice(0, -1));
    setRooms(rooms.slice(0, -2));
    if (index >= rooms.length - 2) choose(steps.at(-1)?.previous ?? 0);
  }
  function editRoom(op: Confirmation['op'] | 'restore', fresh = false) {
    if (wide) return;
    const revision = original.revision ?? 0;
    act(
      'editRoom',
      { floorId: base.id, index, revision, op, fresh, moves: confirmation?.moves },
      () => {
        open(null);
        onDone?.(op === 'shrink' ? Math.min(index, rooms.length - 3) : index);
        show(
          op === 'remove'
            ? '방을 공용 공간으로 바꿨어요. 꾸미기에서 복원할 수 있어요.'
            : op === 'shrink'
              ? '확장 구역을 접었어요.'
              : fresh
                ? '새 방을 만들었어요.'
                : '방을 복원했어요.',
        );
      },
    );
  }
  function save() {
    const bad = rooms.findIndex((r) => !validInterior(r));
    if (bad !== -1) {
      choose(bad);
      return;
    }
    act(
      add.length ? 'extend' : 'decorate',
      { floorId: base.id, revision: original.revision ?? 0, rooms, add },
      () => {
        open(null);
        onDone?.(index);
        show(
          add.length
            ? base.name + '에 방 ' + add.length * 2 + '개와 ' + add.length * 6 + '석을 추가했어요.'
            : '방을 꾸몄어요.',
        );
      },
    );
  }
  const lower = plan.rooms[index].y > 100;
  const col = (x: number) => 1 + (x - 40 - plan.left) / wingWidth - (paired && x > 224 ? 1 : 0);
  const hub = paired ? wings.length + 3 : col(224);
  const reset = () => change(original.rooms[index] ?? roomDefaults(index));
  if (confirmation) {
    const { op, moves } = confirmation;
    const shrink = op === 'shrink';
    return (
      <div className="interiors">
        <section className="room-question">
          <h2>{shrink ? '이 확장 구역을 접을까요?' : '‘' + room.name + '’ 방을 삭제할까요?'}</h2>
          {shrink ? (
            <p>
              비워 둔 위아래 두 칸과 저장한 꾸미기를 지워 층 너비를 줄여요. 뒤에 추가한 방은 책상 번호가
              6개씩 당겨져요. 직원과 배정된 방은 그대로예요.
            </p>
          ) : (
            <>
              <p>
                명패와 책상 3개가 사라지고 누구나 걸어 다닐 수 있는 공용 공간이 돼요. 꾸미기는 복원할 수
                있어요.
              </p>
              {moves.length > 0 ? (
                <>
                  <b>직원 {moves.length}명은 다음 자리로 이동해요.</b>
                  <ul>
                    {moves.map((m) => {
                      const floor = p.floors.find((f) => f.id === m.floorId);
                      const shared = floor && m.index < 6 && pairedOffice(floor, p.roles);
                      const destination = floor
                        ? floor.name +
                          ' · ' +
                          (shared ? shared.name : floor.rooms[Math.floor(m.index / 3)].name)
                        : '새 층 추가';
                      return (
                        <li key={m.id}>
                          <strong>{p.roles.find((r) => r.id === m.id)?.name}</strong>
                          <ArrowRight />
                          {destination} {m.index + 1}번
                        </li>
                      );
                    })}
                  </ul>
                  <small>직원과 업무 기록은 유지돼요. 방을 복원해도 이동한 자리는 그대로예요.</small>
                </>
              ) : (
                <small>이동할 직원이 없어요.</small>
              )}
            </>
          )}
        </section>
        <div className="studio-confirm">
          <small>{base.name}</small>
          <button className="secondary" disabled={busy} onClick={() => ask(null)}>
            취소
          </button>
          <button className="primary remove-confirm" disabled={busy} onClick={() => editRoom(op)}>
            {shrink ? '축소 확정' : '삭제 확정'}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="interiors">
      <div className="floor-summary">
        <b>
          {p.floors.indexOf(base) + 1}F　{base.name}
        </b>
        <span>
          {bays - (paired ? 1 : 0)}개 방 · {bays * 3}석
        </span>
        {add.length > 0 && (
          <button disabled={busy} onClick={undo}>
            <Undo2 />
            확장 취소
          </button>
        )}
        <small>{atLimit ? '이 층은 최대 크기예요.' : '한쪽을 넓히면 방 2개와 6석이 생겨요.'}</small>
      </div>
      <div className="blueprint">
        <button
          className="extend"
          disabled={atLimit || busy}
          aria-label="왼쪽 확장"
          onClick={() => extend('left')}
        >
          <Plus />
          <span>
            <ArrowLeft />
            왼쪽
          </span>
        </button>
        <div
          className="floor-sketch"
          style={{ gridTemplateColumns: 'repeat(' + (wings.length + 3) + ', minmax(0,1fr))' }}
        >
          <span style={{ gridColumn: hub, gridRow: 1 }} title="회의실">
            <DoorOpen />
          </span>
          <span style={{ gridColumn: hub, gridRow: 2 }} title="라운지">
            <Coffee />
          </span>
          {plan.rooms.map(({ x, y, index: i }) => {
            if (paired && i === 1) return null;
            const combined = paired && i === 0;
            const r = rooms[i];
            const name = r.name.trim() || '이름 입력';
            const label = r.removed
              ? '＋ 방'
              : wings.length >= 5 && name === '작업실 ' + (i + 1)
                ? i + 1 + '실'
                : name;
            const title = r.removed
              ? i + 1 + '번 공용 공간 · 방 복원 또는 추가'
              : name + ' · ' + (i * 3 + 1) + '~' + (combined ? 6 : i * 3 + 3) + '번 자리';
            return (
              <button
                key={i}
                className={r.removed ? 'open-plot' : undefined}
                style={
                  {
                    gridColumn: combined ? col(x) + ' / span 2' : col(x),
                    gridRow: y > 100 ? 2 : 1,
                    '--tint': r.accent
                      ? 'color-mix(in srgb,' + r.accent + ',white 44%)'
                      : roomThemes[r.theme][2],
                  } as React.CSSProperties
                }
                title={title}
                aria-label={title}
                aria-pressed={i === index}
                onClick={() => choose(i)}
              >
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <button
          className="extend"
          disabled={atLimit || busy}
          aria-label="오른쪽 확장"
          onClick={() => extend('right')}
        >
          <Plus />
          <span>
            오른쪽
            <ArrowRight />
          </span>
        </button>
      </div>
      <div className="studio-tray">
        <div>
          <div className="studio-preview">
            {wide ? (
              <TeamPreview floor={base} roles={p.roles} room={room} />
            ) : (
              <Preview room={room.removed ? { ...room, removed: false } : room} lower={lower} />
            )}
            <strong>{room.removed ? '복원 미리보기 · ' + room.name : room.name || '이름 입력'}</strong>
          </div>
          <div className="room-occupants">
            <Armchair />
            {index * 3 + 1}~{endSeat}번　
            <span title={seats.join(', ')}>
              {wide
                ? '팀장 1명 · 팀원 ' + wide.members.length + '명'
                : room.removed
                  ? '공용 공간'
                  : seats.join(' · ') || '빈자리 3석'}
            </span>
          </div>
        </div>
        {room.removed ? (
          <div className="empty-plot">
            <h2>공용 공간</h2>
            <p>이 자리에 방을 만들면 책상 3개가 생겨요.</p>
            <button className="primary" disabled={busy || changed} onClick={() => editRoom('restore')}>
              <RotateCcw />방 복원
            </button>
            <button
              className="secondary"
              disabled={busy || changed}
              onClick={() => editRoom('restore', true)}
            >
              <Plus />
              기본 설정으로 새 방 만들기
            </button>
            {removableWing(rooms, index) ? (
              <button
                className="remove-room"
                disabled={busy || changed}
                onClick={() => ask({ op: 'shrink' })}
              >
                <Shrink />
                확장 구역 접기
              </button>
            ) : (
              index >= 4 && <small>위아래 두 방을 삭제하면 이 구역을 접을 수 있어요.</small>
            )}
          </div>
        ) : (
          <div className="room-palette">
            <label>
              방 이름
              <input
                aria-label="방 이름"
                maxLength={14}
                value={room.name}
                onChange={(e) => change({ name: e.target.value })}
                placeholder="예시 · 달빛 집필실"
                aria-invalid={!validInterior(room)}
              />
            </label>
            <div className="concept-line">
              콘셉트
              <label>
                벽·러그 색
                <input
                  type="color"
                  aria-label="벽과 러그 색"
                  value={room.accent || roomThemes[room.theme][1]}
                  onChange={(e) => change({ accent: e.target.value })}
                />
              </label>
              {room.accent && <button onClick={() => change({ accent: '' })}>기본색</button>}
            </div>
            <div className="room-swatches">
              {(Object.keys(roomThemes) as (keyof typeof roomThemes)[]).map((theme) => {
                const [label, deep, tint] = roomThemes[theme];
                return (
                  <button
                    key={theme}
                    onClick={() => change({ theme, accent: '' })}
                    aria-pressed={theme === room.theme}
                  >
                    <i style={{ background: tint, borderBottomColor: deep }} />
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="room-finishes">
              {(
                [
                  ['floor', '바닥', floorFinishes],
                  ['left', '왼쪽 소품', furniture],
                  ['right', '오른쪽 소품', furniture],
                ] as const
              ).map(([field, label, opts]) => (
                <label key={field}>
                  {label}
                  <select value={room[field]} onChange={(e) => change({ [field]: e.target.value })}>
                    {Object.entries(opts).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="rug-option">
              <label>
                <input
                  type="checkbox"
                  checked={room.rug}
                  onChange={(e) => change({ rug: e.target.checked })}
                />
                책상 러그
              </label>
              <button onClick={reset}>
                <RotateCcw />이 방 되돌리기
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="studio-confirm">
        {!wide && !room.removed && index < original.rooms.length && (
          <button
            className="remove-room"
            disabled={busy || changed}
            onClick={() => ask({ op: 'remove', moves: roomMoves(p.floors, base, index) })}
          >
            <Trash2 />방 삭제
          </button>
        )}
        <small>
          {rooms.some((r) => !validInterior(r))
            ? '각 방에 이름을 입력해 주세요.'
            : wide
              ? '방 전체에 같은 꾸미기가 적용돼요.'
              : changed
                ? '삭제·복원 전 변경사항을 먼저 저장해 주세요.'
                : room.removed
                  ? '보관한 방을 복원하거나 새로 만들 수 있어요.'
                  : '방을 여러 개 꾸민 뒤 한 번에 저장할 수 있어요.'}
        </small>
        <button className="secondary" disabled={busy} onClick={() => open(null)}>
          취소
        </button>
        {(!room.removed || changed) && (
          <button className="primary" disabled={busy} onClick={save}>
            <Check />
            {add.length ? '확장하고 저장' : '꾸미기 저장'}
          </button>
        )}
      </div>
    </div>
  );
}

export function WriterStart({
  p,
  act,
  busy,
  select,
}: Props<'p' | 'act' | 'busy'> & { select: Select }) {
  return (
    <div className="form writer-start">
      <p>
        <b>{p.name}</b>의 작업 영역 밖에 <b>novel</b> 폴더를 새로 만들어요. 같은 이름이 있으면 번호를
        붙여요.
      </p>
      <p>
        총괄 편집장, 소설 작가, 세계관 편집자, 교정 담당, 첫 독자가 합류해요. 원고와 설정은 각
        담당자에게만 편집을 허용할 수 있어요.
      </p>
      <small>기존 파일을 복사하지 않아요. 대화·업무·보고·장부는 별도로 관리해요.</small>
      <button
        className="primary"
        disabled={busy}
        onClick={() => act('writersRoom', {}, (r) => select(r.id))}
      >
        <BookOpenText />
        작가실 만들기
      </button>
    </div>
  );
}
