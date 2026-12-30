import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { Studio, InputError } from '@studio/engine';
import {
  type Project,
  defaultLook,
  desksPerFloor,
  validLook,
  writerRooms,
  roomMoves,
  usableSeat,
} from '@studio/contracts';

type BuildingAction = Extract<
  Parameters<Studio['action']>[0],
  {
    action:
      | 'floor'
      | 'seat'
      | 'role'
      | 'look'
      | 'renameFloor'
      | 'editRoom'
      | 'extend'
      | 'decorate'
      | 'reload';
  }
>;
type WithoutProject<T> = T extends BuildingAction ? Omit<T, 'projectId'> : never;
type Change = WithoutProject<BuildingAction>;

async function office(t: TestContext, count = 2) {
  const path = await mkdtemp(join(tmpdir(), 'ai-studio-building-'));
  const file = join(path, 'test.sqlite');
  const roster = Array.from({ length: count }, (_, i) => ({
    id: ['producer', 'developer'][i] ?? 'role-' + i,
    name: '담당 ' + i,
    description: '사무실 배정 검사용',
    canWrite: i === 1,
    instructions: '테스트 전용',
  }));
  const noCli = async () => assert.fail('사무실 설정에서 CLI를 호출했습니다.');
  const open = () =>
    new Studio(file, {
      readRoster: async () => structuredClone(roster),
      codexStatus: noCli,
      claudeStatus: noCli,
      runCodex: noCli,
      runClaude: noCli,
    });
  let studio = open();
  t.after(async () => {
    await studio.shutdown();
    await rm(path, { recursive: true, force: true });
  });
  const project = join(path, 'project');
  await mkdir(project);
  const projectId = await studio.action({ action: 'register', path: project });
  return {
    roster,
    act: (change: Change) => studio.action({ projectId, ...change }),
    project: () => structuredClone(studio.snapshot().projects[0]),
    async restart(legacy = false) {
      if (legacy) {
        const [old] = studio.read('project');
        Reflect.deleteProperty(old, 'floors');
        for (const role of [...old.roles, ...old.custom]) delete role.look;
        studio.save('project', old);
      }
      await studio.shutdown();
      studio = open();
    },
  };
}

function checkSeats({ roles, floors }: Project) {
  for (const floor of floors) assert.equal(floor.seats.length, desksPerFloor);
  const seated = floors.flatMap((f) => f.seats).filter((id) => id !== null);
  assert.deepEqual(seated.sort(), roles.map((r) => r.id).sort());
  assert(roles.every((r) => validLook(r.look)));
}

test('층을 추가하고 빈자리 이동과 다른 층 직원 맞교환을 저장한다', async (t) => {
  const { act, project, restart } = await office(t);
  const first = project().floors[0].id;
  const second = await act({ action: 'floor', name: '개발실' });
  assert(typeof second === 'string');
  await act({ action: 'renameFloor', floorId: second, name: '  실험실  ' });
  const transfer = { roleId: 'developer', floorId: second, index: 2, occupant: null };
  await act({ action: 'seat', ...transfer });
  assert.equal(project().floors[0].seats[1], null);
  assert.equal(project().floors[1].seats[2], 'developer');
  await act({ action: 'seat', ...transfer, roleId: 'producer', occupant: 'developer' });
  const saved = project();
  checkSeats(saved);
  assert.equal(saved.floors[0].seats[0], 'developer');
  assert.equal(saved.floors[1].seats[2], 'producer');
  assert.equal(saved.floors[1].name, '실험실');
  await assert.rejects(act({ action: 'seat', ...transfer }), InputError);
  await assert.rejects(act({ action: 'seat', ...transfer, index: desksPerFloor }), InputError);
  await assert.rejects(act({ action: 'floor', name: '실험실' }), InputError);
  await assert.rejects(act({ action: 'renameFloor', floorId: first, name: '실험실' }), InputError);
  assert.deepEqual(project(), saved);
  await restart();
  assert.deepEqual(project(), saved);
});

test('선택한 빈자리와 외형으로 하위 직원을 등록하고 이름·좌석 중복과 권한 확대를 거절한다', async (t) => {
  const { act, project, restart, roster } = await office(t);
  const seat = { floorId: project().floors[0].id, index: desksPerFloor - 1 };
  const hire = {
    name: '소리 검토',
    description: '발소리 확인',
    parentId: 'developer',
    seat,
    look: defaultLook('audio_director'),
  };
  const id = await act({ action: 'role', ...hire });
  assert(typeof id === 'string');
  assert.equal(project().floors[0].seats[seat.index], id);
  assert.deepEqual(project().roles.find((r) => r.id === id)?.look, hire.look);
  const style = { ...defaultLook('story_writer'), color: '#409071' };
  await act({ action: 'look', roleId: id, look: style });
  await act({ action: 'look', roleId: 'developer', look: defaultLook('integrator') });
  const saved = project();
  await assert.rejects(act({ action: 'role', ...hire, seat: undefined }), InputError);
  await assert.rejects(act({ action: 'role', ...hire, name: '다른 직원' }), InputError);
  await assert.rejects(
    act({
      action: 'role',
      ...hire,
      seat: undefined,
      name: '권한 확대',
      parentId: 'producer',
      canWrite: true,
    }),
    InputError,
  );
  await assert.rejects(
    act({ action: 'look', roleId: id, look: { ...style, color: 'invalid' } }),
    InputError,
  );
  assert.deepEqual(project(), saved);
  roster.reverse();
  await act({ action: 'reload' });
  await restart();
  const current = project();
  const member = current.roles.find((r) => r.id === id);
  assert(member);
  assert.equal(member.parentId, 'developer');
  assert.deepEqual(member.look, style);
  assert.deepEqual(current.roles.find((r) => r.id === 'developer')?.look, defaultLook('integrator'));
  assert.deepEqual(current.floors, saved.floors);
  checkSeats(current);
});

