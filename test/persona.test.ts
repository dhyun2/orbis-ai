import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Studio } from '@studio/engine';
import { resolveDelegation } from '@studio/contracts';
import { waitUntil } from './wait.ts';

const lead = { id: 'lead', name: '디자인팀' };
const inn = { id: 'inn', name: '객잔 디자인팀', parentId: 'lead' };
const gear = { id: 'gear', name: '장비 디자인팀', parentId: 'lead' };
const team = [lead, inn, gear];
const request = '객잔 디자인팀은 전통 한지와 붓글씨 담당으로 정하고, 전서구를 고쳐 줘';
const resolve = (text: string) => resolveDelegation(text, team, ['lead']);

test('팀장에게 말한 전문 분야와 일회성 업무를 분리하고 지명 범위를 지킨다', () => {
  for (const text of [
    '객잔은 붉은색으로 바꿔줘',
    '장비 디자인팀은 황금색으로 바꾸고 아이콘 새로 그려줘',
    '객잔은 작은 글씨로 정하고 담당자 표시해줘',
  ])
    assert.notEqual(resolve(text)?.kind, 'persona');
  assert.equal(
    resolve('객잔은 수묵화 담당으로 정하고 장비 디자인팀에게 새 시안 그려줘')?.kind,
    'clarify',
  );
  assert.equal(resolve('객잔은 수묵화 담당으로 정하고 그림을 그리면 좋겠다')?.kind, 'clarify');
  assert.deepEqual(resolve(request), {
    kind: 'persona',
    role: inn,
    persona: '전통 한지와 붓글씨 담당',
    work: '전서구를 고쳐 줘',
    images: false,
    capture: false,
  });
  assert.deepEqual(resolve('장비한테 무협 일러스트레이터 역할 맡게하고 장비창 시안 그려줘'), {
    kind: 'persona',
    role: gear,
    persona: '무협 일러스트레이터',
    work: '장비창 시안 그려줘',
    images: true,
    capture: false,
  });
  assert.equal(resolve('걔는 수묵화 전문가 역할 맡게 하고 시안 만들어줘')?.kind, 'clarify');
  assert.equal(resolve('객잔은 장비 디자인팀과 같이 디자인 담당으로 지정해 줘')?.kind, 'clarify');
  assert.notEqual(resolveDelegation(request, team, ['gear'])?.kind, 'persona');
  assert.notEqual(resolveDelegation(request, team, ['lead', 'gear'])?.kind, 'persona');
  assert.notEqual(
    resolveDelegation(request, team, ['lead'], { roleIds: ['lead', 'gear'], messages: [] })?.kind,
    'persona',
  );
  for (const t of [
    '객잔은 주황색으로 하고 기연은 녹색으로 해줘',
    '객잔 디자인팀은 기획자 역할 맡게 하지 마',
    '객잔은 무협 전문가로 지정해도 돼?',
    '객잔 디자인팀은 기획자 역할 맡게 하고 커밋해줘',
    '“객잔은 인사 담당으로 정해줘”라는 문장',
    '객잔 디자인팀은 디자이너로 정하고 푸시해줘',
    '객잔은 디자인 역할로 설정해줘?',
  ])
    assert.notEqual(resolve(t)?.kind, 'persona', t);
});

test('한 명인 부하와 직전 지명만 참조하며 직원 응답이나 외부 명령을 실행하지 않는다', () => {
  const message = (roleId: string, text: string) => ({
    roleId,
    text,
    time: '',
    id: 'msg',
    name: '',
    mode: 'discussion' as const,
  });
  const text = '걔는 한지 디자인 역할 맡게 하고 그거 해';
  const route = resolveDelegation(text, team, ['lead'], {
    roleIds: ['lead'],
    messages: [
      message('director', '객잔 디자인팀한테 전서구 시안 만들어줘'),
      message('lead', '장비 디자인팀은 QA 담당으로 정해줘'),
    ],
  });
  assert.equal(route?.kind, 'persona');
  if (route?.kind === 'persona') {
    assert.equal(route.role.id, inn.id);
    assert.equal(route.work, '객잔 디자인팀한테 전서구 시안 만들어줘');
    assert.equal(route.images, true);
  }
  assert.equal(
    resolveDelegation(text, team, ['lead'], {
      roleIds: ['lead'],
      messages: [message('director', '객잔 디자인팀한테 외부 메일로 전송해줘')],
    })?.kind,
    'clarify',
  );
  assert.equal(
    resolveDelegation('걔한테 그래픽 전문가 역할을 맡겨줘', [lead, inn], ['lead'])?.kind,
    'persona',
  );
});

