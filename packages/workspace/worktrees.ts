import type { WorktreePlan, Changes } from './types.ts';
interface GitOptions {
  signal?: AbortSignal;
  input?: Buffer | string;
  index?: string;
}
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join } from 'node:path';
import { check, InputError } from '@studio/contracts';

const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const digest = (value: unknown) => hash(JSON.stringify(value));
const zero = (data: Buffer) => data.toString('utf8').split('\0').slice(0, -1);
const prefix = 'ai-studio-trees-';
const manifest = 'mission.json';
const diffFlags = ['--no-renames', '--no-ext-diff', '--no-textconv', '--no-color'];
const gitOptions = [
  '--literal-pathspecs',
  '--no-optional-locks',
  ...[
    'core.hooksPath=/dev/null',
    'core.fsmonitor=false',
    'core.untrackedCache=false',
    'core.splitIndex=false',
    'core.autocrlf=false',
    'core.safecrlf=false',
    'core.quotePath=false',
    'core.attributesFile=/dev/null',
    'core.excludesFile=/dev/null',
    'gc.auto=0',
    'maintenance.auto=false',
    'submodule.recurse=false',
    'commit.gpgsign=false',
    'protocol.allow=never',
    'user.name=AI Studio',
    'user.email=ai-studio@localhost',
  ].flatMap((value) => ['-c', value]),
];

function executable() {
  const windows = process.platform === 'win32';
  const paths = [
    ...(process.env.PATH || '').split(delimiter),
    ...(windows
      ? ['C:\\Program Files\\Git\\cmd']
      : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']),
  ];
  const bin = paths
    .filter(isAbsolute)
    .map((dir) => join(dir, windows ? 'git.exe' : 'git'))
    .find(existsSync);
  check(bin, 'Git을 설치한 뒤 다시 시도하세요.');
  return bin;
}

// No shell, inherited Git overrides, user hooks, pagers or network fetches.
function git(cwd: string, args: string[], { signal, input, index }: GitOptions = {}) {
  signal?.throwIfAborted();
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_ATTR_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: '',
    LC_ALL: 'C',
  });
  if (index) env.GIT_INDEX_FILE = index;
  return new Promise<Buffer>((resolve, reject) => {
    const child = execFile(
      executable(),
      [...gitOptions, ...args],
      { cwd, env, windowsHide: true, signal, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => {
        if (error)
          reject(
            signal?.reason ??
              new InputError(
                'Git ' + args[0] + ' 작업에 실패했습니다. 저장소와 충돌 상태를 확인하세요.',
              ),
          );
        else resolve(stdout);
      },
    );
    child.stdin?.on('error', () => {}); // Process failure is reported above, including an early exit.
    child.stdin?.end(input);
  });
}
async function text(cwd: string, args: string[], options?: GitOptions) {
  return (await git(cwd, args, options)).toString().trimEnd();
}

async function preflight(root: string, signal?: AbortSignal) {
  check(
    realpathSync(root) === root && existsSync(join(root, '.git')),
    'Git 저장소 최상위 폴더를 선택하세요.',
  );
  const config = zero(await git(root, ['config', '--list', '--name-only', '-z'], { signal }));
  check(
    !config.some((k) =>
      /^filter\..+\.(clean|smudge|process)$|^core\.worktree$|^extensions\.partialclone$/i.test(k),
    ),
    '외부 Git 필터 또는 별도 작업 폴더를 사용하는 저장소는 자동 통합할 수 없습니다.',
  );
  const dir = await text(root, ['rev-parse', '--absolute-git-dir'], { signal });
  check(
    ![
      'MERGE_HEAD',
      'CHERRY_PICK_HEAD',
      'REVERT_HEAD',
      'rebase-merge',
      'rebase-apply',
      'index.lock',
    ].some((file) => existsSync(join(dir, file))),
    '진행 중인 Git 작업을 먼저 마무리하세요.',
  );
  return dir;
}
const hidden = (name: string) =>
  name.startsWith('.') && !['.gitignore', '.gitattributes'].includes(name);
const privateName = (name: string) =>
  hidden(name) ||
  /^(?:credentials?|secrets?|tokens?|auth|private|id_[a-z0-9_-]+|service[-_]?account.*|google-services|GoogleService-Info|(?:moon|rift)endpoint)(?:\.|$)|\.(?:pem|p12|pfx|key|keystore|jks|sqlite3?|db|cer|crt|der|p8|kdbx|mobileprovision|env)$/i.test(
    name,
  );
