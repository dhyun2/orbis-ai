import type { Props, ModalDetails, TeamMember } from './context.ts';
import type { Project } from '@studio/contracts';
import { useState } from 'react';
import { pairedOffice, usableSeat } from '@studio/contracts';
import { ArrowLeftRight, Building2, Check, Plus, UserRoundPlus } from 'lucide-react';
import { Avatar, LookPicker } from '@studio/office';
import { Form } from './ui.tsx';

export function placement(p: Project, id?: string) {
  if (!id) return;
  const floor = p.floors.find((f) => f.seats.includes(id));
  if (!floor) return;
  const index = floor.seats.indexOf(id);
  const room =
    (index < 6 && pairedOffice(floor, p.roles)?.name) || floor.rooms[Math.floor(index / 3)].name;
  return {
    floor,
    index,
    label: `${p.floors.indexOf(floor) + 1}F ${floor.name} · ${room} ${index + 1}번`,
  };
}
export function FloorForm({
  p,
  act,
  busy,
  visit,
  floorId,
}: Props<'p' | 'act' | 'busy' | 'visit'> & Pick<ModalDetails, 'floorId'>) {
  const floor = p.floors.find((f) => f.id === floorId);
  return (
    <Form
      className="form"
      submit={(d) =>
        act(floor ? 'renameFloor' : 'floor', { floorId, name: d.name }, (r) => visit(r.id))
      }
    >
      <label>
        사무실 이름
        <input
          name="name"
          autoFocus
          maxLength={20}
          required
          defaultValue={floor?.name}
          placeholder="예시 · 게임 기획실"
        />
      </label>
      {!floor && (
        <p className="note">
          새 층에 책상 12개가 생깁니다. 빈자리를 클릭해 다른 층의 직원을 옮기거나 새 직군을 등록하세요.
        </p>
      )}
      <button className="primary" disabled={busy}>
        <Building2 />
        {floor ? '이름 저장' : p.floors.length + 1 + '층 열기'}
      </button>
    </Form>
  );
}
export function SeatForm({
  p,
  act,
  busy,
  open,
  visit,
  show,
  roleId,
  floorId,
  index,
}: Props<'p' | 'act' | 'busy' | 'open' | 'visit' | 'show'> &
  Pick<ModalDetails, 'floorId' | 'roleId' | 'index'>) {
  const [dest, setDest] = useState(floorId || placement(p, roleId)?.floor.id || p.floors[0].id);
  const [id, choose] = useState(roleId || '');
  const floor = p.floors.find((f) => f.id === dest) ?? p.floors[0];
  const [target, setTarget] = useState(index !== undefined && usableSeat(floor, index) ? index : -1);
  const origin = placement(p, id);
  const paired = pairedOffice(floor, p.roles);
  const roomOf = (seat: number) => (paired && seat < 6 ? 0 : Math.floor(seat / 3));
  const [section, setSection] = useState(target >= 0 ? roomOf(target) : -1);
  const subset = section >= 0;
  const occupant = floor.seats[target];
  const who = (rid: string | null) => p.roles.find((r) => r.id === rid);
  const same = id === occupant;
  return (
    <div className="form">
      <label>
        옮길 직원
        <select value={id} onChange={(e) => choose(e.target.value)}>
          <option value="">직원 선택</option>
          {p.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}　·　{placement(p, r.id)?.label}
            </option>
          ))}
        </select>
      </label>
      <div className="seat-destination">
        <label>
          배치할 사무실
          <select
            value={dest}
            onChange={(e) => {
              setDest(e.target.value);
              setSection(-1);
              setTarget(-1);
            }}
          >
            {p.floors.map((f, i) => (
              <option key={f.id} value={f.id}>
                {i + 1}F　{f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          방 선택
          <select
            value={section}
            onChange={(e) => {
              setSection(Number(e.target.value));
              setTarget(-1);
            }}
          >
            <option value={-1}>모든 방</option>
            {floor.rooms.map(
              (r, i) =>
                !r.removed &&
                !(paired && i === 1) && (
                  <option value={i} key={i}>
                    {paired && i === 0 ? paired.name : r.name}　·　{i * 3 + 1}~
                    {paired && i === 0 ? 6 : i * 3 + 3}번
                  </option>
                ),
            )}
          </select>
        </label>
      </div>
      <div className={'desks-mini' + (subset ? ' room-only' : '')}>
        {floor.seats.map((rid, i) => {
          const room = roomOf(i);
          if (!usableSeat(floor, i) || (subset && room !== section)) return null;
          const role = who(rid);
          const label =
            paired?.leadIndex === i
              ? role?.name.endsWith('팀')
                ? role.name + '장'
                : role?.name
              : role?.name;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={i === target}
              onClick={() => setTarget(i)}
              title={
                (paired && room === 0 ? paired.name : floor.rooms[room].name) +
                ' · ' +
                (label || '빈자리')
              }
            >
              <small>{i + 1}</small>
              {role ? <Avatar id={role.id} look={role.look} size={36} /> : <Plus />}
              <span>{label || '빈자리'}</span>
            </button>
          );
        })}
      </div>
      <div className="seat-notice">
        {floor.rooms.every((r) => r.removed) ? (
          '이 층은 공용 공간이에요. 꾸미기에서 방을 복원하거나 다른 층을 선택하세요.'
        ) : target < 0 ? (
          '옮길 자리를 선택하세요.'
        ) : same ? (
          '현재 앉아 있는 자리입니다.'
        ) : !id ? (
          floor.name + ' ' + (target + 1) + '번에 앉을 직원을 선택하세요.'
        ) : (
          <>
            {who(id)?.name} · {origin?.label} → {floor.name} {target + 1}번
            {occupant && <div>{who(occupant)?.name} 직원과 자리를 맞바꿉니다.</div>}
          </>
        )}
      </div>
      <button
        className="primary"
        disabled={busy || !id || same || target < 0}
        onClick={() =>
          act('seat', { roleId: id, floorId: dest, index: target, occupant }, () => {
            visit(dest);
            show('자리를 배치했습니다.');
          })
        }
      >
        <ArrowLeftRight />
        {occupant ? '자리 맞바꾸기' : '선택한 자리로 이동'}
      </button>
      {target >= 0 && !occupant && (
        <button
          className="secondary"
          onClick={() => open('role', { seat: { floorId: dest, index: target } })}
        >
          <UserRoundPlus />이 자리에 새 직원 등록
        </button>
      )}
    </div>
  );
}
export function Wardrobe({
  p,
  role,
  act,
  busy,
  person,
}: Props<'p' | 'act' | 'busy' | 'person'> & TeamMember) {
  const [look, set] = useState(role.look);
  return (
    <div className="form">
      <LookPicker look={look} roles={p.roles} onChange={set} />
      <button
        className="primary"
        disabled={busy}
        onClick={() => act('look', { roleId: role.id, look }, () => person(role.id))}
      >
        <Check />
        캐릭터 저장
      </button>
    </div>
  );
}

export function Lift({ p, floorId, visit, open }: Props<'p' | 'floorId' | 'visit' | 'open'>) {
  return (
    <div className="form">
      {p.floors.map((f, i) => (
        <button className="project-row" key={f.id} onClick={() => visit(f.id)}>
          <b>{i + 1}F</b>
          <span>
            {f.name}
            <small>
              {f.seats.filter(Boolean).length}명 · 빈자리{' '}
              {f.seats.filter((x, i) => !x && usableSeat(f, i)).length}개
            </small>
          </span>
          {floorId === f.id && <Check />}
        </button>
      ))}
      <button className="secondary" onClick={() => open('floor')}>
        <Plus />층 추가
      </button>
    </div>
  );
}
