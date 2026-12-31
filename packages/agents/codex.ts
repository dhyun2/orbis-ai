import type {
  CliLookup,
  LocalCli,
  AgentRequest,
  AgentResult,
  CliStatus,
  StreamOptions,
  CodexEvent,
  AbortStream,
} from './ports.ts';
import { type ChildProcess, type ExecFileException, execFile, spawn } from 'node:child_process';
import { accessSync, constants, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, posix, win32 } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify, stripVTControlCharacters } from 'node:util';

const exec = promisify(execFile);

// Use the user's CLI login, never API keys, provider overrides or the studio server's secrets.
function cliEnv(env: NodeJS.ProcessEnv) {
  const keys = [
    'HOME',
    'USER',
    'LOGNAME',
    'SHELL',
    'LANG',
    'LC_ALL',
    'TMPDIR',
    'CODEX_HOME',
    'XDG_CONFIG_HOME',
    'SystemRoot',
    'ComSpec',
    'WINDIR',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'TEMP',
    'TMP',
    'PATHEXT',
  ];
  return Object.fromEntries(keys.filter((k) => env[k]).map((k) => [k, env[k]]));
}

function installedFile(path: string, executable: boolean) {
  try {
    const file = realpathSync(path);
    if (!statSync(file).isFile()) return;
    accessSync(file, executable ? constants.X_OK : constants.R_OK);
    return file;
  } catch {
    return undefined;
  }
}

function nvmBins(home: string) {
  const root = posix.join(home, '.nvm/versions/node');
  try {
    return readdirSync(root)
      .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((name) => posix.join(root, name, 'bin'));
  } catch {
    return [];
  }
}

// Resolve once before login and reuse that exact command for the run. In particular,
// Windows must never find codex.exe in a selected project or execute a .cmd via cmd.exe.
export const resolveCodex = (options?: CliLookup) => resolveLocalCli('codex', options);

export function resolveLocalCli(
  tool: 'codex' | 'claude',
  {
    workspace,
    platform = process.platform,
    arch = process.arch,
    env = process.env,
    home = homedir(),
    node = process.execPath,
    electron = process.versions.electron,
    lookup = installedFile,
  }: CliLookup = {},
): LocalCli | undefined {
  const codex = tool === 'codex';
  const windows = platform === 'win32';
  const path = windows ? win32 : posix;
  function allowed(file?: string): file is string {
    if (!file || !path.isAbsolute(file) || (windows && !/^[a-z]:[\\/]/i.test(file))) return false;
    if (!workspace) return true;
    const rel = path.relative(workspace, file);
    return path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep);
  }
  function find(file: string, executable = true) {
    if (!allowed(file)) return;
    const target = lookup(file, executable);
    if (allowed(target)) return target;
  }

  const dirs = (env.PATH ?? env.Path ?? '')
    .split(path.delimiter)
    .map((dir) => dir.replace(/^"(.*)"$/, '$1'));
  dirs.push(path.join(home, '.local/bin'));
  const codexHome = env.CODEX_HOME || path.join(home, '.codex');
  if (codex)
    dirs.push(
      path.join(codexHome, 'packages/standalone/current/bin'),
      path.join(codexHome, 'packages/standalone/current'),
    );
  if (windows) {
    if (codex && env.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, 'Programs/OpenAI/Codex/bin'));
    if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'npm'));
    if (env.ProgramFiles) dirs.push(path.join(env.ProgramFiles, 'nodejs'));
  } else {
    dirs.push(
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
      path.join(home, '.npm-global/bin'),
      path.join(home, '.volta/bin'),
      path.join(home, '.cargo/bin'),
      ...nvmBins(home),
    );
  }
  const search = [
    ...new Set(dirs.filter((dir) => allowed(dir) && !/node_modules[\\/]\.bin[\\/]?$/.test(dir))),
  ];
  const childEnv: NodeJS.ProcessEnv = { ...cliEnv(env), PATH: search.join(path.delimiter) };
  if (windows) childEnv.NoDefaultCurrentDirectoryInExePath = '1';
  const native = (file: string): LocalCli => ({ command: file, prefix: [], env: childEnv });
  const names = windows ? [tool + '.exe', tool + '.cmd'] : [tool];
  const override = codex ? env.CODEX_BIN : env.CLAUDE_BIN;
  const candidates = override
    ? [override]
    : search.flatMap((dir) => names.map((name) => path.join(dir, name)));

  for (const file of candidates) {
    const binary = find(file, !/\.(cmd|m?js)$/i.test(file));
    if (!binary) continue;
    let entry = binary;
    if (windows && /\.cmd$/i.test(binary)) {
      entry = path.join(
        path.dirname(binary),
        codex
          ? 'node_modules/@openai/codex/bin/codex.js'
          : 'node_modules/@anthropic-ai/claude-code/cli.js',
      );
    } else if (!/\.m?js$/i.test(binary)) {
      if (!windows || /\.exe$/i.test(binary)) return native(binary);
      continue;
    }

    if (codex && path.basename(entry) === 'codex.js') {
      // npm can hoist the platform package or keep it nested. Older versions
      // used vendor/<target>/codex, newer versions use vendor/<target>/bin.
      const root = path.dirname(path.dirname(entry));
      const pkg = 'codex-' + platform + '-' + arch;
      const cpu = arch === 'arm64' ? 'aarch64' : 'x86_64';
      const target =
        cpu +
        (windows
          ? '-pc-windows-msvc'
          : platform === 'darwin'
            ? '-apple-darwin'
            : '-unknown-linux-musl');
      for (const base of [
        path.join(root, 'node_modules/@openai', pkg),
        path.join(root, '..', pkg),
        root,
      ]) {
        for (const sub of ['bin', 'codex']) {
          const found = find(path.join(base, 'vendor', target, sub, names[0]));
          if (found) return native(found);
        }
      }
    }
    const js = find(entry, false);
    if (js && allowed(node)) {
      if (electron) childEnv.ELECTRON_RUN_AS_NODE = '1';
      return { command: node, prefix: [js], env: childEnv };
    }
  }
}

