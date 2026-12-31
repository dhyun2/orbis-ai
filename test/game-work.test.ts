import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { AgentRequest } from '@studio/agents';
import { Studio } from '@studio/engine';
import { waitUntil } from './wait.ts';
import type { EngineProject, EngineTask, EngineRun } from '../packages/engine/domain.ts';
import { prepareGameWork, checkGameWork } from '../packages/engine/game-work.ts';

// A disposable local Git repo and two stand-ins. Never read the user's project
// or their app profile, and never run a tool from either of those directories.
const roles = `from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
AREAS={'unity_engineer':'gameplay','ux_designer':'design','integrator':'integration'}
`;
const studio = `import sys, subprocess, json, roles
from pathlib import Path
def git(root,*args):
    return subprocess.check_output(['git',*args],cwd=root,text=True).strip()
if sys.argv[1] == 'start':
    _,_,ticket,agent,flag,dest=sys.argv
    assert flag=='--dest' and roles.ROOT==Path.cwd()
    area=roles.AREAS[agent]
    tree=Path(dest)/(ticket+'-'+area)
    git(roles.ROOT,'worktree','add','-b','role/'+area+'/'+ticket,str(tree),'HEAD')
    marker=Path(git(tree,'rev-parse','--absolute-git-dir'))/'studio-task.json'
    marker.write_text(json.dumps(dict(ticket=ticket,agent=agent,owner=area,base=git(tree,'rev-parse','HEAD'))))
elif sys.argv[1] == 'guard':
    tree=Path(sys.argv[2])
    if (tree/'wrong.txt').exists():
        raise SystemExit('범위 밖')
    print('guard 통과',tree.name)
else:
    raise SystemExit(1)
`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function fixture(t: TestContext) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'orbis mock-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const path = join(base, 'project'),
    workspaces = join(base, 'workspaces'),
    file = join(base, 'game-work.local.json');
  const tools = join(path, 'tools');
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, 'roles.py'), roles);
  writeFileSync(join(tools, 'studio.py'), studio);
  const git = (...args: string[]) =>
    execFileSync(
      '/usr/bin/git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      {
        cwd: path,
        encoding: 'utf8',
        env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
      },
    ).trim();
  git('init', '-q', '--template=');
  git('add', 'tools');
  git('commit', '-qm', 'fixture');
  writeFileSync(join(path, 'dirty.txt'), '기존 미커밋');
  const role = {
    id: 'editor',
    name: '편집 담당',
    description: '',
    instructions: '',
    canWrite: true,
    provider: 'codex' as const,
  };
  const project: EngineProject = {
    id: 'project',
    name: '모의 프로젝트',
    path,
    roles: [],
    custom: [role],
    git: true,
    game: true,
    guard: '',
    floors: [],
    areas: [],
    unityRoot: '',
    created: '',
  };
  const run: EngineRun = {
    write: true,
    version: 1,
    role,
    created: '',
    events: [],
    feedback: '',
    status: 'running',
  };
  const task: EngineTask = {
    id: 'job',
    projectId: project.id,
    roleId: role.id,
    roleName: role.name,
    title: '모의 수정',
    request: '작업',
    number: 1,
    scope: '',
    created: '',
    updated: '',
    runs: [run],
    status: 'running',
  };
  const settings = {
    projectId: project.id,
    path,
    roles: { editor: 'ux_designer' },
    studioSha256: sha(studio),
    rolesSha256: sha(roles),
    python: execFileSync(
      'python3',
      ['-I', '-c', 'import sys,os;print(os.path.realpath(sys.executable))'],
      { encoding: 'utf8' },
    ).trim(),
  };
  function approve() {
    writeFileSync(file, JSON.stringify(settings), { mode: 0o600 });
  }
  const controller = new AbortController();
  const prepare = () => prepareGameWork(workspaces, project, task, run, controller.signal);
  return {
    approve,
    settings,
    controller,
    prepare,
    path,
    project,
    task,
    run,
    workspaces,
    file,
    tools,
    git,
  };
}

