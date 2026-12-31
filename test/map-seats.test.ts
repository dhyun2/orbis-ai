import test from 'node:test';
import assert from 'node:assert/strict';
import { maxWings, pairedOffice, roomDefaults, validInterior, type Floor } from '@studio/contracts';
import { seatMapTeam } from '../packages/engine/map-seats.ts';
import type { AgentRole, EngineProject } from '../packages/engine/domain.ts';

function agent(id: string, parentId?: string): AgentRole {
  return { id, name: id, parentId, instructions: '', description: '', canWrite: false };
}
function setup() {
  const floor = (id: string): Floor => ({
    id,
    name: id,
    seats: Array(12).fill(null),
    rooms: Array.from({ length: 4 }, (_, i) => roomDefaults(i)),
    wings: [],
  });
  const shared = floor('공유층');
  const roles = [
    agent('객잔', '디자인팀'),
    agent('기연', '디자인팀'),
    null,
    agent('강호첩', '디자인팀'),
    agent('장비', '디자인팀'),
    agent('디자인팀'),
    agent('리팩토링', '유지보수팀'),
    null,
    agent('유지보수팀'),
    agent('기획', '개발팀'),
    agent('개발', '개발팀'),
    agent('개발팀'),
  ];
  shared.seats = roles.map((r) => r?.id ?? null);
  const p: EngineProject = {
    id: 'game',
    name: 'game',
    path: '',
    guard: '',
    game: true,
    git: true,
    created: '',
    areas: [],
    unityRoot: '',
    roles: [],
    custom: roles.filter((r) => r !== null),
    floors: [shared, floor('2층')],
  };
  function add(name: string, ...names: string[]) {
    let lead = p.custom.find((r) => r.id === name);
    if (!lead) {
      lead = agent(name);
      p.custom.push(lead);
    }
    const members = names.map((id) => agent(id, lead.id));
    p.custom.push(...members);
    seatMapTeam(p, lead, members);
  }
  return { p, shared, add };
}

test('맵마스터는 합친 디자인팀과 다른 팀의 빈자리를 건드리지 않고 공유층 오른쪽에 앉는다', () => {
  const { p, shared, add } = setup();
  const [before, upper] = structuredClone(p.floors);
  add('맵마스터');
  assert.deepEqual(shared.wings, ['right']);
  assert.equal(shared.rooms[4].name, '맵마스터');
  assert.deepEqual(shared.seats.slice(12), [null, null, '맵마스터', null, null, null]);
  assert.deepEqual(shared.seats.slice(0, 12), before.seats);
  assert.deepEqual(shared.rooms.slice(0, 4), before.rooms);
  assert.deepEqual(p.floors[1], upper);
  assert.equal(shared.revision, 1);
  add('홍보팀', '홍보');
  assert.deepEqual(shared.wings, ['right']);
  assert.deepEqual(shared.seats.slice(15), ['홍보', null, '홍보팀']);
  assert.equal(shared.revision, 2);
});

test('같은 팀을 추가할 때는 기존 방부터 채우고 넘치는 인원만 빈 방에 앉힌다', () => {
  const { p, shared, add } = setup();
  add('디자인팀', '전서구');
  assert.equal(shared.seats[2], '전서구');
  assert.equal(pairedOffice(shared, p.custom)?.members.length, 5);
  add('유지보수팀', '최적화', '테스트');
  assert.equal(shared.seats[7], '최적화');
  assert.equal(shared.seats[12], '테스트');
  assert.equal(shared.rooms[4].name, '유지보수팀 2실');
  add('유지보수팀', '통합');
  assert.equal(shared.seats[13], '통합');
  assert.equal(shared.seats[8], '유지보수팀');
  add('디자인팀', '메뉴');
  assert.equal(shared.rooms[5].name, '디자인팀 2실');
  assert.equal(shared.seats[15], '메뉴');
});

test('신규 팀은 삭제된 방을 건너뛰고 확장 방향에 따라 인접한 방을 고른다', () => {
  const { shared, add } = setup();
  for (const side of ['left', 'right', 'left'] as const) {
    shared.wings.push(side);
    const i = shared.rooms.length;
    shared.rooms.push(roomDefaults(i), roomDefaults(i + 1));
    shared.seats.push(null, null, null, null, null, null);
  }
  shared.rooms[5].removed = true;
  shared.rooms[4].accent = '#cc4433';
  const name = '디자인 및 기획 지원을 담당하는 매우 긴 이름';
  add(name, 'a', 'b', 'c', 'd');
  assert.deepEqual(shared.seats.slice(12, 15), ['a', 'b', name]);
  assert.deepEqual(shared.seats.slice(15, 24), Array(9).fill(null));
  assert.deepEqual(shared.seats.slice(24, 27), ['c', 'd', null]);
  assert.equal(shared.rooms[4].accent, '#cc4433');
  assert(shared.rooms.every(validInterior));
});

test('공유층 확장 한계를 넘으면 2층으로 보내거나 부분 배치하지 않는다', () => {
  const { p, add } = setup();
  const before = structuredClone(p.floors);
  assert.throws(
    () => add('전투팀', ...Array.from({ length: maxWings * 6 }, (_, i) => String(i))),
    /공유층/,
  );
  assert.deepEqual(p.floors, before);
});