export async function codexStatus() {
  return checkLogin(resolveCodex());
}

async function checkLogin(cli?: LocalCli): Promise<CliStatus> {
  if (!cli) {
    return {
      connected: false,
      version: '',
      auth: '',
      error: 'Codex CLI를 찾을 수 없습니다. 설치와 PATH 또는 CODEX_BIN 절대 경로를 확인하세요.',
    };
  }
  const opts = { cwd: homedir(), env: cli.env, timeout: 5000, windowsHide: true };
  let version = '';
  try {
    const result = await exec(cli.command, [...cli.prefix, '--version'], opts);
    version = result.stdout.match(/\bcodex(?:-cli)? [\d.]+(?:-[\w.-]+)?/i)?.[0] ?? '';
    const { stdout, stderr } = await exec(cli.command, [...cli.prefix, 'login', 'status'], opts);
    if (/^Logged in using ChatGPT\b/im.test(stripVTControlCharacters(stdout + '\n' + stderr))) {
      return { connected: true, version, auth: 'ChatGPT' };
    }
  } catch (cause) {
    const error = cause as ExecFileException;
    if (error.code === 'ENOENT' || error.killed || !version) {
      return {
        connected: false,
        version,
        auth: '',
        error:
          error.code === 'ENOENT'
            ? 'Codex CLI를 찾을 수 없습니다. 설치와 PATH를 확인하세요.'
            : 'Codex CLI 연결 상태를 확인할 수 없습니다.',
      };
    }
  }
  return {
    connected: false,
    version,
    auth: '',
    error: 'Codex CLI에서 ChatGPT 계정으로 로그인하세요.',
  };
}

export function redact(text: string) {
  return stripVTControlCharacters(text)
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
      '[비공개]',
    )
    .replace(
      /\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/gi,
      '[비공개]',
    )
    .replace(/\bBearer\s+\S+/gi, 'Bearer [비공개]')
    .replace(
      /(?:[\w-]*(?:api[_-]?key|password|secret|token)|authorization)["']?\s*[:=]\s*[^\n]+/gi,
      '[비공개]',
    )
    .trim();
}

function stopTree(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    execFile(
      join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
      ['/pid', String(child.pid), '/T', '/F'],
      { windowsHide: true },
      (error) => {
        if (error) child.kill();
      },
    );
    return;
  }
  // A CLI command may outlive its parent, so target our own detached process group.
  const pid = child.pid;
  const kill = (signal: NodeJS.Signals) => {
    try {
      process.kill(-pid, signal);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ESRCH') child.kill(signal);
    }
  };
  kill('SIGTERM');
  setTimeout(() => kill('SIGKILL'), 1000).unref();
}

export function modelArgs(model: unknown) {
  if (model === '') return [];
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(model)) {
    throw new Error(
      '모델 이름은 영문자 또는 숫자로 시작하고 영문자, 숫자, 점, 밑줄, 하이픈으로 96자까지 입력하세요.',
    );
  }
  return ['--model', model];
}

