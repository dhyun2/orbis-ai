import type {
  LocalCli,
  AgentRequest,
  AgentResult,
  CliStatus,
  ClaudeEvent,
  AbortStream,
} from './ports.ts';
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { modelArgs, redact, resolveLocalCli, streamCli } from './codex.ts';

const exec = promisify(execFile);
const restrictions = ['--restricted', '--safe-mode', '--strict-mcp-config', '--setting-sources', ''];
const tools = new Map([
  ['Read', '파일을 읽고 있습니다.'],
  ['Glob', '프로젝트 파일을 찾고 있습니다.'],
  ['Grep', '파일 내용을 검색하고 있습니다.'],
]);

function resolveClaude(workspace?: string) {
  const cli = resolveLocalCli('claude', { workspace });
  if (!cli) return;
  delete cli.env.CODEX_HOME;
  Object.assign(cli.env, {
    CLAUDE_CODE_DISABLE_ARTIFACT: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
  });
  return cli;
}

export async function claudeStatus() {
  return checkLogin(resolveClaude());
}

// The installed Claude Code CLI handles its own sign-in. Never read credentials,
// return the raw auth payload or use API keys if the user's subscription is absent.
async function checkLogin(cli?: LocalCli): Promise<CliStatus> {
  let version = '';
  const disconnected = (error: string) => ({ connected: false, version, auth: '', error });
  if (!cli)
    return disconnected(
      'Claude Code를 찾을 수 없습니다. 설치와 PATH 또는 CLAUDE_BIN 절대 경로를 확인하세요.',
    );
  const opts = { cwd: homedir(), env: cli.env, timeout: 5000, windowsHide: true };
  try {
    const result = await exec(cli.command, [...cli.prefix, '--version'], opts);
    version = result.stdout.match(/\b\d+\.\d+\.\d+ \(Claude Code\)/)?.[0] ?? '';
    const args = [...cli.prefix, ...restrictions, 'auth', 'status', '--json'];
    const { stdout } = await exec(cli.command, args, opts).catch((error) => {
      // Auth status exits 1 when not signed in. Only accept that response as offline.
      if (error.code === 1 && JSON.parse(error.stdout).loggedIn === false) return error;
      throw error;
    });
    const status = JSON.parse(stdout);
    if (
      status.loggedIn === true &&
      status.authMethod === 'claude.ai' &&
      status.apiProvider === 'firstParty'
    ) {
      return { connected: true, version, auth: 'Claude.ai' };
    }
    return disconnected('Claude Code에서 본인의 Claude.ai 구독 계정으로 로그인하세요.');
  } catch {
    return disconnected('Claude Code의 로그인 상태를 확인할 수 없습니다. 최신 버전인지 확인하세요.');
  }
}

export async function runClaude({
  cwd,
  prompt,
  write = false,
  model = '',
  effort = '',
  signal,
  onEvent = () => {},
}: AgentRequest): Promise<AgentResult> {
  if (write !== false) throw new Error('Claude Code는 읽기 전용 검토만 지원합니다.');
  if (!isAbsolute(cwd) || typeof prompt !== 'string' || !prompt.trim()) {
    throw new Error('작업 폴더의 절대 경로와 요청을 확인하세요.');
  }
  signal?.throwIfAborted();
  const options = modelArgs(model);
  if (effort !== '') throw new Error('추론 강도는 Codex 직원에게만 설정할 수 있습니다.');
  const cli = resolveClaude(cwd);
  const status = await checkLogin(cli);
  signal?.throwIfAborted();
  if (!cli || !status.connected) throw new Error(status.error);
  const args = [
    ...restrictions,
    ...options,
    '--print',
    '--verbose',
    '--output-format',
    'stream-json',
    '--no-session-persistence',
    '--disable-slash-commands',
    '--no-chrome',
    '--permission-mode',
    'dontAsk',
    '--permission-prompts',
    'none',
    '--tools',
    [...tools.keys()].join(','),
  ];
  let threadId = '',
    report = '',
    usage = null;
  await streamCli({ cli, args, cwd, prompt, signal, label: 'Claude Code', handle });
  if (!report) throw new Error('Claude Code의 최종 보고서를 받지 못했습니다.');
  return { report, threadId, usage };

  function handle(event: ClaudeEvent, stop: AbortStream) {
    const invalidTool = () =>
      stop(new Error('Claude Code에서 허용 범위 밖의 도구가 감지되어 검토를 중지했습니다.'));
    if (event.type === 'system' && event.subtype === 'init') {
      if (event.mcp_servers?.length || event.tools?.some((name) => !tools.has(name)))
        return invalidTool();
      onEvent({ kind: 'start', text: 'Claude Code가 검토를 시작했습니다.' });
    }
    // Allow only fixed activity labels. Assistant content may contain thinking or tool input.
    if (event.type === 'assistant') {
      for (const part of event.message?.content || []) {
        if (part.type !== 'tool_use') continue;
        const text = tools.get(part.name);
        if (!text) return invalidTool();
        onEvent({ kind: 'command', text });
      }
    }
    if (
      event.type === 'error' ||
      (event.type === 'result' && (event.is_error || event.subtype !== 'success'))
    ) {
      return stop(new Error('Claude Code 검토가 실패했습니다. 로그인과 사용 한도를 확인하세요.'));
    }
    if (event.type !== 'result') return;
    if (typeof event.session_id === 'string') threadId = event.session_id;
    if (typeof event.result === 'string') report = redact(event.result);
    if (event.usage && typeof event.usage === 'object') {
      usage = Object.fromEntries(
        Object.entries(event.usage).filter(([k, v]) => k.endsWith('_tokens') && Number.isFinite(v)),
      );
    }
  }
}
