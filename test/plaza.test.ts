import type { Point, Tenant, Occupant } from '../packages/office/model.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { indexActivity } from '../packages/office/Activity.ts';
import { roomDefaults } from '@studio/contracts';
import { deskTitle, plazaPlan, type PlazaPlan } from '../packages/office/PlazaPlan.ts';

function tenant(projectId: string, wings: Tenant['floor']['wings'] = []): Tenant {
  const rooms = Array.from({ length: 4 + 2 * wings.length }, (_, i) => roomDefaults(i));
  const roles = Array<Occupant>(rooms.length * 3).fill(null);
  roles[0] = { id: 'producer', name: projectId + ' 총괄' };
  return {
    projectId,
    name: projectId,
    writer: projectId === 'novel',
    floor: { id: projectId + '-1', name: '1층', wings, rooms, seats: roles.map((r) => r?.id ?? null) },
    roles,
  };
}

function walk(plan: PlazaPlan, from: Point, to: Point) {
  const path = plan.route(from, to);
  assert.deepEqual(path.at(-1), to);
  let prev = from;
  for (const point of path) {
    const dx = point.x - prev.x,
      dy = point.y - prev.y,
      n = Math.ceil(Math.hypot(dx, dy) * 2);
    assert(n > 0);
    for (let i = 1; i <= n; i++) {
      const p = { x: prev.x + (dx * i) / n, y: prev.y + (dy * i) / n };
      if (!plan.passable(p)) assert.fail(JSON.stringify({ prev, point, p }));
    }
    prev = point;
  }
}

test('디자인팀은 사무실 하나에 팀장 한 명과 뒷줄 네 명을 배치하며 아래쪽 방은 복도 방향으로 반전합니다', () => {
  const game = tenant('game');
  game.roles = [
    { id: 'inn', name: '객잔 디자인팀', parentId: 'd' },
    { id: 'event', name: '기연 디자인팀', parentId: 'd' },
    null,
    { id: 'book', name: '강호첩 디자인팀', parentId: 'd' },
    { id: 'gear', name: '장비 디자인팀', parentId: 'd' },
    { id: 'd', name: '디자인팀' },
    { id: 'refactor', name: '리팩토링 담당', parentId: 'm' },
    null,
    { id: 'm', name: '유지보수팀' },
    { id: 'plan', name: '강호령 기획자', parentId: 'p' },
    { id: 'code', name: '강호령 개발자', parentId: 'p' },
    { id: 'p', name: '개발팀' },
  ];
  game.floor.rooms[0].name = '디자인팀 1실';
  game.floor.rooms[1].name = '디자인팀 2실';
  game.floor.seats = game.roles.map((r) => r?.id ?? null);
  const p = plazaPlan([game]);
  assert.equal(p.desks.filter((d) => d.occupied).length, 10);
  assert.deepEqual(
    p.desks.filter((d) => d.lead).map((d) => [deskTitle(d), d.index, d.y]),
    [
      ['디자인팀장', 5, 274],
      ['유지보수팀장', 8, 546],
      ['개발팀장', 11, 546],
    ],
  );
  const rooms = p.suites[0].rooms;
  assert.equal(rooms.filter((r) => !r.hidden).length, 3);
  assert.equal(rooms[0].width, 512);
  assert.equal(rooms[0].style.name, '디자인팀');
  assert.deepEqual(
    rooms[0].desks.map((d) => [d.index, d.x, d.y]),
    [
      [0, 64, 178],
      [1, 192, 178],
      [3, 320, 178],
      [4, 448, 178],
      [5, 256, 274],
    ],
  );
  assert.equal(rooms[1].hidden, true);
  assert.deepEqual(rooms[1].desks, []);
  assert.equal(p.desks.filter((d) => d.role?.id === 'd').length, 1);
  assert(!p.passable({ x: 245, y: 274 }));
  assert(!p.passable({ x: 267, y: 274 }));
  for (const a of rooms[0].desks)
    for (const b of rooms[0].desks) if (a !== b) walk(p, a.approach, b.approach);
  for (const d of p.desks) {
    walk(p, p.origin, d.approach);
    assert.equal(p.nearby(d.approach), d);
    if (d.lead) {
      assert.equal(p.nearby({ x: d.x, y: d.y < 390 ? 340 : 484 }), d);
    } else assert.equal(d.y, d.y < 390 ? 178 : 642);
  }
});

test('기존 팀장의 좌석 번호를 보존하며 다른 회사의 같은 ID로 사무실을 합치지 않습니다', () => {
  const a = tenant('a'),
    b = tenant('b');
  a.roles[1] = { id: 'staff', name: '담당', parentId: 'producer' };
  b.roles[0] = { id: 'child1', name: '첫째', parentId: 'producer' };
  b.roles[1] = { id: 'child2', name: '둘째', parentId: 'producer' };
  const p = plazaPlan([a, b]);
  assert.equal(p.desks[0].y, 274);
  assert.equal(p.desks[0].role, a.roles[0]);
  assert.equal(p.desks[0].index, 0);
  assert.equal(p.desks[2].y, 178);
  assert.equal(
    p.suites.some((s) => s.rooms.some((r) => r.hidden)),
    false,
  );
});