test('만석일 때 새 층의 자동 이름이 기존 층의 변경된 이름과 겹치지 않는다', async (t) => {
  const { act, project } = await office(t, desksPerFloor);
  const initial = project().floors[0];
  await act({ action: 'renameFloor', floorId: initial.id, name: '별빛 연구실' });
  const id = await act({ action: 'role', name: '추가 인원', description: '인원 배정 검사' });
  const current = project();
  checkSeats(current);
  assert.equal(current.floors.length, 2);
  assert.deepEqual(current.floors[0].seats, initial.seats);
  assert.equal(current.floors[1].seats[0], id);
  assert.notEqual(current.floors[0].name, current.floors[1].name);
});

test('이전 프로젝트를 열 때 기본 직원과 하위 직원에게 좌석과 외형을 한 번만 부여한다', async (t) => {
  const { act, project, restart } = await office(t);
  const extra = await act({
    action: 'role',
    name: '빛 조정',
    description: '채광 확인',
    parentId: 'developer',
  });
  await restart(true);
  const migrated = project();
  checkSeats(migrated);
  assert.equal(migrated.roles.find((r) => r.id === extra)?.parentId, 'developer');
  assert.equal(new Set(migrated.roles.map((r) => r.look.color)).size, migrated.roles.length);
  assert.deepEqual(migrated.roles.find((r) => r.id === 'producer')?.look, defaultLook('producer'));
  await restart();
  assert.deepEqual(project(), migrated);
});

test('양쪽 증축과 방 꾸미기는 기존 자리를 보존하고 추가한 좌석까지 재시작 후 유지한다', async (t) => {
  const { act, project, restart } = await office(t, 14);
  const [a, b] = project().floors;
  const rooms = [...a.rooms, ...writerRooms()];
  rooms[0] = {
    ...rooms[0],
    name: '  창가서재  ',
    floor: 'birch',
    accent: '#9f57ab',
    theme: 'midnight',
    left: 'cat',
    right: 'empty',
    rug: false,
  };
  const update = { floorId: a.id, rooms, revision: 0, add: ['right', 'left'] } satisfies Omit<
    Extract<Change, { action: 'extend' }>,
    'action'
  >;
  await act({ action: 'extend', ...update });
  const expanded = project().floors[0];
  assert.deepEqual(expanded.seats.slice(0, 12), a.seats);
  assert.equal(expanded.rooms[0].name, '창가서재');
  assert.deepEqual(expanded.wings, update.add);
  assert.equal(expanded.seats.length, 24);
  assert.deepEqual(project().floors[1], b);
  await assert.rejects(act({ action: 'extend', ...update }), InputError);
  assert(b.seats[0]);
  await act({ action: 'seat', roleId: b.seats[0], floorId: a.id, index: 23, occupant: null });
  rooms[6].name = '북카페';
  await act({ action: 'decorate', floorId: a.id, rooms, revision: 1 });
  await act({ action: 'reload' });
  await restart();
  const saved = project().floors[0];
  assert.deepEqual(saved.rooms[6], rooms[6]);
  assert.equal(saved.seats[23], b.seats[0]);
  assert.equal(saved.seats.length, 24);
  assert.equal(saved.rooms[0].accent, '#9f57ab');
  assert.equal(saved.revision, 2);
});

test('저장 단위로 잘못된 방, 없는 소품, 과도한 증축과 유효하지 않은 방향을 거부한다', async (t) => {
  const { act, project } = await office(t);
  const [floor] = project().floors;
  const base = { floorId: floor.id, revision: 0 };
  for (const patch of [
    { name: '  ' },
    { name: 'x'.repeat(15) },
    { left: '__proto__' },
    { floor: 'constructor' },
    { rug: 1 },
    { theme: 'coffee' },
    { right: null },
    { accent: 'red' },
    { accent: '#ffffff00' },
  ]) {
    // Deliberately malformed payloads must still fail at the engine boundary.
    const rooms = floor.rooms.map((room, index) => (index === 3 ? { ...room, ...patch } : room));
    await assert.rejects(act({ action: 'decorate', ...base, rooms } as Change), InputError);
  }
  for (const add of [[], ['left', 'up'], Array<string>(7).fill('right')]) {
    const rooms = [...floor.rooms, ...Array.from({ length: add.length * 2 }, () => floor.rooms[0])];
    await assert.rejects(act({ action: 'extend', ...base, add, rooms } as Change), InputError);
  }
  await assert.rejects(
    act({ action: 'extend', ...base, add: ['left'], rooms: floor.rooms }),
    InputError,
  );
  assert.deepEqual(project().floors[0], floor);
});