function validatePath(path: string) {
  const parts = path.split('/');
  check(
    path.length < 2048 &&
      !path.includes('\ufffd') &&
      parts.every(
        (name) =>
          name &&
          name !== '.' &&
          name !== '..' &&
          !/[\\/:*?"<>|]|[ .]$/.test(name) &&
          ![...name].some((c) => c.charCodeAt(0) < 32) &&
          !/^(?:\.git|con|nul|aux|prn|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name),
      ),
    '위험하거나 지원하지 않는 Git 경로입니다.',
  );
  return parts;
}
function regular(root: string, parts: string[], seen: Set<string>) {
  let file = root;
  for (const part of parts) {
    file = join(file, part);
    if (seen.has(file)) continue;
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return false;
    check(!stat.isSymbolicLink(), '심볼릭 링크는 자동 통합할 수 없습니다.');
    if (stat.isDirectory()) {
      seen.add(file);
      continue;
    }
    check(stat.isFile() && stat.nlink === 1, '일반 파일과 폴더만 통합할 수 있습니다.');
    return true;
  }
  return false;
}
async function indexTree(root: string, base: string | null, input: string, signal?: AbortSignal) {
  const folder = await mkdtemp(join(tmpdir(), 'ai-studio-index-'));
  const options = { signal, index: join(folder, 'index') };
  try {
    await git(root, ['read-tree', base || '--empty'], options);
    if (input)
      await git(root, ['update-index', '-z', ...(base ? ['--index-info'] : ['--add', '--stdin'])], {
        ...options,
        input,
      });
    return await text(root, ['write-tree'], options);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const staged = (root: string, signal?: AbortSignal) =>
  git(root, ['ls-files', '--stage', '-v', '-z'], { signal });

// Enumerate instead of "git add -A" so credentials are never added to the
// object database. The real index stays untouched, including partially staged files.
async function snapshot(root: string, original: boolean, signal?: AbortSignal) {
  const index = await staged(root, signal);
  const paths = new Set<string>();
  for (const row of zero(index)) {
    check(
      /^H 100(?:644|755) [0-9a-f]+ 0\t/.test(row),
      '충돌, 링크, 서브모듈 또는 숨겨진 인덱스 항목을 확인하세요.',
    );
    paths.add(row.slice(row.indexOf('\t') + 1));
  }
  for (const path of zero(
    await git(root, ['ls-files', '--others', '--exclude-standard', '-z'], { signal }),
  ))
    paths.add(path);
  const seen = new Set<string>(),
    names = [],
    privateFiles = [];
  for (const path of paths) {
    const parts = validatePath(path);
    if (parts.some(privateName)) {
      check(original, '보호 파일은 작업공간에 추가할 수 없습니다.');
      const st = lstatSync(join(root, path), { throwIfNoEntry: false });
      privateFiles.push([path, st?.mtimeMs, st?.size]);
      continue;
    }
    if (regular(root, parts, seen)) names.push(path + '\0');
  }
  const tree = await indexTree(root, null, names.join(''), signal);
  return { tree, index: hash(index), privateFiles: digest(privateFiles) };
}
async function originalState(root: string, signal?: AbortSignal) {
  const dir = await preflight(root, signal);
  const [base, branch] = (
    await text(root, ['rev-parse', 'HEAD', '--abbrev-ref', 'HEAD'], { signal })
  ).split('\n');
  check(branch && branch !== 'HEAD', '커밋이 있는 브랜치에서 시작하세요.');
  const status = await git(
    root,
    [
      'status',
      '--porcelain=v1',
      '--no-renames',
      '-z',
      '--untracked-files=all',
      '--ignore-submodules=all',
    ],
    { signal },
  );
  return {
    dir,
    base,
    branch,
    dirty: status.length !== 0,
    status: hash(status),
    ...(await snapshot(root, true, signal)),
  };
}
function locations(plan: WorktreePlan) {
  return [...plan.workers.map((w) => w.path), plan.candidate];
}
async function validate(plan: WorktreePlan) {
  check(
    dirname(plan.folder) === realpathSync(tmpdir()) &&
      /^ai-studio-trees-[a-zA-Z0-9]{6}$/.test(basename(plan.folder)) &&
      realpathSync(plan.folder) === plan.folder &&
      plan.candidate === join(plan.folder, 'candidate') &&
      plan.workers.every((w, i) => w.path === join(plan.folder, 'worker-' + i)) &&
      (await readFile(join(plan.folder, manifest), 'utf8')) === digest(plan),
    '워크트리 등록 정보가 변경됐습니다.',
  );
}
async function detached(plan: WorktreePlan, path: string, signal?: AbortSignal) {
  const gitFile = join(path, '.git');
  check(
    realpathSync(path) === path &&
      lstatSync(gitFile).isFile() &&
      hash(await readFile(gitFile)) === plan.links[basename(path)],
    '워크트리 경로가 변경됐습니다.',
  );
  await preflight(path, signal);
  const head = await text(path, ['rev-parse', 'HEAD', '--abbrev-ref', 'HEAD'], { signal });
  check(head === plan.base + '\nHEAD', '직원 또는 통합 워크트리 HEAD가 변경됐습니다.');
}
export async function prepareTrees(
  root: string,
  missionId: string,
  roleIds: string[],
  signal?: AbortSignal,
) {
  check(
    Array.isArray(roleIds) &&
      roleIds.length > 0 &&
      new Set(roleIds).size === roleIds.length &&
      roleIds.every((id) => typeof id === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,95}$/u.test(id)),
    '워크트리를 사용할 직원을 확인하세요.',
  );
  root = realpathSync(root);
  const state = await originalState(root, signal);
  const folder = realpathSync(await mkdtemp(join(tmpdir(), prefix)));
  const plan: WorktreePlan = {
    root,
    missionId,
    folder,
    base: state.base,
    branch: state.branch,
    dirty: state.dirty,
    snapshot: state.tree,
    original: digest(state),
    nonce: randomUUID(),
    links: {},
    workers: roleIds.map((roleId, i) => ({ roleId, path: join(folder, 'worker-' + i) })),
    candidate: join(folder, 'candidate'),
  };
  try {
    for (const path of locations(plan)) {
      // Do not interrupt Git while it is registering a worktree. The next
      // cancellation checkpoint can remove it through the normal Git API.
      signal?.throwIfAborted();
      await git(root, ['worktree', 'add', '--detach', '--no-checkout', path, plan.base]);
      check(realpathSync(path) === path, '워크트리 경로가 변경됐습니다.');
      plan.links[basename(path)] = hash(await readFile(join(path, '.git')));
      signal?.throwIfAborted();
      await git(path, ['read-tree', '--reset', '-u', plan.snapshot]);
      signal?.throwIfAborted();
    }
    plan.baselineIndex = hash(await staged(plan.candidate, signal));
    await writeFile(join(folder, manifest), digest(plan), { flag: 'wx' });
    signal?.throwIfAborted();
    return plan;
  } catch (error) {
    await remove(plan).catch(() => {});
    throw error;
  }
}

async function changes(plan: WorktreePlan, tree: string, signal?: AbortSignal) {
  const rows = zero(
    await git(
      plan.root,
      [
        'diff-tree',
        '-r',
        '-z',
        '--raw',
        '--no-abbrev',
        '--no-commit-id',
        ...diffFlags,
        plan.snapshot,
        tree,
        '--',
      ],
      { signal },
    ),
  );
  const changes: Array<{ path: string; status: 'A' | 'M' | 'D'; line: string }> = [];
  for (let i = 0; i < rows.length; i += 2) {
    const path = rows[i + 1],
      [, mode, , oid, status] = rows[i].split(' ');
    const parts = validatePath(path);
    check(
      !parts.some((n) => privateName(n) || n.startsWith('.')) &&
        (status === 'A' || status === 'M' || status === 'D') &&
        ['100644', '100755', '000000'].includes(mode),
      '보호 파일이나 링크 변경은 통합할 수 없습니다.',
    );
    changes.push({
      path,
      status,
      line: (status === 'D' ? '0' : mode) + ' ' + oid + '\t' + path + '\0',
    });
  }
  return changes;
}
async function patch(plan: WorktreePlan, tree: string, signal?: AbortSignal, binary = false) {
  return git(
    plan.root,
    [
      'diff',
      ...diffFlags,
      '--src-prefix=a/',
      '--dst-prefix=b/',
      ...(binary ? ['--binary', '--full-index'] : []),
      plan.snapshot,
      tree,
      '--',
    ],
    { signal },
  );
}
const seal = (plan: WorktreePlan, { tree, index, files, diff, truncated }: Omit<Changes, 'token'>) =>
  digest([plan.nonce, tree, index, files, diff, truncated]);

export async function combineTrees(
  plan: WorktreePlan,
  authorize: (roleId: string, path: string) => boolean,
  signal?: AbortSignal,
): Promise<Changes> {
  await validate(plan);
  await preflight(plan.root, signal);
  const all = [],
    occupied = new Set<string>();
  for (const { roleId, path } of plan.workers) {
    await detached(plan, path, signal);
    const worker = await snapshot(path, false, signal);
    check(worker.index === plan.baselineIndex, '직원 워크트리의 인덱스가 변경됐습니다.');
    for (const item of await changes(plan, worker.tree, signal)) {
      check(authorize(roleId, item.path) === true, '담당 경계 밖의 변경입니다. ' + item.path);
      const key = item.path.normalize('NFC').toLowerCase();
      check(!occupied.has(key), '같은 파일을 여러 직원이 수정했습니다. ' + item.path);
      occupied.add(key);
      all.push({ ...item, roleId });
    }
  }
  check(all.length, '통합할 직원 변경이 없습니다.');
  for (const key of occupied) {
    const parts = key.split('/');
    while (parts.length > 1) {
      parts.pop();
      check(!occupied.has(parts.join('/')), '파일과 하위 경로가 충돌합니다.');
    }
  }
  await detached(plan, plan.candidate, signal);
  const before = await snapshot(plan.candidate, false, signal);
  check(
    before.tree === plan.snapshot && before.index === plan.baselineIndex,
    '통합 워크트리가 먼저 변경됐습니다.',
  );
  const tree = await indexTree(plan.root, plan.snapshot, all.map((x) => x.line).join(''), signal);
  await git(plan.candidate, ['read-tree', '-m', '-u', plan.snapshot, tree], { signal });
  // Leave the baseline in the candidate index. QA's git diff --check now
  // sees changes to dirty originals and new files, without including prior work.
  await git(plan.candidate, ['read-tree', '--reset', plan.snapshot], { signal });
  const added = all
    .filter((x) => x.status === 'A')
    .map((x) => x.path + '\0')
    .join('');
  if (added)
    await git(
      plan.candidate,
      ['add', '--intent-to-add', '--pathspec-from-file=-', '--pathspec-file-nul'],
      { signal, input: added },
    );
  const after = await snapshot(plan.candidate, false, signal);
  check(after.tree === tree, '통합 후보의 파일을 확인할 수 없습니다.');
  const files = all.map(({ path, roleId, status }) => ({ path, roleId, status }));
  const full = (await patch(plan, tree, signal)).toString('utf8');
  const result = {
    tree,
    files,
    diff: full.slice(0, 120000),
    truncated: full.length > 120000,
    index: after.index,
  };
  return { ...result, token: seal(plan, result) };
}

export async function verifyTrees(plan: WorktreePlan, result: Changes, signal?: AbortSignal) {
  await validate(plan);
  check(result.token === seal(plan, result), '승인할 변경 정보가 달라졌습니다.');
  await detached(plan, plan.candidate, signal);
  const actual = await snapshot(plan.candidate, false, signal);
  check(
    actual.tree === result.tree && actual.index === result.index,
    'QA 통합 후보 또는 인덱스가 변경됐습니다.',
  );
}

export async function mergeTrees(plan: WorktreePlan, result: Changes, signal?: AbortSignal) {
  await verifyTrees(plan, result, signal);
  const state = await originalState(plan.root, signal);
  check(
    digest(state) === plan.original,
    '작업 후 원본 HEAD, 인덱스 또는 파일이 바뀌어 통합을 멈췄습니다.',
  );
  const updates = await changes(plan, result.tree, signal);
  const approved = new Map(result.files.map((f) => [f.path, f.status]));
  check(
    updates.length === result.files.length && updates.every((u) => approved.get(u.path) === u.status),
    '승인 파일 목록이 일치하지 않습니다.',
  );
  if (plan.dirty) {
    const input = await patch(plan, result.tree, signal, true);
    const args = ['apply', '--binary', '--whitespace=nowarn'];
    await git(plan.root, [...args, '--check', '-'], { signal, input });
    signal?.throwIfAborted();
    await git(plan.root, [...args, '-'], { input });
    return { kind: 'patch' } as const;
  }
  // Rebuild on HEAD so excluded files are carried forward without ever being checked out.
  const tree = await indexTree(plan.root, plan.base, updates.map((x) => x.line).join(''), signal);
  const commit = await text(
    plan.root,
    ['commit-tree', tree, '-p', plan.base, '-m', 'AI Studio 승인 통합'],
    { signal },
  );
  signal?.throwIfAborted();
  await git(plan.root, [
    'merge',
    '--ff-only',
    '--no-overwrite-ignore',
    '--no-autostash',
    '--no-edit',
    '--no-stat',
    commit,
  ]);
  return { kind: 'fast-forward', commit } as const;
}
async function remove(plan: WorktreePlan) {
  for (const path of locations(plan)) {
    if (!existsSync(path)) continue;
    const link = plan.links[basename(path)];
    check(
      realpathSync(path) === path && (!link || hash(await readFile(join(path, '.git'))) === link),
      '워크트리 경로가 변경됐습니다.',
    );
    await git(plan.root, ['worktree', 'remove', '--force', path]);
  }
  await rm(join(plan.folder, manifest), { force: true });
  await rmdir(plan.folder);
}
export async function cleanTrees(plan: WorktreePlan) {
  if (!existsSync(plan.folder)) return;
  await validate(plan);
  await preflight(plan.root);
  await remove(plan);
}
