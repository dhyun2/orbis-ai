import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import { check, InputError } from '@studio/contracts';
import type { EngineProject, EngineRun, EngineTask } from './domain.ts';

const areas = { unity_engineer: 'gameplay', ux_designer: 'design', integrator: 'integration' };
type Agent = keyof typeof areas;
type Approval = {
  projectId: string;
  path: string;
  python: string;
  studioSha256: string;
  rolesSha256: string;
  roles: Record<string, Agent>;
};
type Permit = { file: string; digest: string; base: string; marker: string };
const prepared = new Map<string, Permit>();
const sha = (body: Buffer) => createHash('sha256').update(body).digest('hex');

function plain(path: string) {
  check(
    isAbsolute(path) && realpathSync(path) === path && lstatSync(path).isFile(),
    '승인한 일반 파일 경로를 확인하세요.',
  );
  return readFileSync(path);
}

// App-owned and outside every agent directory. No renderer command or project
// file may grant a new project, role, script, or interpreter this capability.
function approval(file: string) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  check(
    stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0,
    '게임 편집 승인 파일은 현재 사용자만 접근할 수 있어야 합니다.',
  );
  const bytes = plain(file);
  const config: Approval = JSON.parse(bytes.toString('utf8'));
  check(
    config &&
      typeof config.projectId === 'string' &&
      typeof config.path === 'string' &&
      typeof config.python === 'string' &&
      config.roles &&
      typeof config.roles === 'object' &&
      !Array.isArray(config.roles) &&
      Object.values(config.roles).every((a) => typeof a === 'string' && Object.hasOwn(areas, a)),
    '게임 편집 승인 정보를 확인하세요.',
  );
  return { config, digest: sha(bytes) };
}

const gitSettings = {
  'core.hooksPath': '/dev/null',
  'core.fsmonitor': 'false',
  'core.untrackedCache': 'false',
  'core.attributesFile': '/dev/null',
  'protocol.allow': 'never',
  'submodule.recurse': 'false',
  'maintenance.auto': 'false',
  'gc.auto': '0',
};
const env: NodeJS.ProcessEnv = {
  PATH: '/usr/bin:/bin',
  LC_ALL: 'C',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_NO_REPLACE_OBJECTS: '1',
  GIT_NO_LAZY_FETCH: '1',
  GIT_ATTR_NOSYSTEM: '1',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_CONFIG_COUNT: String(Object.keys(gitSettings).length),
};
Object.entries(gitSettings).forEach(([key, value], i) => {
  env['GIT_CONFIG_KEY_' + i] = key;
  env['GIT_CONFIG_VALUE_' + i] = value;
});
function command(cwd: string, program: string, args: string[], signal: AbortSignal, input?: string) {
  signal.throwIfAborted();
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      program,
      args,
      { cwd, env, signal, timeout: 180_000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error)
          reject(
            signal.reason ?? new InputError('게임 작업 공간 검사 실패. ' + stderr.trim().slice(-450)),
          );
        else resolve(stdout.trimEnd());
      },
    );
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
}

// Use the exact verified bytes for both modules. Python's normal script path,
// site packages and bytecode caches must not supply a different "roles".
const bootstrap = `
import json, sys, types
sources = json.load(sys.stdin)
for name, filename, source in sources:
    module = types.ModuleType(name)
    module.__file__ = filename
    sys.modules[name] = module
    sys.argv[0] = filename
    exec(compile(source, filename, 'exec'), module.__dict__)
`;
function tools(config: Approval) {
  const { path, python } = config;
  check(
    isAbsolute(path) && realpathSync(path) === path && lstatSync(join(path, '.git')).isDirectory(),
    '승인한 게임 저장소 루트를 확인하세요.',
  );
  check(
    isAbsolute(python) &&
      realpathSync(python) === python &&
      lstatSync(python).isFile() &&
      !python.startsWith(path + sep),
    '승인한 Python 실행 경로를 확인하세요.',
  );
  const read = (name: string, script: string, hash: string) => {
    const file = join(path, 'tools', script),
      bytes = plain(file);
    check(sha(bytes) === hash, script + ' 내용이 승인한 버전과 다릅니다.');
    return [name, file, bytes.toString('utf8')];
  };
  const input = JSON.stringify([
    read('roles', 'roles.py', config.rolesSha256),
    read('__main__', 'studio.py', config.studioSha256),
  ]);
  return (signal: AbortSignal, ...args: string[]) =>
    command(path, python, ['-I', '-B', '-S', '-X', 'utf8', '-c', bootstrap, ...args], signal, input);
}