function edit(project: Project, index: number, op: 'remove' | 'restore' | 'shrink') {
  const floor = project.floors[0];
  return {
    floorId: floor.id,
    revision: floor.revision ?? 0,
    index,
    op,
    moves: roomMoves(project.floors, floor, index),
  };
}

test('직원 이동 경로를 재확인하고 삭제한 방의 배정을 차단하며 기존 꾸미기를 복원한다', async (t) => {
  const { act, project, restart } = await office(t, 5);
  const original = project().floors[0];
  const request = edit(project(), 0, 'remove');
  assert.deepEqual(
    request.moves.map((m) => m.index),
    [5, 6, 7],
  );
  assert(original.seats[3]);
  await act({
    action: 'seat',
    roleId: original.seats[3],
    index: 5,
    occupant: null,
    floorId: original.id,
  });
  await assert.rejects(act({ action: 'editRoom', ...request }), InputError);
  assert.equal(project().floors[0].rooms[0].removed, undefined);
  await act({ action: 'editRoom', ...edit(project(), 0, 'remove') });
  await assert.rejects(act({ action: 'editRoom', ...request }), InputError);
  const deleted = project().floors[0];
  assert(deleted.rooms[0].removed);
  assert(!usableSeat(deleted, 1));
  assert.deepEqual(deleted.seats.slice(0, 3), [null, null, null]);
  checkSeats(project());
  const seat = { floorId: original.id, index: 1 };
  await assert.rejects(
    act({ action: 'seat', ...seat, roleId: 'producer', occupant: null }),
    InputError,
  );
  await assert.rejects(
    act({ action: 'role', seat, name: '지정 불가', description: '담당자' }),
    InputError,
  );
  await act({ action: 'role', name: '새 직원', description: '빈자리만 사용' });
  await act({ action: 'reload' });
  await restart();
  checkSeats(project());
  const saved = project().floors[0];
  assert.deepEqual(saved.seats.slice(0, 3), [null, null, null]);
  const forged = saved.rooms.with(0, original.rooms[0]);
  await act({ action: 'decorate', floorId: original.id, revision: saved.revision ?? 0, rooms: forged });
  assert(project().floors[0].rooms[0].removed);
  await act({ action: 'editRoom', ...edit(project(), 0, 'restore') });
  const restored = project().floors[0];
  assert.deepEqual(restored.rooms[0], original.rooms[0]);
  assert.deepEqual(restored.seats, saved.seats);
  assert(usableSeat(restored, 1));
});

test('만석이면 직원 보존을 위해 새 층을 만들고 이후에는 기존 다른 층의 빈자리를 우선한다', async (t) => {
  const { act, project } = await office(t, 12);
  const first = edit(project(), 2, 'remove');
  assert(first.moves.every((m) => m.floorId === null));
  await act({ action: 'editRoom', ...first });
  const next = edit(project(), 3, 'remove');
  assert(next.moves.every((m) => m.floorId === project().floors[1].id));
  await act({ action: 'editRoom', ...next });
  checkSeats(project());
  assert.equal(project().floors.length, 2);
  assert.equal(project().floors[1].seats.filter(Boolean).length, 6);
});

test('증축한 한 쌍의 방을 비우고 폭을 줄여도 뒤에 추가한 방과 직원이 함께 남는다', async (t) => {
  const { act, project, restart } = await office(t);
  const floor = project().floors[0];
  await act({
    action: 'extend',
    floorId: floor.id,
    revision: 0,
    add: ['left', 'right'],
    rooms: [...floor.rooms, ...writerRooms()],
  });
  await act({ action: 'seat', floorId: floor.id, index: 23, roleId: 'producer', occupant: null });
  await act({ action: 'editRoom', ...edit(project(), 4, 'remove') });
  await assert.rejects(act({ action: 'editRoom', ...edit(project(), 4, 'shrink') }), InputError);
  await act({ action: 'editRoom', ...edit(project(), 5, 'remove') });
  await act({ action: 'editRoom', ...edit(project(), 5, 'shrink') });
  await restart();
  const current = project().floors[0];
  assert.deepEqual(current.wings, ['right']);
  assert.equal(current.seats[17], 'producer');
  assert.equal(current.rooms[5].name, '찻집');
  assert.equal(current.seats.length, 18);
  await assert.rejects(act({ action: 'editRoom', ...edit(project(), 2, 'shrink') }), InputError);
});