export async function runCodex({
  cwd,
  prompt,
  imagePaths = [],
  write = false,
  model = '',
  effort = '',
  signal,
  onEvent = () => {},
}: AgentRequest): Promise<AgentResult> {
  if (!isAbsolute(cwd) || typeof prompt !== 'string' || !prompt.trim()) {
    throw new Error('작업 폴더의 절대 경로와 요청을 확인하세요.');
  }
  signal?.throwIfAborted();
  const options = modelArgs(model);
  if (!['', 'low', 'medium', 'high', 'xhigh'].includes(effort)) {
    throw new Error('Codex 추론 강도는 low, medium, high, xhigh 중에서 선택하세요.');
  }
  if (effort) options.push('-c', 'model_reasoning_effort=' + JSON.stringify(effort));
  if (!Array.isArray(imagePaths)) throw new Error('첨부 이미지 경로 목록을 확인하세요.');
  for (const path of imagePaths) {
    if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) {
      throw new Error('첨부 이미지의 절대 경로를 확인하세요.');
    }
    // Keep the variadic image option before --json so it never consumes the stdin marker.
    options.push('--image', path);
  }
  const cli = resolveCodex({ workspace: cwd });
  const status = await checkLogin(cli);
  signal?.throwIfAborted();
  if (!cli || !status.connected) throw new Error(status.error);

  const args = [
    'exec',
    '--cd',
    cwd,
    ...options,
    '--json',
    '--ephemeral',
    '--ignore-user-config',
    '--skip-git-repo-check',
    '--sandbox',
    write === true ? 'workspace-write' : 'read-only',
    '-c',
    'approval_policy="never"',
    '-c',
    'forced_login_method="chatgpt"',
    '-c',
    'model_provider="openai"',
    '-c',
    'agents.enabled=false',
    '-c',
    'web_search="disabled"',
    '-c',
    'sandbox_workspace_write.network_access=false',
    '-c',
    'sandbox_workspace_write.exclude_tmpdir_env_var=true',
    '-c',
    'sandbox_workspace_write.exclude_slash_tmp=true',
    '--disable',
    'apps',
    '--disable',
    'plugins',
    '--disable',
    'computer_use',
    '-',
  ];
  let threadId = '',
    report = '',
    usage = null,
    completed = false;
  await streamCli({ cli, args, prompt, signal, cwd: homedir(), label: 'Codex', handle });
  if (!completed || !report) throw new Error('Codex의 최종 보고서를 받지 못했습니다.');
  return { report, threadId, usage };

  function handle(
    { type, item, thread_id, usage: tokens, message = '' }: CodexEvent,
    stop: AbortStream,
  ) {
    if (type === 'thread.started' && typeof thread_id === 'string') threadId = thread_id;
    if (type === 'turn.started') onEvent({ kind: 'start', text: 'Codex가 작업을 시작했습니다.' });
    if (type === 'error' && /^Reconnecting\b/i.test(message)) {
      onEvent({ kind: 'warning', text: 'Codex가 다시 연결하고 있습니다.' });
    } else if (type === 'turn.failed' || type === 'error') {
      stop(new Error('Codex 작업이 실패했습니다. 연결 상태와 사용 한도를 확인하세요.'));
    }
    if (type === 'turn.completed') {
      completed = true;
      if (tokens && typeof tokens === 'object') {
        usage = Object.fromEntries(
          Object.entries(tokens).filter(([k, v]) => k.endsWith('_tokens') && Number.isFinite(v)),
        );
      }
    }
    // Never forward the raw event, command, its output, tool parameters or reasoning.
    if (type === 'item.started' && item?.type === 'command_execution') {
      onEvent({ kind: 'command', text: '로컬 명령을 실행하고 있습니다.' });
    }
    if (type !== 'item.completed') return;
    if (item?.type === 'file_change' && item.status === 'completed') {
      onEvent({ kind: 'file', text: '파일 변경을 적용했습니다.' });
    }
    if (item?.type === 'agent_message' && typeof item.text === 'string') {
      const text = redact(item.text);
      if (item.phase !== 'commentary') report = text;
      if (text && item.phase !== 'final_answer') {
        const summary = text.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60]*\x60/g, '').trim();
        if (summary) onEvent({ kind: 'message', text: summary.slice(0, 320) });
      }
    }
  }
}

export function streamCli<Event>({
  cli,
  args,
  cwd,
  prompt,
  signal,
  label,
  handle,
}: StreamOptions<Event>) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(cli.command, [...cli.prefix, ...args], {
      cwd,
      env: cli.env,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    let failure: Error | null = null;
    const stop = (error: Error) => {
      if (failure) return;
      failure = error;
      stopTree(child);
    };
    const abort = () => stop(new DOMException('작업이 취소되었습니다.', 'AbortError'));
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', () => stop(new Error(label + ' 실행 파일과 작업 폴더를 확인하세요.')));
    child.stdin.on('error', () => stop(new Error(label + '에 요청을 전달하지 못했습니다.')));
    child.once('close', (code) => {
      signal?.removeEventListener('abort', abort);
      if (failure) return reject(failure);
      if (code !== 0)
        return reject(new Error(label + ' 실행이 중단되었습니다. 로그인과 실행 환경을 확인하세요.'));
      resolve();
    });

    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('error', () => stop(new Error(label + ' 출력을 읽지 못했습니다.')));
    lines.on('line', (line) => {
      if (failure || !line.trim()) return;
      try {
        handle(JSON.parse(line), stop);
      } catch {
        stop(new Error(label + ' 작업 기록 처리에 실패했습니다.'));
      }
    });
    child.stdin.end(prompt);
  });
}
