import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildPrompt, readRoster } from '../packages/agents/roster.ts';

async function fixture(t: test.TestContext) {
  const base = await mkdtemp(join(tmpdir(), 'ai-studio-roster-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, 'project');
  const directory = join(root, '.codex', 'agents');
  await mkdir(root);
  return { base, root, directory };
}

function toml(id: string) {
  return `name = "${id}"
description = "문구와 동작 #1"
developer_instructions = """
첫 줄
둘째 줄
"""
`;
}

test('일반 프로젝트는 총괄, 기획, 개발, 독립 QA를 제공하고 호출 간 상태를 공유하지 않는다', async (t) => {
  const { root, directory } = await fixture(t);
  const list = await readRoster(root);
  assert.deepEqual(
    list.map((r) => r.id),
    ['producer', 'planner', 'developer', 'qa_reviewer'],
  );
  assert.deepEqual(
    list.map((r) => r.canWrite),
    [false, false, true, false],
  );
  for (const role of list) assert.ok(role.name && role.description && role.instructions);
  list[0].canWrite = true;
  await mkdir(directory, { recursive: true });
  assert.equal((await readRoster(root))[0].canWrite, false);
});

test('프로젝트 정의를 읽고 게임 팀의 네 검토 전담과 선언한 읽기 전용 설정을 유지한다', async (t) => {
  const { root, directory } = await fixture(t);
  await mkdir(directory, { recursive: true });
  const ids = [
    'balance_planner',
    'qa_reviewer',
    'combat_planner',
    'game_planner',
    'unity_engineer',
    'producer',
  ];
  for (const id of ids) await writeFile(join(directory, id + '.toml'), toml(id));
  await writeFile(
    join(directory, 'analyst.toml'),
    toml('data_inspector') + 'sandbox_mode = "read-only"',
  );
  const list = await readRoster(root);
  assert.deepEqual(
    list.map((r) => r.name),
    [
      '총괄 프로듀서',
      '수석 게임 기획',
      '전투·레벨 기획',
      '경제·밸런스 기획',
      'Unity 게임 로직 개발',
      '독립 QA',
      'data inspector',
    ],
  );
  assert.deepEqual(
    list.filter((r) => r.canWrite).map((r) => r.id),
    ['unity_engineer'],
  );
  assert.equal(list[1].instructions, '첫 줄\n둘째 줄');
  assert.equal(list[1].description, '문구와 동작 #1');
});

test('깨진 파일, 중복 식별자, 경로 형태 이름과 과도하게 큰 파일은 제외한다', async (t) => {
  const { root, directory } = await fixture(t);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'bad.toml'), 'name = "닫지 않음');
  await writeFile(join(directory, 'empty.toml'), 'description = "설명"');
  await writeFile(join(directory, 'path.toml'), toml('../outside'));
  await writeFile(join(directory, 'large.toml'), toml('large') + '#' + 'x'.repeat(65536));
  await writeFile(join(directory, 'one.toml'), toml('worker'));
  await writeFile(join(directory, 'two.toml'), toml('worker'));
  assert.deepEqual(
    (await readRoster(root)).map((r) => r.id),
    ['producer', 'worker'],
  );
});

test('설정 폴더와 역할 파일 모두 심볼릭 링크를 따라가지 않는다', async (t) => {
  const { root, base, directory } = await fixture(t);
  const external = join(base, 'external');
  const externalRole = join(external, 'agents', 'outside.toml');
  await mkdir(join(external, 'agents'), { recursive: true });
  await writeFile(externalRole, toml('outside'));
  const codex = join(root, '.codex');
  const folderLink = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(external, codex, folderLink);
  assert.ok(!(await readRoster(root)).some((r) => r.id === 'outside'));
  await rm(codex);
  await mkdir(codex);
  await symlink(join(external, 'agents'), directory, folderLink);
  assert.ok(!(await readRoster(root)).some((r) => r.id === 'outside'));
  await rm(directory);
  await mkdir(directory);
  try {
    await symlink(externalRole, join(directory, 'linked.toml'), 'file');
  } catch (error) {
    if (
      process.platform !== 'win32' ||
      !(error instanceof Error && 'code' in error) ||
      error.code !== 'EPERM'
    )
      throw error;
    t.diagnostic('이 Windows 계정에서는 파일 심볼릭 링크를 생성할 수 없어 폴더 연결만 검증했습니다.');
  }
  await writeFile(join(directory, 'inside.toml'), toml('inside'));
  assert.deepEqual(
    (await readRoster(root)).map((r) => r.id),
    ['producer', 'inside'],
  );
});

test('첫 작업과 후속 작업은 요청, 역할, 편집권, 검증 보고 형식을 구분한다', async (t) => {
  const { root } = await fixture(t);
  const [producer, , developer, qa] = await readRoster(root);
  const task = {
    project: { name: '연습실', path: root },
    title: '키 입력',
    request: '이동 지연 조사',
    role: developer,
  };
  const initial = buildPrompt(task);
  for (const part of [
    root,
    task.title,
    task.request,
    developer.instructions,
    'AGENTS.md',
    '재위임',
    '읽기 전용',
    '### 근거와 검증',
  ]) {
    assert.ok(initial.includes(part), part);
  }
  assert.doesNotMatch(initial, /이전 보고서|후속 요청|undefined/);
  const next = buildPrompt({
    ...task,
    write: true,
    previousReport: '두 틱 지연',
    feedback: '입력 처리만 수정해 줘',
  });
  for (const part of [task.request, '두 틱 지연', '입력 처리만 수정해 줘', '편집 허용'])
    assert.ok(next.includes(part));
  for (const role of [producer, qa, { ...qa, canWrite: true }]) {
    assert.match(buildPrompt({ ...task, role, write: true }), /읽기 전용/);
  }
});