async function head(path: string, signal: AbortSignal) {
  const git = (...args: string[]) => command(path, '/usr/bin/git', args, signal);
  const names = await git('config', '--list', '--name-only', '-z');
  check(
    !names
      .split('\0')
      .some((k) =>
        /^filter\..+\.(clean|smudge|process)$|^diff\..+\.(textconv|command)$|^diff\.external$|^core\.worktree$|^extensions\.partialclone$/i.test(
          k,
        ),
      ),
    '외부 필터 또는 별도 작업 경로를 사용하는 저장소입니다.',
  );
  check((await git('rev-parse', '--show-toplevel')) === path, '게임 저장소 위치가 변경되었습니다.');
  return git('rev-parse', '--verify', 'HEAD');
}

function record(cwd: string, root: string) {
  check(realpathSync(cwd) === cwd, '게임 작업 폴더가 변경되었습니다.');
  const dir = join(root, '.git', 'worktrees', basename(cwd));
  check(
    plain(join(cwd, '.git')).toString().trimEnd() === 'gitdir: ' + dir,
    '연결된 게임 워크트리가 변경되었습니다.',
  );
  return plain(join(dir, 'studio-task.json'));
}

export async function prepareGameWork(
  workspaces: string,
  p: EngineProject,
  t: EngineTask,
  run: EngineRun,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (!run.write) return null;
  const file = join(dirname(workspaces), 'game-work.local.json');
  const permit = approval(file);
  if (!permit || permit.config.projectId !== p.id) return null;
  const { config, digest } = permit;
  check(
    config.path === p.path && !p.writerSourceId && t.projectId === p.id && t.roleId === run.role.id,
    '승인한 게임 프로젝트와 요청 정보가 다릅니다.',
  );
  if (!Object.hasOwn(config.roles, t.roleId)) return null;
  const role = [...p.roles, ...p.custom].find((r) => r.id === t.roleId);
  check(
    role?.canWrite &&
      run.role.canWrite &&
      (role.provider ?? 'codex') === 'codex' &&
      (run.role.provider ?? 'codex') === 'codex',
    '게임 코드 편집 권한이 없습니다.',
  );
  const invoke = tools(config);
  const agent = config.roles[t.roleId],
    area = areas[agent];
  const ticket = 'orbis-' + randomUUID();
  const dest = join(workspaces, 'game-worktrees'),
    cwd = join(dest, ticket + '-' + area);
  check(
    isAbsolute(workspaces) && !dest.startsWith(p.path + sep) && !p.path.startsWith(workspaces + sep),
    '게임 원본과 분리된 작업 경로가 필요합니다.',
  );
  const base = await head(p.path, signal);
  const dirty = !!(await command(
    p.path,
    '/usr/bin/git',
    ['status', '--porcelain=v1', '-z', '--untracked-files=normal'],
    signal,
  ));
  for (const folder of [workspaces, dest]) {
    if (!lstatSync(folder, { throwIfNoEntry: false })) mkdirSync(folder, { mode: 0o700 });
    check(
      realpathSync(folder) === folder && lstatSync(folder).isDirectory(),
      '게임 작업 폴더 경로가 올바르지 않습니다.',
    );
  }
  // studio.py snapshots only the team's required guidance from a dirty source.
  await invoke(signal, 'start', ticket, agent, '--dest', dest);
  const bytes = record(cwd, p.path),
    meta = JSON.parse(bytes.toString());
  check(
    meta.ticket === ticket &&
      meta.agent === agent &&
      meta.owner === area &&
      meta.base === base &&
      (await head(cwd, signal)) === base,
    '새 워크트리의 담당자 또는 기준 커밋이 다릅니다.',
  );
  signal.throwIfAborted();
  prepared.set(cwd, { file, digest, base, marker: sha(bytes) });
  signal.addEventListener('abort', () => prepared.delete(cwd), { once: true });
  return { cwd, area, base, dirty };
}

export async function checkGameWork(cwd: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const permit = prepared.get(cwd);
  check(permit, '이번 실행에서 준비한 게임 워크트리가 아닙니다.');
  prepared.delete(cwd);
  const current = approval(permit.file);
  check(current && current.digest === permit.digest, '게임 편집 승인이 변경되었습니다.');
  const invoke = tools(current.config);
  check(
    sha(record(cwd, current.config.path)) === permit.marker &&
      (await head(cwd, signal)) === permit.base,
    '게임 워크트리의 기준 또는 커밋이 변경되었습니다.',
  );
  return invoke(signal, 'guard', cwd);
}