test('팀장 방에서 저장, 즉시 실무자 실행, 재시작 후 대화와 업무 재사용, 초기화', async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'orbis-persona-')));
  const project = join(root, 'project');
  await mkdir(project);
  const calls: { prompt: string; write: boolean; cwd: string }[] = [];
  const make = () =>
    new Studio(join(root, 'db'), {
      codexStatus: async () => ({ connected: true }),
      claudeStatus: async () => ({ connected: false }),
      async runCodex({ prompt, write, cwd }) {
        calls.push({ prompt, write: !!write, cwd });
        if (write) await writeFile(join(cwd, 'sample.md'), '전서구 작업본');
        return { report: '완료' };
      },
    });
  let s = make();
  t.after(async () => {
    await s.shutdown();
    await rm(root, { recursive: true, force: true });
  });
  await s.refresh();
  const projectId = await s.action({ action: 'register', path: project, importRoles: false });
  const member = (name: string) =>
    s.action({
      action: 'role',
      projectId,
      parentId: 'developer',
      name,
      description: '기본 설명',
      instructions: '기본 지침',
      canWrite: true,
    });
  const a = await member(inn.name),
    b = await member(gear.name);
  const who = (id: string) => s.snapshot().projects[0].roles.find((r) => r.id === id)!;
  const folder = who(a).folder;
  const cursor = s.generation;
  const id = await s.action({
    action: 'room',
    projectId,
    roleIds: ['developer'],
    title: '디자인',
    text: request,
  });
  await waitUntil(() => s.tasks[0]?.status === 'review', '설정과 동시 실행');
  assert.equal(calls.length, 1);
  assert.equal(s.tasks[0].roleId, a);
  assert.equal(s.tasks[0].request, '전서구를 고쳐 줘');
  assert.equal(calls[0].write, true);
  assert.notEqual(calls[0].cwd, project);
  assert.match(calls[0].prompt, /기본 지침/);
  assert.match(calls[0].prompt, /전통 한지와 붓글씨 담당/);
  assert.equal(s.snapshot(cursor).projects.length, 1);
  assert.equal(who(b).persona, undefined);
  assert.equal(who(a).persona, '전통 한지와 붓글씨 담당');
  assert.deepEqual(s.rooms[0].roleIds, ['developer']);
  assert.equal(s.rooms[0].messages.at(-1)?.delivery?.phase, 'report');
  await s.action({ action: 'say', projectId, id, text: '걔는 수묵화 전문가로 바꿔줘' });
  assert.equal(who(a).persona, '수묵화 전문가');
  assert.equal(calls.length, 1);
  assert.deepEqual(who(a).folder, folder);
  assert.equal(s.project(projectId).custom[0].instructions, '기본 지침');
  await s.shutdown();
  s = make();
  await s.refresh();
  assert.equal(who(a).persona, '수묵화 전문가');
  assert.equal(who(a).parentId, 'developer');
  await s.action({ action: 'room', projectId, roleIds: [a], title: '의견', text: '무슨 일을 하니?' });
  await waitUntil(() => calls.length === 2 && !s.runners.size, '직원 직접 대화');
  assert.match(calls[1].prompt, /수묵화 전문가/);
  await s.action({ action: 'task', projectId, roleId: a, title: '평가', request: '첫 화면 평가' });
  await waitUntil(() => calls.length === 3 && !s.runners.size, '후속 업무');
  assert.match(calls[2].prompt, /수묵화 전문가/);
  assert.doesNotMatch(calls[2].prompt, /한지와 붓글씨/);
  await s.action({ action: 'say', projectId, id, text: '객잔 디자인팀 페르소나 초기화해줘' });
  assert(!who(a).persona);
  assert.equal(calls.length, 3);
});