test('대화로 지시한 게임 편집은 작업자에게 쓰기 가능한 워크트리를 전달하고 검사 결과를 같은 대화에 보고한다', async (t) => {
  const { settings, approve, workspaces, path, git } = fixture(t);
  const calls: AgentRequest[] = [];
  const engine = new Studio(join(dirname(workspaces), 'studio.sqlite'), {
    codexStatus: async () => ({ connected: true, auth: 'fixture' }),
    runCodex: async (options) => {
      calls.push(options);
      if (options.write && options.cwd.startsWith(join(workspaces, 'game-worktrees') + '/')) {
        mkdirSync(join(options.cwd, 'design'));
        writeFileSync(join(options.cwd, 'design', 'menu.ts'), '// 새 메뉴\n');
      }
      return { report: '객잔 메뉴 수정 완료' };
    },
  });
  try {
    await engine.refresh();
    const projectId = await engine.action({ action: 'register', path, importRoles: false });
    const roleId = await engine.action({
      action: 'role',
      projectId,
      name: '객잔 디자인팀',
      description: '화면 설계',
      instructions: '객잔 메뉴 담당',
      canWrite: true,
    });
    settings.projectId = projectId;
    Object.assign(settings.roles, { [roleId]: 'ux_designer' });
    approve();
    const base = git('rev-parse', 'HEAD');
    const id = await engine.action({
      action: 'room',
      projectId,
      roleIds: [roleId],
      title: '메뉴 변경',
      text: '객잔의 메뉴 버튼을 수정해 줘',
    });
    await waitUntil(
      () => ['review', 'failed'].includes(engine.tasks[0]?.status),
      '워크트리 편집과 검사 완료',
    );
    const { tasks, rooms } = engine.snapshot();
    const task = tasks[0],
      run = task.runs[0];
    assert.equal(task.status, 'review', run.error);
    assert.equal(calls.length, 1);
    const [worker] = calls;
    assert.equal(worker.write, true);
    assert.notEqual(worker.cwd, path);
    assert.match(worker.prompt, /독립 워크트리/);
    assert.match(worker.prompt, /제자리에서 직접 편집/);
    assert.match(worker.prompt, /tools\/roles\.py status/);
    assert.match(worker.prompt, /담당 영역은 design/);
    assert.match(worker.prompt, /직접 편집하고 관련 검사를 실행/);
    assert.doesNotMatch(worker.prompt, /제출 폴더에만/);
    assert.deepEqual(run.gameWork, { cwd: worker.cwd, area: 'design', base, dirty: true });
    assert.equal(readFileSync(join(worker.cwd, 'design', 'menu.ts'), 'utf8'), '// 새 메뉴\n');
    assert.equal(git('status', '--porcelain'), '?? dirty.txt');
    assert.match(run.report ?? '', /담당 경로 검사 통과\nguard 통과/);
    const reply = rooms.find((r) => r.id === id)?.messages.at(-1);
    assert.deepEqual(reply?.delivery, { taskId: task.id, version: 1, phase: 'report' });
    assert.match(reply?.text ?? '', /객잔 메뉴 수정 완료/);
  } finally {
    await engine.shutdown();
  }
});

test('승인된 게임 직원마다 고유 워크트리를 열고 원본과 직전 실행의 변경을 보존한다', async (t) => {
  const { approve, settings, prepare, git, path, controller } = fixture(t);
  const head = git('rev-parse', 'HEAD');
  const dirs = new Set();
  for (const [agent, area] of [
    ['ux_designer', 'design'],
    ['unity_engineer', 'gameplay'],
    ['integrator', 'integration'],
  ]) {
    settings.roles.editor = agent;
    approve();
    const result = await prepare();
    assert.ok(result);
    assert.equal(result.base, head);
    assert.equal(result.area, area);
    assert.equal(result.dirty, true);
    assert.equal(existsSync(join(result.cwd, 'dirty.txt')), false);
    writeFileSync(join(result.cwd, 'change.txt'), '작업본');
    dirs.add(result.cwd);
    assert.match(await checkGameWork(result.cwd, controller.signal), /guard 통과/);
    await assert.rejects(checkGameWork(result.cwd, controller.signal), /이번 실행/);
  }
  assert.equal(dirs.size, 3);
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('status', '--porcelain'), '?? dirty.txt');
  assert.equal(readFileSync(join(path, 'dirty.txt'), 'utf8'), '기존 미커밋');
});

