import assert from 'node:assert/strict';
import test from 'node:test';
import { roomDefaults } from '@studio/contracts';
import { bench, meetingPath } from '../packages/office/MeetingPath.ts';
import { floorPlan } from '../packages/office/Path.ts';
import { plazaPlan } from '../packages/office/PlazaPlan.ts';
import type { Point, Tenant } from '../packages/office/model.ts';

type Routes = Parameters<typeof meetingPath>[0];
const wings: Tenant['floor']['wings'] = ['left', 'right', 'right', 'left', 'left', 'right'];
const campus = floorPlan(wings);
function tenant(projectId: string, expanded = false): Tenant {
  const sides = expanded ? wings : [];
  const rooms = Array.from({ length: 4 + 2 * sides.length }, (_, i) => roomDefaults(i));
  const roles: Tenant['roles'] = Array<null>(rooms.length * 3).fill(null);
  roles[0] = { id: 'producer', name: projectId + ' 총괄' };
  return {
    projectId,
    name: projectId,
    writer: projectId === 'novel',
    roles,
    floor: {
      id: projectId + '-1',
      name: '1층',
      wings: sides,
      rooms,
      seats: roles.map((role) => role?.id ?? null),
    },
  };
}
const plaza = plazaPlan([tenant('game', true), tenant('art'), tenant('novel', true)]);
const firstHub = plaza.hubs[0].x + 128;
const lastHub = plaza.hubs[plaza.hubs.length - 1].x + 128;
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function checkTrip(plan: Routes, shared: boolean, hub: number, index: number, desk?: Point) {
  const { points, total, position } = meetingPath(plan, shared, hub, index, desk);
  const chair = bench(hub, index, shared);
  const door = shared ? { x: hub, y: 693 } : { x: 320, y: 284 };
  const origin = desk ? { x: desk.x, y: desk.y - (shared ? 9 : 6) } : door;
  assert.deepEqual(points[0], origin);
  if (desk) assert.deepEqual(points[1], { x: desk.x, y: desk.y + (shared ? 17 : 13) });
  assert.deepEqual(points.at(-1), chair);
  assert(total > 0 && Number.isFinite(total));
  assert.deepEqual(position(-1), origin);
  assert.deepEqual(position(total + 1), chair);

  // Follow the same route backwards, as when a meeting ends mid-walk.
  // Only the short segment between the desk and the aisle may cross the desk.
  let walked = 0;
  for (let i = points.length - 1; i > 0; i--) {
    const from = points[i],
      to = points[i - 1],
      length = gap(from, to);
    assert(length > 0);
    const steps = Math.ceil(length);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const actual = position(total - walked - length * t);
      const expected = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      if (!(gap(actual, expected) < 1e-7)) assert.fail(JSON.stringify({ actual, expected }));
      if ((!desk || i > 1) && !plan.passable(actual))
        assert.fail(JSON.stringify({ chair, desk, actual }));
    }
    walked += length;
  }
  assert(Math.abs(total - walked) < 1e-7);
  return total;
}

test('회의탁자 양쪽의 서로 마주 보는 여섯 자리는 가구 밖에 있다', () => {
  for (const [plan, shared, hub, lanes, rows] of [
    [campus, false, 320, [320, 288, 352], [69, 116]],
    [plaza, true, lastHub, [lastHub, lastHub - 51, lastHub + 51], [153, 246]],
  ] as const) {
    const chairs = Array.from({ length: 6 }, (_, i) => bench(hub, i, shared));
    assert.deepEqual(
      chairs,
      lanes.flatMap((x) => rows.map((y) => ({ x, y }))),
    );
    for (const chair of chairs) assert(plan.passable(chair));
  }
});

test('다른 층에서 온 참석자는 같은 직군의 다른 회사 책상 대신 해당 회의실의 승강기를 이용한다', () => {
  for (let i = 0; i < 6; i++) {
    checkTrip(campus, false, 320, i);
    checkTrip(plaza, true, firstHub, i);
    checkTrip(plaza, true, lastHub, i);
  }
});

test('숲속 스튜디오 양쪽 증축 구역의 모든 책상에서 회의실까지 왕복한다', () => {
  for (const desk of campus.desks) checkTrip(campus, false, 320, desk.index % 6, desk);
});

test('공유층 양쪽 증축 구역과 멀리 떨어진 회의실 사이를 가구와 벽을 피해 왕복한다', () => {
  for (const desk of plaza.desks) {
    const hub = desk.projectId === 'game' ? lastHub : firstHub;
    checkTrip(plaza, true, hub, desk.index % 6, desk);
  }
  const west = plaza.desks.reduce((a, b) => (a.x < b.x ? a : b));
  const east = plaza.desks.reduce((a, b) => (a.x > b.x ? a : b));
  assert(checkTrip(plaza, true, lastHub, 0, west) > 2500);
  assert(checkTrip(plaza, true, firstHub, 1, east) > 2500);
});
