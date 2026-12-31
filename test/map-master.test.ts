import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { Studio } from '@studio/engine';
import type { AgentRequest } from '@studio/agents';
import { dispatchFixture, type Fields } from './fixture.ts';
import { waitUntil } from './wait.ts';

const request = '사운드팀 만들어서 효과음 담당이랑 배경음 담당도 만들어줘';
const staff = {
  action: 'staff',
  team: { name: '사운드팀', description: '사운드 제작' },
  members: [
    { name: '효과음 담당', description: '효과음 제작' },
    { name: '배경음 담당', description: '배경음 제작' },
  ],
};

async function setup(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'orbis-map-master-')));
  const path = join(base, 'project');
  await mkdir(path);
  let response: unknown = staff;
  const calls: AgentRequest[] = [];
  const s = new Studio(join(base, 'db'), {
    codexStatus: async () => ({ connected: true }),
    async runCodex(options) {
      calls.push(options);
      return { report: JSON.stringify(response) };
    },
  });
  t.after(async () => {
    await s.shutdown();
    await rm(base, { recursive: true, force: true });
  });
  await s.refresh();
  const projectId = await s.action({ action: 'register', path, importRoles: false });
  const master = await dispatchFixture(s, projectId, {
    action: 'role',
    name: '맵마스터',
    description: '팀과 좌석 관리',
    canWrite: true,
  });
  s.projects[0].mapMasterId = master;
  async function turn(data: Fields, reply: unknown = staff) {
    response = reply;
    const id = await dispatchFixture(s, projectId, data);
    await waitUntil(() => !s.runners.size, '맵마스터 대화 완료');
    return id;
  }
  const start = (text: string, reply: unknown = staff, who = master) =>
    turn({ action: 'room', roleIds: [who], title: '조직 구성', mode: 'discussion', text }, reply);
  return { s, base, master, turn, start, calls };
}

function checkStaff(s: Studio) {
  const p = s.snapshot().projects[0];
  const seats = p.floors.flatMap((f) => f.seats);
  const ids = [staff.team, ...staff.members].map((spec) => {
    const matches = p.roles.filter((r) => r.name === spec.name);
    assert.equal(matches.length, 1, spec.name);
    const role = matches[0];
    assert.equal(role.canWrite, true);
    assert.equal(seats.filter((id) => id === role.id).length, 1);
    return role.id;
  });
  assert.ok(!p.roles.find((r) => r.id === ids[0])?.parentId);
  for (const id of ids.slice(1)) assert.equal(p.roles.find((r) => r.id === id)?.parentId, ids[0]);
  assert.equal(new Set(ids).size, 3);
  const floor = p.floors[0];
  const start = floor.seats.indexOf(ids[0]) - 2;
  assert.ok(start >= 0 && start % 3 === 0);
  assert.equal(floor.rooms[start / 3].name, staff.team.name);
  assert.deepEqual(new Set(floor.seats.slice(start, start + 2)), new Set(ids.slice(1)));
  return ids;
}

test('맵마스터의 대화 한 번으로 팀장과 팀원이 배치되고 반복 요청과 재시작에도 같은 명단을 유지한다', async (t) => {
  const { s, base, start, master, turn, calls } = await setup(t);
  const before = s.snapshot().projects[0].roles.length;
  const id = await start(request);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].write, false);
  assert.equal(s.tasks.length, 0);
  const ids = checkStaff(s);
  assert.equal(s.snapshot().projects[0].roles.length, before + 3);
  await turn({ action: 'say', id, text: request });
  assert.deepEqual(checkStaff(s), ids);
  assert.equal(s.snapshot().projects[0].roles.length, before + 3);
  const copy = join(base, 'restart');
  await backup(s.db, copy);
  const restored = new Studio(copy, { codexStatus: async () => ({ connected: false }) });
  try {
    assert.equal(restored.projects[0].mapMasterId, master);
    assert.deepEqual(checkStaff(restored), ids);
    assert.deepEqual(restored.projects[0].floors, s.projects[0].floors);
  } finally {
    await restored.shutdown();
  }
});

test('맵마스터는 필요한 역할을 물은 뒤 같은 대화의 답을 받아 팀을 구성한다', async (t) => {
  const { s, start, turn, calls } = await setup(t);
  const before = s.snapshot().projects[0].roles.length;
  const question = '어떤 담당자를 둘까요?';
  const id = await start('사운드팀 하나 만들어줘', { action: 'ask', text: question });
  assert.equal(s.rooms[0].question?.text, question);
  assert.equal(s.snapshot().projects[0].roles.length, before);
  await turn({ action: 'say', id, text: '효과음 담당이랑 배경음 담당 한 명씩' });
  assert.ok(calls[1].prompt.includes(question));
  assert.equal(s.rooms[0].question, undefined);
  checkStaff(s);
  assert.equal(s.tasks.length, 0);
});

test('일반 질문, 생성 취소, 다른 직원의 응답은 명단이나 좌석을 바꾸지 않는다', async (t) => {
  const { s, start, turn, calls } = await setup(t);
  const before = structuredClone(s.snapshot().projects[0]);
  await start('지금 있는 팀은 몇 개야?');
  assert.deepEqual(s.snapshot().projects[0], before);
  const id = await start('사운드팀 만들어 줘', { action: 'ask', text: '팀원은 몇 명이 필요한가요?' });
  await turn({ action: 'say', id, text: '아니, 취소해. 만들지 마' });
  assert.deepEqual(s.snapshot().projects[0], before);
  await start('이런 팀이 있으면 어떨까?', staff, 'developer');
  assert.deepEqual(s.snapshot().projects[0], before);
  assert.ok(calls.every((c) => !c.write));
  assert.equal(s.tasks.length, 0);
});
