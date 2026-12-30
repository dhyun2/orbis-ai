import type { Point } from '../packages/office/model.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { desks, floorPlan, passable, route } from '../packages/office/Path.ts';

const start = { x: 320, y: 165 },
  meeting = { x: 320, y: 128 },
  cafe = { x: 320, y: 252 };
const seats = desks.map(({ x, y }) => ({ x, y: y + 17 }));

function walk(a: Point, b: Point, plan = floorPlan()) {
  const path = plan.route(a, b);
  assert(path.length, '도착할 수 없습니다. ' + JSON.stringify({ a, b }));
  let p = a;
  for (const next of path) {
    const dx = next.x - p.x,
      dy = next.y - p.y;
    const count = Math.ceil(Math.hypot(dx, dy) * 4);
    assert(count > 0);
    for (let i = 1; i <= count; i++) {
      const point = { x: p.x + (dx * i) / count, y: p.y + (dy * i) / count };
      if (!plan.passable(point)) assert.fail('통행 중 충돌 ' + JSON.stringify({ point, p, next }));
    }
    p = next;
  }
  return path;
}

test('방별 책상 순서, 외벽과 가구의 경계가 일치합니다', () => {
  assert.equal(desks.length, 12);
  desks.forEach(({ x, y, index }, i) => {
    assert.equal(index, i);
    assert.equal(x, [88, 184, 136][i % 3] + (Math.floor(i / 3) % 2) * 368);
    assert.equal(y, [80, 80, 121][i % 3] + (i >= 6 ? 150 : 0));
    assert(!passable({ x: x - 23, y: y - 24 }));
    assert(!passable({ x: x + 23, y: y + 10 }));
    assert(passable(seats[i]));
  });
  for (const [x, y] of [
    [51, 54],
    [589, 297],
    [232, 142],
    [408, 175],
    [90, 140],
  ])
    assert(passable({ x, y }));
  for (const [x, y] of [
    [50, 54],
    [590, 297],
    [51, 53],
    [589, 298],
    [232, 141],
    [239, 297],
    [401, 54],
    [408, 240],
    [269, 70],
    [371, 111],
    [252, 238],
    [293, 267],
    [347, 238],
    [388, 267],
  ])
    assert(!passable({ x, y }));
});

test('아래쪽 가로벽에는 세 곳만 열려 있습니다', () => {
  for (const y of [176, 188, 200])
    for (let x = 51; x <= 589; x++) {
      const open = [
        [112, 160],
        [296, 344],
        [480, 528],
      ].some(([l, r]) => x >= l && x <= r);
      assert.equal(passable({ x, y }), open);
    }
});

test('출발점, 열두 좌석 앞, 회의실과 카페 사이에 안전한 양방향 경로가 있습니다', () => {
  const points = [start, meeting, cafe, ...seats];
  for (const from of points)
    for (const to of points) {
      if (from === to) continue;
      const path = walk(from, to);
      assert.deepEqual(path.at(-1), to);
    }
  assert.deepEqual(route(start, cafe), [cafe]);
  assert.deepEqual(route(start, meeting), [meeting]);
  assert.deepEqual(route(start, start), []);
  assert.deepEqual(route(start, { x: NaN, y: 5 }), []);
});

test('막힌 클릭은 책상과 카페 가구, 교차하는 벽 밖에서 가장 가까운 곳에 멈춥니다', () => {
  for (const { x, y } of desks) assert.deepEqual(walk(start, { x, y }).at(-1), { x, y: y + 11 });
  for (const [end, safe] of [
    [
      { x: 320, y: 110 },
      { x: 320, y: 112 },
    ],
    [
      { x: 253, y: 250 },
      { x: 251, y: 250 },
    ],
    [
      { x: 233, y: 198 },
      { x: 231, y: 201 },
    ],
    [
      { x: 960, y: 355 },
      { x: 589, y: 297 },
    ],
  ])
    assert.deepEqual(walk(start, end).at(-1), safe);
});

test('좌우가 막힌 회의실 탁자를 우회할 때 가까운 쪽 모서리를 사용합니다', () => {
  const path = walk({ x: 275, y: 62 }, { x: 275, y: 125 });
  assert(path.length > 1);
  assert(path.slice(0, -1).every((p) => p.x < 269));
});

test('옆방을 붙여도 기존 방과 자리 번호를 유지하고 추가한 순서대로 방을 배치합니다', () => {
  const first = floorPlan(['right']);
  const both = floorPlan(['right', 'left']);
  assert.equal(first, floorPlan(['right']));
  assert.equal(floorPlan().desks, desks);
  assert.deepEqual(both.desks.slice(0, 12), desks);
  assert.deepEqual(both.desks.slice(0, 18), first.desks);
  assert.equal(both.left, -184);
  assert.equal(both.right, 184);
  assert.deepEqual(
    both.rooms,
    [
      [40, 24],
      [408, 24],
      [40, 174],
      [408, 174],
      [592, 24],
      [592, 174],
      [-144, 24],
      [-144, 174],
    ].map(([x, y], index) => ({ x, y, index })),
  );
  const other = floorPlan(['left', 'right']);
  assert.equal(other.rooms[4].x, -144);
  assert.equal(other.desks[12].x, -96);
  assert.equal(both.desks[12].x, 640);
  assert.throws(() => floorPlan(['up']), RangeError);
  assert.throws(() => floorPlan(Array(7).fill('right')), RangeError);
});

test('확장 경계 양쪽의 방은 막히고 복도와 각 방의 출입구만 열립니다', () => {
  const plan = floorPlan(['left', 'right', 'left', 'right']);
  for (const x of [40, 40 - 184, 592, 592 + 184]) {
    for (const y of [54, 141, 176, 297]) assert(!plan.passable({ x, y }));
    for (const y of [142, 175]) assert(plan.passable({ x, y }));
  }
  for (const { x, y } of plan.rooms.filter((r) => r.y === 174)) {
    for (const dx of [72, 120]) assert(plan.passable({ x: x + dx, y: y + 14 }));
    for (const dx of [71, 121]) assert(!plan.passable({ x: x + dx, y: y + 14 }));
  }
  const west = { x: 51 + plan.left, y: 165 };
  const east = { x: 589 + plan.right, y: 165 };
  assert.deepEqual(plan.route(west, east), [east]);
  assert.deepEqual(plan.route(start, { x: -9999, y: 165 }), [west]);
  assert.deepEqual(plan.route(start, { x: 9999, y: 165 }), [east]);
});

test('최대로 넓힌 사무실에서 양 끝 방을 지나 48개 좌석까지 안전하게 걸어갑니다', () => {
  const plan = floorPlan(['left', 'right', 'right', 'left', 'right', 'left']);
  assert.equal(plan.desks.length, 48);
  const points = plan.desks.map(({ x, y, index }, i) => {
    assert.equal(index, i);
    assert(!plan.passable({ x, y }));
    return { x: x + (x < 320 ? -29 : 29), y: y + 15 };
  });
  for (const p of points) assert.deepEqual(walk(start, p, plan).at(-1), p);
  const west = points[47],
    east = points[36];
  assert.deepEqual(walk(west, east, plan).at(-1), east);
  assert.deepEqual(walk(east, west, plan).at(-1), west);
});
