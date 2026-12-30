import type { AgentEvent, AgentRequest } from '@studio/agents';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { claudeStatus, runClaude } from '../packages/agents/claude.ts';

function fixture(login: { loggedIn: boolean }) {
  const fs: typeof import('node:fs') = require('node:fs');
  const assert: typeof import('node:assert/strict') = require('node:assert/strict');
  const args = process.argv.slice(2);
  const send = (value: unknown) => console.log(JSON.stringify(value));
  for (const key of [
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'CLAUDE_CODE_OAUTH_TOKEN',
    'ANTHROPIC_BASE_URL',
    'CLAUDE_CODE_USE_BEDROCK',
    'CLAUDE_CODE_USE_VERTEX',
    'OPENAI_API_KEY',
  ]) {
    assert.equal(process.env[key], undefined);
  }
  assert.equal(process.env.CLAUDE_CODE_DISABLE_ARTIFACT, '1');
  if (args[0] === '--version') return console.log('2.1.332 (Claude Code)');
  for (const flag of ['--safe-mode', '--restricted', '--strict-mcp-config'])
    assert(args.includes(flag));
  assert.equal(args[args.indexOf('--setting-sources') + 1], '');
  if (args.slice(-3).join(' ') === 'auth status --json') {
    process.exitCode = login.loggedIn ? 0 : 1;
    return send({ ...login, email: 'private@example.org' });
  }
  assert.equal(require('node:path').basename(process.cwd()), '프로젝트 폴더');
  const prompt = fs.readFileSync(0, 'utf8');
  assert(!args.includes(prompt));
  const model = prompt === '모델 지정';
  assert.equal(args.filter((arg) => arg === '--model').length, model ? 1 : 0);
  if (model) assert.equal(args[args.indexOf('--model') + 1], 'Studio_2.0-test');
  assert(
    !args.some(
      (arg) => arg === '--effort' || arg === '-c' || arg.startsWith('model_reasoning_effort='),
    ),
  );
  for (const flag of ['--print', '--verbose', '--no-session-persistence', '--disable-slash-commands']) {
    assert(args.includes(flag));
  }
  for (const [key, value] of [
    ['--output-format', 'stream-json'],
    ['--tools', 'Read,Glob,Grep'],
    ['--permission-mode', 'dontAsk'],
    ['--permission-prompts', 'none'],
  ]) {
    assert.equal(args[args.indexOf(key) + 1], value);
  }
  send({
    type: 'system',
    subtype: 'init',
    tools: ['Read', 'Glob', 'Grep'],
    mcp_servers: prompt === '외부 연결' ? [{ name: 'private' }] : [],
  });
  if (prompt === '취소') return setTimeout(() => {}, 12000);
  send({
    type: 'assistant',
    message: {
      content: [
        { type: 'thinking', thinking: 'private' },
        { type: 'text', text: 'private' },
        {
          type: 'tool_use',
          name: prompt === '편집 도구' ? 'Edit' : 'Read',
          input: { file_path: 'private' },
        },
      ],
    },
  });
  send({ type: 'user', message: { content: [{ type: 'tool_result', content: 'private' }] } });
  if (prompt === '오류')
    return send({
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      result: 'private',
    });
  send({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: prompt === '보고서 없음' ? '  ' : prompt + '\nsk-ant-private',
    session_id: 'test-session',
    usage: { input_tokens: 7, output_tokens: 12, other: 'private' },
  });
}

test('Claude Code 읽기 전용 CLI', { timeout: 30000 }, async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'ai-studio-claude-'));
  const cwd = join(base, '프로젝트 폴더');
  const file = join(base, 'claude.js');
  await mkdir(cwd);
  const env = {
    CLAUDE_BIN: file,
    ANTHROPIC_API_KEY: 'private',
    ANTHROPIC_AUTH_TOKEN: 'private',
    CLAUDE_CODE_OAUTH_TOKEN: 'private',
    ANTHROPIC_BASE_URL: 'private',
    CLAUDE_CODE_USE_BEDROCK: '1',
    CLAUDE_CODE_USE_VERTEX: '1',
    OPENAI_API_KEY: 'private',
  };
  const original = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  t.after(async () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(base, { recursive: true, force: true });
  });
  Object.assign(process.env, env);
  const account = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty' };
  const install = (status: { loggedIn: boolean; authMethod?: string; apiProvider?: string }) =>
    writeFile(file, '(' + fixture.toString() + ')(' + JSON.stringify(status) + ');');
  await t.test(
    '미로그인·API 키·다른 공급자·잘못된 실행 경로를 거절하고 계정 정보를 숨깁니다',
    async () => {
      assert.equal((await claudeStatus()).connected, false);
      for (const login of [
        { loggedIn: false },
        { ...account, authMethod: 'api_key' },
        { ...account, apiProvider: 'bedrock' },
      ]) {
        await install(login);
        const status = await claudeStatus();
        assert.equal(status.connected, false);
        assert.doesNotMatch(JSON.stringify(status), /private/);
        await assert.rejects(runClaude({ cwd, prompt: '실행 금지' }), /로그인/);
      }
    },
  );
  await install(account);
  await t.test('인증된 CLI의 상태, 읽기 전용 도구 사용과 최종 결과만 전달합니다', async () => {
    assert.deepEqual(await claudeStatus(), {
      connected: true,
      version: '2.1.332 (Claude Code)',
      auth: 'Claude.ai',
    });
    const events: AgentEvent[] = [];
    const prompt = '한글과 공백\n두 번째 줄';
    const result = await runClaude({ cwd, prompt, onEvent: (event) => events.push(event) });
    assert.deepEqual(result, {
      report: prompt + '\n[비공개]',
      threadId: 'test-session',
      usage: { input_tokens: 7, output_tokens: 12 },
    });
    assert.deepEqual(
      events.map((e) => e.kind),
      ['start', 'command'],
    );
    assert.doesNotMatch(JSON.stringify(events), /private/);
  });
  await t.test('모델만 별도 인자로 전달하고 기본 설정이면 옵션을 생략합니다', async () => {
    await runClaude({ cwd, prompt: '모델 지정', model: 'Studio_2.0-test' });
    await runClaude({ cwd, prompt: '기본 설정', model: '', effort: '' });
  });
  await t.test('잘못된 모델명과 Codex 전용 추론 강도를 거부합니다', async () => {
    const prompt = '설정 검증';
    for (const model of ['--tools', '.bad', 'name one', 'model;cmd', 'a'.repeat(97), null, ['name']]) {
      await assert.rejects(runClaude({ cwd, prompt, model } as AgentRequest), /모델 이름/);
    }
    for (const effort of ['high', '--help', null]) {
      await assert.rejects(runClaude({ cwd, prompt, effort } as AgentRequest), /추론 강도/);
    }
  });
  await t.test('쓰기 요청·예상 밖 도구·외부 MCP·빈 결과·실패를 차단합니다', async () => {
    await assert.rejects(runClaude({ cwd, prompt: '변경', write: true }), /읽기 전용/);
    for (const prompt of ['외부 연결', '편집 도구', '보고서 없음', '오류']) {
      await assert.rejects(
        runClaude({ cwd, prompt }),
        (error) => error instanceof Error && !error.message.includes('private'),
      );
    }
  });
  await t.test('진행 중 작업을 취소합니다', { timeout: 4000 }, async () => {
    const controller = new AbortController();
    await assert.rejects(
      runClaude({
        cwd,
        prompt: '취소',
        signal: controller.signal,
        onEvent: () => controller.abort(),
      }),
      { name: 'AbortError' },
    );
  });
});
