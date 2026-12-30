import type { ChangeFile, ProjectScope, WorkspaceRole, QualityCheck, Quality } from './types.ts';
type QualityProject = ProjectScope & { roles?: WorkspaceRole[]; custom?: WorkspaceRole[] };
type Access = Partial<ProjectScope>;
type Environment = NodeJS.ProcessEnv & { PATH: string; HOME: string };
interface CheckOptions {
  timeout?: number;
  noIndex?: boolean;
  gameTest?: boolean;
  source?: string;
  candidate?: string;
}
import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { constants, existsSync, realpathSync } from 'node:fs';
import { cp, lstat, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { allowedName, gameOwner, gameRoot, roleGroups, unityPath, within } from './ownership.ts';

const game = (p: Access) => p.game === true || (!!p.path && gameRoot({ path: p.path }));
const isTest = (path: string) =>
  /^(?:story|design|marketing|gameplay)\/tests(?:\/|$)|^Unity\/Checks(?:\/|$)/.test(path);
const suites = ['Combat', 'Ledger', 'Journey'];

export function developerArea(p: Access, role?: WorkspaceRole) {
  if (!role?.id || role.canWrite !== true || role.provider !== 'codex') return '';
  if (game(p))
    return (
      Object.keys(roleGroups).find((k) => roleGroups[k as keyof typeof roleGroups].includes(role.id)) ||
      ''
    );
  if (p.guard) return '';
  if (!p.bindings?.length) return 'project';
  return p.bindings
    .filter((b) => b.id === role.id)
    .map((b) => b.path)
    .join(', ');
}

function permitted(path: string) {
  return (
    typeof path === 'string' &&
    path.length < 1800 &&
    path
      .split('/')
      .every(
        (name) =>
          allowedName(name) &&
          !/^(?:agents\.md|claude\.md|jenkinsfile|azure-pipelines\.ya?ml|bitbucket-pipelines\.ya?ml|ci|secrets?|private|id_[\w-]+|service[-_]?account.*|google-services\.json|GoogleService-Info\.plist|(?:moon|rift)endpoint\.txt|.*\.(?:cer|crt|der|p8|kdbx|mobileprovision|env|sqlite3))(?:\..*)?$/i.test(
            name,
          ),
      )
  );
}

export function ownsFile(p: Access, role: WorkspaceRole | undefined, path: string) {
  if (!role || !permitted(path)) return false;
  const area = developerArea(p, role);
  if (!area) return false;
  if (!game(p))
    return !p.bindings?.length || p.bindings.some((b) => b.id === role.id && within(path, b.path));
  if (
    /^(?:tools|Unity\/Tools)(?:\/|\.|$)/i.test(path) ||
    /(?:^|\/)(?:package(?:-lock)?\.json|global\.json|nuget\.config|directory\.build\..*|.*\.(?:csproj|targets|props|sln|cmd|bat|ps1|sh))$/i.test(
      path,
    )
  )
    return false;
  if (within(path, 'Unity/Checks') && !/\.(cs|md|json)$/.test(path)) return false;
  return gameOwner(path, p.unityRoot) === area;
}

async function inspect(root: string, path: string) {
  let file = root,
    stat;
  for (const name of path.split('/')) {
    file = join(file, name);
    try {
      stat = await lstat(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    if (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1)))
      throw Error('링크 또는 특수 파일은 검사할 수 없습니다. ' + path);
  }
  return stat;
}

async function boundaries(p: QualityProject, root: string, files: ChangeFile[]) {
  const roles = [...(p.roles || []), ...(p.custom || [])];
  const seen = new Set<string>();
  if (!Array.isArray(files) || !files.length) throw Error('검사할 변경이 없습니다.');
  for (const { path, roleId, status } of files) {
    const role = roles.find((r) => r.id === roleId);
    if (!ownsFile(p, role, path) || seen.has(path) || !['A', 'M', 'D'].includes(status))
      throw Error('담당 경계 밖이거나 보호된 파일입니다. ' + (permitted(path) ? path : ''));
    seen.add(path);
    const st = await inspect(root, path);
    if (status === 'D' ? st : !st?.isFile())
      throw Error('후보 파일 상태가 변경 목록과 다릅니다. ' + path);
  }
  return files.length + '개 파일의 경로와 담당자를 확인했습니다.';
}

async function checkMeta(root: string, files: ChangeFile[]) {
  const assets = new Set<string>();
  for (const { path } of files) {
    let asset = path.replace(/\.meta$/, '');
    while (asset.startsWith('Unity/Assets/')) {
      assets.add(asset);
      asset = asset.slice(0, asset.lastIndexOf('/'));
    }
  }
  for (const asset of assets) {
    const file = await inspect(root, asset);
    const meta = await inspect(root, asset + '.meta');
    if (!!file !== !!meta || (meta && (!meta.isFile() || !meta.size)))
      throw Error('원본과 .meta 파일을 함께 관리하세요. ' + asset);
  }
  return assets.size + '개 Unity 파일 및 폴더 확인';
}

// Do not execute edited test harnesses, project files or commands suggested by a worker.
// Copy the candidate data and the original test suites into a disposable, separate tree.
async function checkTree(source: string, candidate: string, root: string, dotnet: boolean) {
  for (const path of ['tools/roles.py', 'tools/studio.py']) {
    if (
      !(await inspect(source, path))?.isFile() ||
      !(await inspect(candidate, path))?.isFile() ||
      !(await readFile(join(source, path))).equals(await readFile(join(candidate, path)))
    )
      throw Error('원본 검사 도구가 바뀌었습니다. ' + path);
  }
  const trusted = [
    'tools',
    'preview/vendor',
    ...Object.keys(roleGroups)
      .filter((r) => r !== 'integration')
      .map((r) => r + '/tests'),
  ];
  if (dotnet) trusted.push(...suites.map((name) => 'Unity/Checks/' + name));
  async function copy(base: string, sub = '') {
    await cp(join(base, sub), join(root, sub), {
      recursive: true,
      mode: constants.COPYFILE_FICLONE,
      async filter(file) {
        const path = relative(base, file).split(sep).join('/');
        if (!path) return true;
        if (path !== 'preview/vendor' && !allowedName(basename(file))) return false;
        if (
          !sub &&
          (!/^(?:(?:story|marketing|gameplay|design|data|art|preview|Unity)(?:\/|$)|index\.html$)/.test(
            path,
          ) ||
            path === 'preview/vendor' ||
            isTest(path) ||
            (path === 'Unity' && !dotnet) ||
            (path.startsWith('Unity/') && !within(path, 'Unity/Assets')))
        )
          return false;
        const stat = await lstat(file);
        if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory()))
          throw Error('검사 대상에 링크 또는 특수 파일이 있습니다. ' + path);
        return true;
      },
    });
  }
  await copy(candidate);
  for (const sub of trusted) {
    if ((await inspect(source, sub))?.isDirectory()) await copy(source, sub);
  }
  return '원본 검사 도구와 기존 테스트만 사용합니다. 제출된 테스트 수정은 별도 검토 대상입니다.';
}

