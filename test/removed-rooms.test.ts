import assert from 'node:assert/strict';
import test from 'node:test';
import { writerRooms } from '@studio/contracts';
import { floorPlan } from '../packages/office/Path.ts';
import { plazaPlan } from '../packages/office/PlazaPlan.ts';
import { walkPlan, desks3D } from '../packages/office/Walk.ts';

test('공유층·숲속·3D에서 삭제한 방의 책상 자리를 걸어 다닐 수 있다', () => {
  const rooms = writerRooms();
  rooms[2].removed = true;
  const plaza = plazaPlan([
    {
      projectId: 'novel',
      name: '작가실',
      writer: true,
      floor: { id: 'writer-1', name: '1층', wings: [], rooms, seats: Array<null>(12).fill(null) },
      roles: Array<null>(12).fill(null),
    },
  ]);
  const campus = floorPlan([], rooms);
  for (const plan of [plaza, campus]) {
    assert.deepEqual(
      plan.desks.map((d) => d.index),
      [0, 1, 2, 3, 4, 5, 9, 10, 11],
    );
  }
  assert(plaza.passable({ x: 60, y: 546 }));
  assert(plaza.passable({ x: 24, y: 635 }));
  assert(!plaza.passable({ x: 316, y: 546 }));
  assert.equal(plaza.nearby({ x: 60, y: 546 }), undefined);
  assert(campus.passable({ x: 88, y: 230 }));
  assert(campus.passable({ x: 88, y: 180 }));
  assert(!campus.passable({ x: 456, y: 230 }));
  assert.deepEqual(campus.route({ x: 88, y: 156 }, { x: 88, y: 230 }), [{ x: 88, y: 230 }]);
  const loft = walkPlan(desks3D.filter((d) => d.index < 6 || d.index >= 9));
  assert(loft.clear(desks3D[6].x, desks3D[6].z));
  assert(!loft.clear(desks3D[9].x, desks3D[9].z));
});
