import type { WorldPoint } from '../packages/office/model.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { approach, clear, desks3D, route, meeting, lift } from '../packages/office/Walk.ts';

const start = { x: 0, z: 0.55 };
const seats = desks3D.map(approach);

function checkWalk(from: WorldPoint, dest: WorldPoint) {
  const path = route(from, dest);
  assert.ok(path.length, '경로가 비었습니다. ' + JSON.stringify({ from, dest }));
  let p = from;
  for (const q of path) {
    const steps = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) * 100);
    assert(steps > 0);
    // Include points between waypoints so smoothing cannot cut through a desk.
    for (let i = 0; i < steps; i++) {
      const x = p.x + ((q.x - p.x) * i) / steps,
        z = p.z + ((q.z - p.z) * i) / steps;
      if (!clear(x, z)) assert.fail('책상이나 벽에 닿았습니다. ' + JSON.stringify({ p, q, x, z }));
    }
    assert(clear(q.x, q.z));
    p = q;
  }
  return path;
}

test('좌석 번호, 지면 경계와 동물 포함 책상 범위', () => {
  assert.equal(desks3D.length, 12);
  desks3D.forEach((desk, index) => {
    const { x, z } = desk;
    assert.deepEqual(desk, {
      x: [-16, -10, -4, 4, 10, 16][index % 6],
      z: index < 6 ? -5 : 5,
      index,
    });
    assert(!clear(x, z));
    assert(!clear(x - 2.32, z - 1.3));
    assert(!clear(x + 2.32, z + 2.6));
    assert(clear(x, z - 1.31));
    assert(clear(x, z + 2.61));
  });
  assert(clear(-17.9, -8.5));
  assert(clear(17.9, 11));
  assert(!clear(-17.91, 0));
  assert(!clear(17.91, 0));
  assert(!clear(0, -8.51));
  assert(!clear(0, 11.01));
  assert(!clear(NaN, 0));
});

test('시작점과 회의실, 엘리베이터, 열두 좌석 간 양방향 이동', () => {
  const points = [start, meeting, lift, ...seats];
  for (const from of points)
    for (const to of points) {
      if (from === to) continue;
      const path = checkWalk(from, to);
      assert.deepEqual(path.at(-1), to);
      assert(path.length <= 5, '불필요한 꺾임이 많습니다.');
    }
});

test('직선 통로, 책상 사이 좁은 통로, 모서리에 닿는 대각선', () => {
  assert.deepEqual(route(start, start), []);
  assert.deepEqual(route(start, meeting), [meeting]);
  const a = { x: 7, z: -8.3 },
    b = { x: 7, z: 8.9 };
  assert.deepEqual(route(a, b), [b]);
  const diagonal = checkWalk({ x: 0, z: 5.78 }, { x: 5.78, z: 0 });
  assert(diagonal.length > 1);
  assert.deepEqual(route(start, { x: NaN, z: 0 }), []);
});

test('막힌 곳을 클릭하면 바닥 안에서 가장 가까운 책상 가장자리까지 이동', () => {
  for (const { x, z } of desks3D) {
    const path = checkWalk(start, { x, z });
    const end = path.at(-1);
    assert(end);
    assert.equal(end.x, x);
    assert(Math.abs(end.z - z + 1.3) < 0.02);
  }
  assert.deepEqual(checkWalk(start, { x: 20, z: 12 }).at(-1), { x: 17.9, z: 11 });
  const side = checkWalk(start, { x: 6.3, z: 5 }).at(-1);
  assert(side);
  assert(side.x > 6.32 && side.x < 6.35);
  assert.equal(side.z, 5);
});

test('두 가로 통로와 회의실 앞 세로 통로는 직선으로 연결된다', () => {
  for (const z of [0, 10]) {
    const end = { x: 17.9, z };
    assert.deepEqual(route({ x: -17.9, z }, end), [end]);
  }
  for (const x of [-1.5, 0, 1.5]) {
    const end = { x, z: 10 };
    assert.deepEqual(route({ x, z: -8 }, end), [end]);
  }
  desks3D.forEach(({ x, z }, i) => {
    assert.ok(Math.abs(seats[i].x - x) < 2);
    assert.ok(seats[i].z - z > 4 && seats[i].z - z < 5);
  });
});