function environment(temp: string, source: string, candidate: string) {
  const home = homedir();
  const path = [
    ...(process.env.PATH || process.env.Path || '')
      .split(delimiter)
      .map((d) => d.replace(/^"(.*)"$/, '$1')),
    ...(process.platform === 'win32'
      ? [
          join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd'),
          join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
          join(process.env.LOCALAPPDATA || home, 'Programs', 'Git', 'cmd'),
        ]
      : []),
    ...(!process.versions.electron ? [dirname(process.execPath)] : []),
    join(home, '.dotnet'),
    join(home, '.local/bin'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
    '/usr/bin',
    '/bin',
  ];
  const bins = new Set<string>();
  for (const dir of path) {
    if (!isAbsolute(dir) || !existsSync(dir)) continue;
    if (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(dir)) continue;
    const real = realpathSync(dir);
    if (
      [source, candidate].some((root) => real === root || real.startsWith(root + sep)) ||
      real.includes('node_modules')
    )
      continue;
    bins.add(dir);
  }
  const env: Environment = {
    PATH: [...bins].join(delimiter),
    HOME: temp,
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
    USERPROFILE: temp,
    LANG: 'en_US.UTF-8',
    PYTHONUTF8: '1',
    PYTHONSAFEPATH: '1',
    PYTHONNOUSERSITE: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    DOTNET_CLI_HOME: temp,
    DOTNET_CLI_TELEMETRY_OPTOUT: '1',
    DOTNET_NOLOGO: '1',
    DOTNET_CLI_DO_NOT_USE_MSBUILD_SERVER: '1',
    MSBUILDDISABLENODEREUSE: '1',
    NuGetAudit: 'false',
  };
  if (process.platform === 'win32') {
    env.SystemRoot = process.env.SystemRoot;
    env.NoDefaultCurrentDirectoryInExePath = '1';
    env.APPDATA = env.LOCALAPPDATA = temp;
  }
  if (process.platform === 'darwin')
    env.PLAYWRIGHT_BROWSERS_PATH = join(home, 'Library/Caches/ms-playwright');
  return env;
}

function summary(value: unknown) {
  return stripVTControlCharacters(String(value))
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi,
      '[비공개]',
    )
    .replace(
      /\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]+|Bearer\s+\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/gi,
      '[비공개]',
    )
    .replace(
      /(?:[\w-]*(?:api[_-]?key|password|secret|token)|authorization)["']?\s*[:=]\s*[^\n]+/gi,
      '[비공개]',
    )
    .replaceAll(homedir(), '~')
    .trim()
    .slice(-3000);
}

