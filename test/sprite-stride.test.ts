import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceStride } from '../packages/office/SpriteStride.ts';

test('같은 거리는 프레임 수와 무관하게 같은 보폭으로 표시한다', () => {
  const once = advanceStride(undefined, 12, 16, 40);
  const quarter = advanceStride(undefined, 3, 4, 40);
  const twice = advanceStride(quarter, 3, 4, 40);
  assert.deepEqual(advanceStride(twice, 6, 8, 40), once);
  assert.equal(once?.frame, 2);
  assert.equal(once?.heading, 'down');
  const opposite = advanceStride(once, 40, 0, 40);
  assert.equal(opposite?.frame, 6);
  assert.equal(opposite?.heading, 'right');
  const backwards = advanceStride(opposite, -40, 0, 40);
  assert.equal(backwards?.frame, 2);
  assert.equal(backwards?.heading, 'left');
  assert.equal(advanceStride(backwards, 0, -1, 40)?.heading, 'up');
});

test('벽에 막혀 실제 이동이 없으면 발을 멈추고 다음 이동은 첫 보폭으로 시작한다', () => {
  const moving = advanceStride(undefined, 28, 0);
  assert.equal(moving?.frame, 4);
  const idle = advanceStride(moving, 0, 0);
  assert.equal(idle, undefined);
  assert.equal(advanceStride(idle, 1, 0)?.frame, 0);
  assert.equal(advanceStride(moving, NaN, 10), undefined);
});
