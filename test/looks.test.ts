import type { Look } from '@studio/contracts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  animals,
  defaultLook,
  lookColors,
  outfits,
  randomLook,
  validLook,
} from '../packages/contracts/looks.ts';

test('디렉터와 기존 직군은 서로 다른 동물과 옷 색상을 가진다', () => {
  const staff = [
    'director',
    'producer',
    'game_planner',
    'combat_planner',
    'balance_planner',
    'story_writer',
    'art_director',
    'ux_designer',
    'unity_engineer',
    'audio_director',
    'marketing_lead',
    'qa_reviewer',
    'integrator',
    'planner',
    'developer',
  ];
  const looks = staff.map(defaultLook);
  assert(looks.every(validLook));
  assert.equal(new Set(looks.map((v) => v.animal)).size, staff.length);
  assert.equal(new Set(looks.map((v) => v.color)).size, staff.length);
  assert.deepEqual(defaultLook('신입'), defaultLook('신입'));
  const edited = defaultLook('producer');
  edited.color = '#000000';
  assert.notEqual(defaultLook('producer').color, edited.color);
});

test('임의의 종·옷·잘못된 색상을 거부하고 직접 고른 RGB를 허용한다', () => {
  const look = defaultLook('developer');
  for (const input of [
    null,
    false,
    {},
    { ...look, animal: 'unknown' },
    { ...look, outfit: 'unknown' },
    { ...look, color: 'red' },
    { ...look, color: ['#ffffff'] },
    { ...look, color: 'url(#fill)' },
  ]) {
    assert.equal(validLook(input), false);
  }
  assert(validLook({ ...look, color: '#AaCcdE' }));
});

test('기존 직원과 임의 직원의 종, 옷 조합, 색상을 소진 순서에 따라 중복 없이 배정한다', () => {
  const roles: { id?: string; look?: Look }[] = [
    { id: 'director' },
    { id: 'producer', look: { ...defaultLook('producer'), color: lookColors[0].toUpperCase() } },
  ];
  const used = roles.map((r) => r.look ?? defaultLook(r.id ?? ''));
  while (roles.length < 150) {
    const look = randomLook(roles);
    assert(validLook(look));
    assert(!used.some((v) => v.color.toLowerCase() === look.color));
    if (used.length < animals.length) assert(!used.some((v) => v.animal === look.animal));
    if (used.length < animals.length * outfits.length) {
      assert(!used.some((v) => v.animal === look.animal && v.outfit === look.outfit));
    }
    roles.push({ look });
    used.push(look);
  }
});

test('직원 목록에서 빠진 디렉터도 고려하며 같은 난수가 반복되어도 새 색상을 찾는다', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const roles: { look: Look }[] = [];
  const director = defaultLook('director');
  for (let i = 0; i < 36; i++) {
    const look = randomLook(roles);
    if (i < animals.length - 1) assert.notEqual(look.animal, director.animal);
    assert.notEqual(look.color, director.color);
    assert(!roles.some((role) => role.look.color === look.color));
    roles.push({ look });
  }
});