function stop(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    execFile(
      join(process.env.SystemRoot || 'C:\\Windows', 'System32/taskkill.exe'),
      ['/pid', String(child.pid), '/t', '/f'],
      { windowsHide: true },
      (err) => {
        if (err) child.kill();
      },
    );
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ESRCH') child.kill();
    }
  }
}

// Preserve the venv symlink spelling so Python can discover pyvenv.cfg.
function python(source: string, candidate: string) {
  const config = process.env.AI_STUDIO_PYTHON;
  const managed = join(
    homedir(),
    '.local/share/ai-studio/venv',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python3',
  );
  const path = config || managed;
  if (!config && !existsSync(path)) return;
  if (
    !isAbsolute(path) ||
    !/^python(?:3(?:\.\d+)?)?(?:\.exe)?$/i.test(basename(path)) ||
    !existsSync(path)
  )
    throw Error('AI_STUDIO_PYTHON에 설치된 Python 실행 파일의 절대 경로를 지정하세요.');
  const dir = realpathSync(dirname(path));
  for (const file of [dir, realpathSync(path)]) {
    if ([source, candidate].some((root) => file === root || file.startsWith(root + sep)))
      throw Error('프로젝트 안의 Python은 사용할 수 없습니다.');
  }
  return path;
}

function execute(
  cwd: string,
  env: Environment,
  signal: AbortSignal | undefined,
  command: string,
  args: string[],
  { timeout = 30000, noIndex = false, gameTest = false, source, candidate }: CheckOptions = {},
) {
  signal?.throwIfAborted();
  const executable =
    (command === 'python3' && source && candidate && python(source, candidate)) ||
    env.PATH.split(delimiter)
      .map((d) => join(d, command + (process.platform === 'win32' ? '.exe' : '')))
      .find(existsSync);
  if (gameTest && (process.platform !== 'darwin' || !existsSync('/usr/bin/sandbox-exec')))
    throw Error('이 환경에서 게임 코드 실행을 격리할 수 없습니다. 정적 검사만 수행했습니다.');
  if (!executable) throw Error(command + ' 실행 파일을 찾을 수 없습니다.');
  let program = executable;
  if (gameTest) {
    program = '/usr/bin/sandbox-exec';
    const prefix = dirname(dirname(executable));
    const venv =
      command === 'python3' && existsSync(join(prefix, 'pyvenv.cfg')) && prefix !== homedir()
        ? realpathSync(prefix)
        : env.HOME;
    const profile =
      '(version 1)(allow default)(deny file-write*)(allow file-write* (subpath (param "TEMP")) (literal "/dev/null"))' +
      '(deny file-read-data (require-all (subpath (param "HOME")) (require-not (subpath (param "PYENV"))) (require-not (subpath (param "DOTNET"))) (require-not (subpath (param "BROWSERS"))) (require-not (subpath (param "TEMP")))))' +
      '(deny network-outbound)(allow network-outbound (remote ip "localhost:*") (remote unix-socket))';
    args = [
      '-D',
      'TEMP=' + env.HOME,
      '-D',
      'HOME=' + homedir(),
      '-D',
      'PYENV=' + venv,
      '-D',
      'DOTNET=' + join(homedir(), '.dotnet'),
      '-D',
      'BROWSERS=' + env.PLAYWRIGHT_BROWSERS_PATH,
      '-p',
      profile,
      executable,
      ...args,
    ];
  }
  return new Promise<string>((resolve, reject) => {
    const child = spawn(program, args, {
      cwd,
      env,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let failure: unknown,
      output = '';
    const append = (chunk: string) => {
      output = (output + chunk).slice(-32768);
    };
    child.stdout.setEncoding('utf8').on('data', append);
    child.stderr.setEncoding('utf8').on('data', append);
    function abort() {
      failure = signal?.reason;
      stop(child);
    }
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => {
      failure = Error('검사 제한 시간을 넘겼습니다.');
      stop(child);
    }, timeout);
    child.once('error', () => {
      failure = Error(command + ' 실행에 실패했습니다.');
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (failure) reject(failure);
      else if (code !== 0 && /No module named ['"]playwright['"]/.test(output))
        reject(Error('마케팅 검사를 실행할 Python 환경에 Playwright가 필요합니다.'));
      else if (code === 0 || (noIndex && code === 1 && !output.trim())) resolve(summary(output));
      else reject(Error(summary(output) || command + ' 종료 코드 ' + code));
    });
  });
}

export async function runQuality(
  p: QualityProject,
  candidate: string,
  files: ChangeFile[],
  signal?: AbortSignal,
  onStep?: (check: QualityCheck) => unknown,
): Promise<Quality> {
  const checks: QualityCheck[] = [];
  async function step(name: string, fn: () => Promise<string | void>) {
    signal?.throwIfAborted();
    const start = Date.now();
    let passed = true,
      output;
    try {
      output = await fn();
    } catch (error) {
      passed = false;
      output = error instanceof Error ? error.message : String(error);
    }
    signal?.throwIfAborted();
    const check = {
      name,
      passed,
      output: summary(output || (passed ? '통과' : '실패')),
      durationMs: Date.now() - start,
    };
    checks.push(check);
    await onStep?.(check);
    return passed;
  }
  const result = () => ({ passed: checks.every((c) => c.passed), checks });
  let source = '',
    root = '';
  if (
    !(await step('담당 경계', async () => {
      if (!isAbsolute(candidate)) throw Error('후보 작업공간 절대 경로가 필요합니다.');
      source = await realpath(p.path);
      root = await realpath(candidate);
      if (root === source || root.startsWith(source + sep) || source.startsWith(root + sep))
        throw Error('원본과 분리된 후보 작업공간이 필요합니다.');
      return boundaries(p, root, files);
    }))
  )
    return result();

  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-qa-')));
  try {
    const env = environment(temp, source, root);
    const git = [
      '--literal-pathspecs',
      '--no-optional-locks',
      '-c',
      'core.fsmonitor=false',
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--check',
    ];
    await step('git diff --check', async () => {
      await execute(root, env, signal, 'git', [...git, '--', ...files.map((f) => f.path)]);
      // Also cover untracked additions and any staged changes. A plain empty
      // file avoids platform-specific Git handling of /dev/null and NUL.
      const empty = join(temp, 'empty');
      if (files.some((f) => f.status === 'A')) await writeFile(empty, '', { flag: 'wx' });
      for (const { path, status } of files) {
        if (status === 'D') continue;
        const file = status === 'A' ? empty : join(source, path);
        if (status === 'M' && !(await inspect(source, path))?.isFile())
          throw Error('원본 파일이 없습니다. ' + path);
        await execute(root, env, signal, 'git', [...git, '--no-index', '--', file, path], {
          noIndex: true,
        });
      }
    });
    const scripts = files.filter((f) => f.status !== 'D' && /\.[cm]?js$/i.test(f.path));
    if (scripts.length)
      await step('node --check', async () => {
        for (const { path } of scripts)
          await execute(root, env, signal, 'node', ['--check', '--', path]);
        return scripts.length + '개 JavaScript 파일 구문 확인';
      });
    if (!game(p)) return result();
    if (files.some((f) => within(f.path, 'Unity/Assets')))
      await step('Unity .meta', () => checkMeta(root, files));
    const dotnet = files.some(
      ({ path }) =>
        /^Unity\/Checks\/(?:Combat|Ledger|Journey)\//.test(path) ||
        /^(?:Gameplay\/|Resources\/Ledger\/|Contracts\.cs|Story\/.*\.cs)/.test(
          unityPath(path, p.unityRoot),
        ),
    );
    const work = join(temp, 'project');
    if (!(await step('원본 검사 도구 확인', () => checkTree(source, root, work, dotnet))))
      return result();
    // roles.py has no integration suite. Shared Unity code affects rendering and rules.
    const areas = new Set<string>();
    for (const { path } of files) {
      const owner = gameOwner(path, p.unityRoot);
      if (owner !== 'integration') areas.add(owner);
      else if (within(path, 'Unity')) {
        areas.add('gameplay');
        areas.add('design');
      } else areas.add('all');
    }
    // The original rivals check imports tools.cloud_rivals from a Python subprocess.
    env.PYTHONPATH = work;
    const opts = { timeout: 120000, gameTest: true, source, candidate: root };
    for (const area of areas.has('all') ? ['all'] : areas) {
      await step('python3 -B tools/roles.py check ' + area, () =>
        execute(work, env, signal, 'python3', ['-B', 'tools/roles.py', 'check', area], opts),
      );
    }
    if (dotnet)
      for (const name of suites) {
        const project = 'Unity/Checks/' + name;
        await step('dotnet run --project ' + project, () =>
          execute(
            work,
            env,
            signal,
            'dotnet',
            ['run', '--project', project, '--disable-build-servers'],
            opts,
          ),
        );
      }
    return result();
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