test('등록하지 않은 프로젝트·직원과 읽기 요청은 워크트리를 만들지 않는다', async (t) => {
  const { approve, prepare, settings, workspaces, run } = fixture(t);
  assert.equal(await prepare(), null);
  settings.projectId = 'another';
  approve();
  assert.equal(await prepare(), null);
  settings.projectId = 'project';
  settings.roles = Object.create(null);
  approve();
  assert.equal(await prepare(), null);
  settings.roles.editor = 'unity_engineer';
  approve();
  run.write = false;
  assert.equal(await prepare(), null);
  assert.equal(existsSync(workspaces), false);
});

test('동시 작업끼리 작업본을 공유하지 않으며 승인 철회와 기준 변조를 각각 차단한다', async (t) => {
  const { approve, prepare, controller, path, settings } = fixture(t);
  approve();
  const [one, two] = await Promise.all([prepare(), prepare()]);
  assert.ok(one && two);
  assert.notEqual(one.cwd, two.cwd);
  const metadata = join(path, '.git', 'worktrees', basename(one.cwd), 'studio-task.json');
  writeFileSync(metadata, '{}');
  await assert.rejects(checkGameWork(one.cwd, controller.signal), /기준 또는 커밋/);
  settings.roles.editor = 'integrator';
  approve();
  await assert.rejects(checkGameWork(two.cwd, controller.signal), /승인이 변경/);
});

test('경로·승인·해시·사용자 권한이 달라지면 시작하지 않는다', async (t) => {
  const { approve, settings, prepare, tools, project, workspaces, file, run } = fixture(t);
  approve();
  chmodSync(file, 0o644);
  await assert.rejects(prepare(), /현재 사용자/);
  chmodSync(file, 0o600);
  project.path = tools;
  await assert.rejects(prepare(), /게임 프로젝트/);
  project.path = settings.path;
  run.role.canWrite = false;
  await assert.rejects(prepare(), /편집 권한/);
  run.role.canWrite = true;
  writeFileSync(join(tools, 'roles.py'), '변조');
  await assert.rejects(prepare(), /roles.py/);
  writeFileSync(join(tools, 'roles.py'), roles);
  writeFileSync(join(tools, 'studio.py'), '변조');
  await assert.rejects(prepare(), /studio.py/);
  assert.equal(existsSync(workspaces), false);
  writeFileSync(join(tools, 'studio.py'), studio);
  symlinkSync(project.path, workspaces);
  await assert.rejects(prepare(), /게임 작업 폴더/);
  assert.equal(existsSync(join(project.path, 'game-worktrees')), false);
});

test('검사 시 같은 작업본과 승인 도구를 확인하고 경계 위반을 전파한다', async (t) => {
  const { approve, prepare, tools, controller, path } = fixture(t);
  const { signal } = controller;
  approve();
  await assert.rejects(checkGameWork(path, signal), /이번 실행/);
  const first = await prepare();
  assert.ok(first);
  writeFileSync(join(first.cwd, 'wrong.txt'), 'x');
  await assert.rejects(checkGameWork(first.cwd, signal), /범위 밖/);
  const second = await prepare();
  assert.ok(second);
  writeFileSync(join(tools, 'studio.py'), '변조');
  await assert.rejects(checkGameWork(second.cwd, signal), /studio.py/);
  controller.abort();
  await assert.rejects(prepare(), { name: 'AbortError' });
});
