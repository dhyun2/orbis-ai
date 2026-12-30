import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { unityRoot, type Workspace, type ChangeFile, type QualityCheck } from '@studio/workspace';
import { developerArea, ownsFile, runQuality } from '../packages/workspace/quality.ts';

const role = (id: string) => ({ id, canWrite: true, provider: 'codex' });
const dev = role('unity_engineer');
const lead = role('integrator');
const design = role('ux_designer');
const edit = (path: string, status: ChangeFile['status'] = 'M', roleId = dev.id) => ({
  path,
  status,
  roleId,
});
async function write(root: string, path: string, contents: string) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents);
}

async function fixture(t: test.TestContext, game = false) {
  const temp = await mkdtemp(join(tmpdir(), 'quality-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const source = join(temp, 'source'),
    candidate = join(temp, 'candidate');
  await write(source, 'gameplay/source.js', 'const n=1;\n');
  if (game) {
    await write(source, 'tools/studio.py', '# marker');
    await write(source, 'Unity/Assets/Game/Contracts.cs', '');
    await mkdir(join(source, 'Unity/Assets/Game/Gameplay'));
    await mkdir(join(source, 'Unity/Assets/Game/Design'));
    await write(source, 'gameplay/tests/original.test.js', 'original');
    await write(
      source,
      'tools/roles.py',
      `from pathlib import Path
import os,sys,subprocess
assert sys.argv[1:]==['check','gameplay']
assert not os.getenv('OPENAI_API_KEY')
assert Path('gameplay/tests/original.test.js').read_text()=='original'
assert 'const n=2' in Path('gameplay/source.js').read_text()
subprocess.run(['node','--version'],check=True)
Path('probe.txt').write_text('test only')
print('checked gameplay')
print('Bearer hidden01234')
`,
    );
  }
  await cp(source, candidate, { recursive: true });
  execFileSync('git', ['init', '--quiet'], { cwd: candidate });
  execFileSync('git', ['add', '--', '.'], { cwd: candidate });
  await write(candidate, 'gameplay/source.js', 'const n=2;\n');
  const p: Workspace = { path: source, roles: [dev, lead, design], custom: [] };
  if (game) p.unityRoot = unityRoot(p);
  return { p, candidate };
}

test('게임 직군은 Unity 파일과 메타를 함께 담당하며 통합도 보호 자료와 도구를 변경하지 못합니다', () => {
  const p = { game: true, guard: '원본 편집 금지' };
  assert.equal(developerArea(p, dev), 'gameplay');
  assert.equal(developerArea(p, role('qa_reviewer')), '');
  assert.equal(developerArea(p, { ...lead, provider: 'claude' }), '');
  assert(ownsFile(p, dev, 'Unity/Assets/Game/Gameplay.meta'));
  assert(ownsFile(p, design, 'Unity/Assets/Game/Resources/heading.ttf.meta'));
  assert(ownsFile(p, design, 'preview/cloud-icon.svg'));
  assert(ownsFile(p, dev, 'Unity/Checks/Ledger/Program.cs'));
  assert(ownsFile(p, role('story_writer'), 'story/chapters.js'));
  assert(ownsFile(p, role('marketing_lead'), 'marketing/index.html'));
  assert(ownsFile(p, lead, 'Unity/Assets/Game/Contracts.cs'));
  assert(!ownsFile(p, lead, 'gameplay/source.js'));
  for (const path of [
    'tools/roles.py',
    'Unity/Tools/Menus/export.mjs',
    'Unity/Checks/Ledger/Ledger.csproj',
    'docs/AGENTS.md',
    'gameplay/AGENTS.md',
    '../x',
    '.env',
    '.github/workflows/a.yml',
    'CI/deploy.yml',
    'Jenkinsfile',
    'settings/keystore.jks',
    'Unity/Assets/Game/Resources/RiftEndpoint.txt.meta',
  ]) {
    for (const r of [lead, dev, design]) assert(!ownsFile(p, r, path), path);
  }
});

test('일반 프로젝트의 배정과 읽기 전용 직원 경계', () => {
  const p: { bindings: { id: string; path: string }[] } = { bindings: [] };
  assert.equal(developerArea(p, dev), 'project');
  assert(!ownsFile(p, { ...dev, canWrite: false }, 'main.js'));
  p.bindings.push({ id: dev.id, path: 'src' });
  assert.equal(developerArea(p, dev), 'src');
  assert.equal(developerArea(p, lead), '');
  assert(ownsFile(p, dev, 'src/a.js'));
  assert(!ownsFile(p, dev, 'src-old/a.js'));
  assert(!ownsFile(p, dev, 'src/../a.js'));
  assert(!ownsFile(p, lead, 'src/a.js'));
});

test('일반 JS는 실행 없이 구문과 인덱스에 반영된 공백 오류를 검사합니다', async (t) => {
  const { p, candidate } = await fixture(t);
  const file = edit('gameplay/source.js');
  await write(candidate, file.path, 'throw new Error("must not run");\n');
  const steps: QualityCheck[] = [];
  const result = await runQuality(p, candidate, [file], undefined, (c) => steps.push(c));
  assert(result.passed, JSON.stringify(result));
  assert.deepEqual(result.checks, steps);
  await write(candidate, file.path, 'const bad=;   \n');
  execFileSync('git', ['add', '--', file.path], { cwd: candidate });
  const broken = await runQuality(p, candidate, [file]);
  assert.deepEqual(
    broken.checks.filter((c) => !c.passed).map((c) => c.name),
    ['git diff --check', 'node --check'],
  );
  const forged = await runQuality(p, candidate, [edit(file.path, 'M', 'no-owner')]);
  assert(!forged.passed);
  await assert.rejects(runQuality(p, candidate, [file], AbortSignal.abort()), { name: 'AbortError' });
});

test('원본 검사만 후보 소스에 적용하고 검사 산출물과 비밀값을 분리합니다', async (t) => {
  const { p, candidate } = await fixture(t, true);
  const files = [edit('gameplay/source.js'), edit('gameplay/tests/original.test.js')];
  await write(candidate, files[1].path, 'throw new Error("do not run")');
  const result = await runQuality(p, candidate, files);
  if (process.platform === 'darwin') {
    assert(result.passed, JSON.stringify(result));
    assert.match(result.checks.at(-1)?.output ?? '', /checked gameplay/);
  } else {
    assert(!result.passed);
    assert.match(result.checks.at(-1)?.output ?? '', /격리/);
  }
  assert.doesNotMatch(JSON.stringify(result), /hidden01234/);
  for (const folder of [p.path, candidate])
    await assert.rejects(readFile(join(folder, 'probe.txt')), { code: 'ENOENT' });
  await write(candidate, 'tools/roles.py', 'print("forged")');
  const failed = await runQuality(p, candidate, files);
  assert(!failed.passed);
  assert.match(failed.checks.at(-1)?.output ?? '', /검사 도구/);
});

test('Unity 파일과 상위 폴더의 .meta 누락을 검출합니다', async (t) => {
  const { p, candidate } = await fixture(t, true);
  const path = 'Unity/Assets/Game/Design/Sprite.png';
  await write(candidate, path, 'image');
  const files = [edit(path, 'A', design.id)];
  const result = await runQuality(p, candidate, files);
  const meta = result.checks.find((c) => c.name === 'Unity .meta');
  assert(meta);
  assert.equal(meta.passed, false);
  assert.match(meta.output, /Sprite.png/);
});

test('추가한 파일의 공백을 검사하고 삭제는 구문 검사에서 제외합니다', async (t) => {
  const { p, candidate } = await fixture(t);
  const path = 'gameplay/new.js';
  const add = edit(path, 'A');
  await write(candidate, path, 'const n=1;  \n');
  const dirty = await runQuality(p, candidate, [add]);
  assert.equal(dirty.checks.find((c) => c.name === 'git diff --check')?.passed, false);
  await write(candidate, path, 'const n=1;\n');
  await rm(join(candidate, 'gameplay/source.js'));
  const clean = await runQuality(p, candidate, [add, edit('gameplay/source.js', 'D')]);
  assert(clean.passed, JSON.stringify(clean));
  assert.match(clean.checks.at(-1)?.output ?? '', /1개/);
});
test(
  '진행 중인 자동 검사를 취소하면 자식 프로세스와 대기를 중지합니다',
  { skip: process.platform !== 'darwin', timeout: 5000 },
  async (t) => {
    const { p, candidate } = await fixture(t, true);
    for (const root of [p.path, candidate])
      await write(
        root,
        'tools/roles.py',
        'import subprocess; subprocess.run(["node","-e","setTimeout(()=>{},30000)"])',
      );
    const controller = new AbortController();
    await assert.rejects(
      runQuality(p, candidate, [edit('gameplay/source.js')], controller.signal, (check) => {
        if (check.name === '원본 검사 도구 확인') setTimeout(() => controller.abort(), 180);
      }),
      { name: 'AbortError' },
    );
  },
);

test('Unity 공용 설정은 로직과 디자인 검사를 모두 요청합니다', async (t) => {
  const { p, candidate } = await fixture(t, true);
  const path = 'Unity/ProjectSettings/Test.asset';
  await write(candidate, path, 'setting: 1\n');
  for (const root of [p.path, candidate])
    await write(root, 'tools/roles.py', 'import sys; print(sys.argv[2])');
  const result = await runQuality(p, candidate, [edit(path, 'A', lead.id)]);
  assert.deepEqual(
    result.checks.slice(-2).map((c) => c.name),
    ['python3 -B tools/roles.py check gameplay', 'python3 -B tools/roles.py check design'],
  );
  if (process.platform === 'darwin') assert(result.passed, JSON.stringify(result));
});

test('AI_STUDIO_PYTHON은 절대 경로의 외부 실행기만 선택합니다', async (t) => {
  const { p, candidate } = await fixture(t, true);
  const previous = process.env.AI_STUDIO_PYTHON;
  t.after(() => {
    if (previous === undefined) delete process.env.AI_STUDIO_PYTHON;
    else process.env.AI_STUDIO_PYTHON = previous;
  });
  const file = edit('gameplay/source.js');
  await write(candidate, 'python3', 'do not run');
  for (const path of ['python3', join(candidate, 'python3')]) {
    process.env.AI_STUDIO_PYTHON = path;
    const result = await runQuality(p, candidate, [file]);
    assert(!result.passed);
    assert.match(result.checks.at(-1)?.output ?? '', /PYTHON|Python/);
  }
});

test('후보 작업공간에 Unity 표식을 추가해도 배정 범위가 넓어지지 않습니다', async (t) => {
  const { p, candidate } = await fixture(t, true);
  assert.equal(p.unityRoot, 'Unity/Assets/Game');
  const path = 'Unity/Assets/Other/Gameplay/Scene.cs';
  await write(candidate, 'Unity/Assets/Other/Contracts.cs', '');
  await write(candidate, 'Unity/Assets/Other/Design/View.cs', '');
  await write(candidate, path, '');
  assert(!ownsFile(p, dev, path));
  assert(ownsFile(p, lead, path));
  const result = await runQuality(p, candidate, [edit(path, 'A')]);
  assert(!result.passed);
  assert.equal(result.checks[0].name, '담당 경계');
  assert.equal(result.checks.length, 1);
});