test('한 회사의 오른쪽에 공용 허브와 출발 지점을 둡니다', () => {
  const p = plazaPlan([tenant('game')]);
  assert.equal(p.width, 768);
  assert.equal(p.height, 752);
  assert.deepEqual(p.hubs, [{ x: 512 }]);
  assert.deepEqual(p.origin, { x: 640, y: 390 });
  assert(p.passable(p.origin));
  assert.equal(p.desks.length, 12);
  assert.deepEqual(
    p.desks.slice(0, 3).map((d) => [d.x, d.y]),
    [
      [60, 178],
      [196, 178],
      [128, 274],
    ],
  );
  for (const [x, y] of [
    [12, 92],
    [756, 742],
    [563, 154],
    [716, 235],
    [640, 509],
    [640, 643],
    [60, 202],
  ])
    assert(p.passable({ x, y }));
  for (const [x, y] of [
    [11, 92],
    [757, 742],
    [12, 91],
    [756, 743],
    [564, 154],
    [716, 234],
    [557, 510],
    [723, 642],
    [31, 149],
    [89, 191],
  ])
    assert(!p.passable({ x, y }));
  assert.deepEqual(p.route(p.origin, p.origin), []);
  assert.deepEqual(p.route(p.origin, { x: NaN, y: 92 }), []);
});

test('허브 사이의 회사별 방과 좌석은 증축 순서와 직원 소속을 유지합니다', () => {
  const game = tenant('game', ['left', 'right', 'left']),
    novel = tenant('novel');
  const p = plazaPlan([game, novel, tenant('art')]);
  assert.deepEqual(
    p.suites.map((s) => [s.x, s.width]),
    [
      [0, 1280],
      [1536, 512],
      [2304, 512],
    ],
  );
  assert.deepEqual(p.hubs, [{ x: 1280 }, { x: 2048 }]);
  assert.deepEqual(
    p.suites[0].rooms.map((r) => [r.x, r.y]),
    [
      [512, 68],
      [768, 68],
      [512, 436],
      [768, 436],
      [256, 68],
      [256, 436],
      [1024, 68],
      [1024, 436],
      [0, 68],
      [0, 436],
    ],
  );
  assert.equal(p.suites[1].writer, true);
  assert.equal(p.desks.length, 54);
  for (const suite of p.suites) {
    for (const room of suite.rooms) {
      assert.equal(room.style, suite.floor.rooms[room.index]);
      room.desks.forEach((d, i) => {
        assert.equal(d.index, 3 * room.index + i);
        assert.equal(d.projectId, suite.projectId);
        assert.equal(d.role, suite.roles[d.index]);
        assert.equal(d.occupied, d.index === 0);
        assert(p.desks.includes(d));
      });
    }
  }
});

test('가구를 비운 자리와 회사 사이의 공용 통로를 자유롭게 이동합니다', () => {
  const game = tenant('game');
  game.floor.rooms[0].left = 'empty';
  game.floor.rooms[2].right = 'empty';
  const p = plazaPlan([game, tenant('novel')]);
  assert(p.passable({ x: 24, y: 281 }));
  assert(!p.passable({ x: 232, y: 281 }));
  assert(!p.passable({ x: 24, y: 649 }));
  assert(p.passable({ x: 232, y: 649 }));
  for (const y of [340, 390, 436]) {
    const from = { x: 12, y },
      to = { x: p.width - 12, y };
    assert.deepEqual(p.route(from, to), [to]);
    walk(p, from, to);
  }
});

test('양쪽으로 증축한 회사와 작가실의 모든 자리까지 가구를 피해 왕복합니다', () => {
  const p = plazaPlan([
    tenant('game', ['left', 'right', 'left', 'right', 'right', 'left']),
    tenant('novel', ['right']),
  ]);
  for (const desk of p.desks) {
    walk(p, p.origin, desk.approach);
    assert.equal(p.nearby(desk.approach), desk);
  }
  const goals = p.desks.map(({ x, y }) => ({ x, y: y + 24 }));
  for (const goal of goals) {
    walk(p, p.origin, goal);
    walk(p, goal, p.origin);
  }
  walk(p, goals[42], goals[goals.length - 1]);
  const blocked = p.route(p.origin, p.desks[42]);
  const last = blocked.at(-1);
  assert(last && p.passable(last));
  assert.deepEqual(blocked.at(-1), { x: p.desks[42].x, y: p.desks[42].y + 14 });
});

test('멀리 떨어진 회사로 갈 때도 출발지와 도착지 사이를 한 번에 건넙니다', () => {
  const p = plazaPlan(Array.from({ length: 120 }, (_, i) => tenant(String(i))));
  const path = p.route({ x: 20, y: 100 }, { x: p.width - 20, y: 562 });
  assert(path.every(({ x }) => x < 256 || x > p.width - 256));
  assert.deepEqual(path.at(-1), { x: p.width - 20, y: 562 });
});

test('같은 직군이 있는 두 회사에서 대화와 최근 보고를 구분한다', () => {
  const lead = { id: 'producer', name: '총괄' };
  const report = {
    id: 'review',
    roleId: lead.id,
    status: 'review',
    title: '출시 검토',
    runs: [{ report: '**스토어**   소개 문구' }],
  };
  const queued = { ...report, id: 'next', status: 'queued', title: '후속 작업' };
  const chat = { id: 'room:kickoff', roleId: lead.id, status: 'running', title: '주간 회의' };
  const meeting = indexActivity([report, queued, chat])(lead);
  assert.equal(meeting.current, chat);
  assert.equal(meeting.record, report);
  assert.equal(meeting.label, '대화 중');
  const publisher = indexActivity([report]);
  assert.equal(publisher(lead).review, true);
  assert.equal(publisher(lead).excerpt, '스토어 소개 문구');
  assert.equal(publisher({ id: 'writer', name: '작가' }).label, '배정 가능');
  assert.equal(publisher(null).label, '빈자리');
  assert.equal(indexActivity([report, queued])(lead).current, queued);
});
