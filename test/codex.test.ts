import type { AgentEvent, AgentRequest } from '@studio/agents';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, win32 } from 'node:path';
import test from 'node:test';
import { codexStatus, resolveCodex, runCodex } from '../packages/agents/codex.ts';

// Only this executable is reachable as "codex" in these tests. No login or network required.
function fixture() {
  const fs: typeof import('node:fs') = require('node:fs');
  const assert: typeof import('node:assert/strict') = require('node:assert/strict');
  const args = process.argv.slice(2);
  for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_BASE_URL']) {
    assert.equal(process.env[key], undefined);
  }
  if (args[0] === '--version') return console.log('codex-cli 0.169.0');
  if (args.join(' ') === 'login status') return console.error('Logged in using ChatGPT');
  const prompt = fs.readFileSync(0, 'utf8');
  assert.equal(args[0], 'exec');
  assert.equal(args[1], '--cd');
  assert.equal(require('node:path').basename(args[2]), '프로젝트 폴더');
  assert.notEqual(process.cwd(), args[2]);
  assert.equal(args.at(-1), '-');
  const model = prompt.startsWith('모델 지정');
  const effort = prompt.match(/강도 (\w+)$/)?.[1];
  assert.equal(args.filter((arg) => arg === '--model').length, model ? 1 : 0);
  if (model) assert.equal(args[args.indexOf('--model') + 1], 'Studio_2.0-test');
  const configs = args.filter((arg) => arg.startsWith('model_reasoning_effort='));
  assert.deepEqual(configs, effort ? ['model_reasoning_effort="' + effort + '"'] : []);
  if (effort) assert.equal(args[args.indexOf(configs[0]) - 1], '-c');
  const imageArgs = args.flatMap((arg, i) => (arg === '--image' ? [arg, args[i + 1]] : []));
  const images = prompt.includes('첨부 두 장')
    ? ['첫 시안.png', '--sandbox 설정.webp'].map((name) => require('node:path').join(args[2], name))
    : [];
  assert.deepEqual(
    imageArgs,
    images.flatMap((path) => ['--image', path]),
  );
  if (images.length) assert(args.lastIndexOf('--image') < args.indexOf('--json'));
  assert(!args.some((arg) => arg.includes(prompt) || /bypass|--trust/.test(arg)));
  assert.equal(
    args[args.indexOf('--sandbox') + 1],
    prompt === '수정 요청' ? 'workspace-write' : 'read-only',
  );
  for (const flag of [
    '--json',
    '--ignore-user-config',
    '--skip-git-repo-check',
    '--ephemeral',
    'approval_policy="never"',
    'agents.enabled=false',
    'forced_login_method="chatgpt"',
  ]) {
    assert(args.includes(flag));
  }
  const send = (value: unknown) => console.log(JSON.stringify(value));
  send({ type: 'thread.started', thread_id: 'example-thread' });
  send({ type: 'turn.started' });
  if (prompt === '취소') {
    require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 12000)'], {
      stdio: 'inherit',
    });
    send({ type: 'item.started', item: { type: 'command_execution' } });
    return setTimeout(() => {}, 12000);
  }
  console.error('stderr-internal');
  send({ type: 'item.completed', item: { type: 'reasoning', text: 'internal' } });
  send({ type: 'item.started', item: { type: 'command_execution', command: 'cmd-internal' } });
  send({
    type: 'item.completed',
    item: { type: 'command_execution', aggregated_output: 'internal' },
  });
  const say = (text: string, phase?: string) =>
    send({ type: 'item.completed', item: { type: 'agent_message', text, phase } });
  say('경로를 확인했습니다. sk-internal', 'commentary');
  if (prompt === '실패') return send({ type: 'turn.failed', error: { message: 'internal' } });
  if (prompt === '오류') return send({ type: 'error', message: 'internal' });
  if (prompt === '깨진 JSON') return console.log('malformed-internal');
  if (prompt !== '빈 보고서') {
    say('이전 메시지');
    say(prompt + '\nTOKEN=internal', 'final_answer');
  }
  send({
    type: 'turn.completed',
    usage: { input_tokens: 10, output_tokens: 5, extra: 'internal' },
  });
  if (prompt === '종료 오류') process.exitCode = 1;
}

test('Codex CLI 어댑터', { timeout: 30000 }, async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'ai-studio-cli-'));
  const cwd = join(base, '프로젝트 폴더');
  await mkdir(cwd);
  const file = join(base, process.platform === 'win32' ? 'codex.js' : 'codex');
  const env = {
    PATH: ['.', cwd, base, dirname(process.execPath)].join(delimiter),
    CODEX_BIN: file,
    OPENAI_API_KEY: 'internal',
    CODEX_API_KEY: 'internal',
    CODEX_ACCESS_TOKEN: 'internal',
    OPENAI_BASE_URL: 'internal',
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
  const script = '#!/usr/bin/env node\n(' + fixture.toString() + ')();\n';
  await writeFile(file, script, { mode: 0o700 });

  await t.test('ChatGPT 로그인 상태를 stderr에서 읽습니다', async () => {
    assert.deepEqual(await codexStatus(), {
      connected: true,
      version: 'codex-cli 0.169.0',
      auth: 'ChatGPT',
    });
  });
  await t.test('기본 읽기 전용, 명시적 쓰기, stdin 전달, 활동 필터링, 최종 보고서', async () => {
    for (const [prompt, write] of [
      ['여러 줄\n$(touch never)', undefined],
      ['수정 요청', true],
      ['텍스트', 'false'],
    ] as const) {
      const events: AgentEvent[] = [];
      const result = await runCodex({
        cwd,
        prompt,
        write,
        onEvent: (e: AgentEvent) => events.push(e),
      } as AgentRequest);
      assert.equal(result.report, prompt + '\n[비공개]');
      assert.equal(result.threadId, 'example-thread');
      assert.deepEqual(result.usage, { input_tokens: 10, output_tokens: 5 });
      assert.deepEqual(
        events.map((e) => e.kind),
        ['start', 'command', 'message', 'message'],
      );
      assert.match(events[2].text, /경로를 확인했습니다/);
      assert(!JSON.stringify([result, events]).includes('internal'));
    }
  });
  await t.test('모델과 추론 강도를 별도 인자로 전달하며 빈 설정은 생략합니다', async () => {
    const model = 'Studio_2.0-test';
    await runCodex({ cwd, prompt: '기본 설정', model: '', effort: '' });
    await runCodex({ cwd, prompt: '모델 지정', model });
    await runCodex({ cwd, prompt: '강도 low', effort: 'low' });
    for (const effort of ['low', 'medium', 'high', 'xhigh']) {
      await runCodex({ cwd, prompt: '모델 지정 강도 ' + effort, model, effort });
    }
  });
  await t.test('이미지를 순서대로 별도 인자로 전달하고 빈 목록은 생략합니다', async () => {
    const prompt = '모델 지정 첨부 두 장 강도 high';
    const imagePaths = ['첫 시안.png', '--sandbox 설정.webp'].map((name) => join(cwd, name));
    const result = await runCodex({
      cwd,
      prompt,
      imagePaths,
      model: 'Studio_2.0-test',
      effort: 'high',
    });
    assert.equal(result.report, prompt + '\n[비공개]');
    await runCodex({ cwd, prompt: '수정 요청', imagePaths: [], write: true });
  });
  await t.test('CLI 옵션, 상대 경로와 잘못된 이미지 경로를 거부합니다', async () => {
    for (const imagePaths of [
      ['--sandbox'],
      ['../foo.png'],
      [cwd, '-c'],
      [cwd + '\0.png'],
      [null],
      null,
      cwd,
    ]) {
      await assert.rejects(
        runCodex({ cwd, prompt: '첨부 검사', imagePaths } as AgentRequest),
        /첨부 이미지/,
      );
    }
  });
  await t.test(
    '명령 옵션과 구분할 수 없는 모델명이나 지원하지 않는 추론 강도를 거부합니다',
    async () => {
      const prompt = '설정 검증';
      for (const model of [
        '--sandbox',
        '_bad',
        'name one',
        'a/b',
        'test\n',
        'a'.repeat(97),
        null,
        ['name'],
      ]) {
        await assert.rejects(runCodex({ cwd, prompt, model } as AgentRequest), /모델 이름/);
      }
      for (const effort of ['ultra', 'HIGH', 'low" -c next=true', ' ', null, ['high']]) {
        await assert.rejects(runCodex({ cwd, prompt, effort } as AgentRequest), /추론 강도/);
      }
    },
  );
  await t.test('실패·비정상 종료·손상된 출력·최종 보고서 누락을 성공 처리하지 않습니다', async () => {
    for (const prompt of ['실패', '오류', '종료 오류', '깨진 JSON', '빈 보고서']) {
      await assert.rejects(
        runCodex({ cwd, prompt }),
        (error) => error instanceof Error && !/internal/.test(error.message),
      );
    }
  });
  await t.test(
    '취소 시 출력 파이프를 공유하는 자식 프로세스까지 종료합니다',
    { timeout: 4000 },
    async () => {
      const controller = new AbortController();
      const request: AgentRequest = {
        cwd,
        prompt: '취소',
        signal: controller.signal,
        onEvent: (e) => {
          if (e.kind === 'command') controller.abort();
        },
      };
      await assert.rejects(runCodex(request), { name: 'AbortError' });
      await assert.rejects(runCodex(request), { name: 'AbortError' });
    },
  );
  await t.test('API 키로만 로그인했으면 실행을 거부합니다', async () => {
    await writeFile(
      file,
      script.replace('Logged in using ChatGPT', 'Logged in using an API key: sk-internal'),
    );
    const status = await codexStatus();
    assert.equal(status.connected, false);
    assert(!JSON.stringify(status).includes('internal'));
    await assert.rejects(runCodex({ cwd, prompt: '거절해야 합니다' }), /ChatGPT/);
  });
});

const lookupIn =
  (...files: string[]) =>
  (file: string) =>
    files.includes(file) ? file : undefined;

test('Finder의 기본 PATH에서도 사용자 설치 경로를 찾고 프로젝트의 CLI와 상대 경로를 제외합니다', () => {
  const home = '/Users/Studio Director';
  const workspace = home + '/작업';
  const file = home + '/.local/bin/codex';
  const options = {
    platform: 'darwin',
    workspace,
    home,
    env: { PATH: '.::bin:' + workspace + ':' + workspace + '/node_modules/.bin:/usr/bin:/bin' },
    lookup: lookupIn(file, workspace + '/codex', workspace + '/node_modules/.bin/codex'),
  };
  const cli = resolveCodex(options);
  assert(cli?.env.PATH);
  assert.equal(cli.command, file);
  assert.equal(cli.env.PATH.includes(workspace), false);
  assert(!cli.env.PATH.split(':').some((dir) => !dir.startsWith('/')));
  assert.equal(resolveCodex({ ...options, env: { CODEX_BIN: './codex' } }), undefined);
  assert.equal(resolveCodex({ ...options, env: { CODEX_BIN: workspace + '/codex' } }), undefined);
  assert.equal(resolveCodex({ ...options, lookup: () => workspace + '/codex' }), undefined);
});

test('Windows PATH에서 현재 폴더를 제외하고 독립 설치 및 명시된 실행 파일을 찾습니다', () => {
  const home = 'C:\\Users\\Studio Owner';
  const workspace = win32.join(home, '게임');
  const local = win32.join(home, 'AppData\\Local');
  const standalone = win32.join(local, 'Programs\\OpenAI\\Codex\\bin\\codex.exe');
  const custom = 'D:\\Tools and Apps\\codex.exe';
  const options = {
    platform: 'win32',
    home,
    workspace,
    env: { Path: '.;;C:bin;\\tools;' + workspace.toUpperCase(), LOCALAPPDATA: local },
    lookup: lookupIn(standalone, custom, win32.join(workspace.toUpperCase(), 'codex.exe')),
  };
  const cli = resolveCodex(options);
  assert(cli);
  assert.equal(cli.command, standalone);
  assert.equal(cli.env.NoDefaultCurrentDirectoryInExePath, '1');
  assert.equal(resolveCodex({ ...options, env: { CODEX_BIN: custom } })?.command, custom);
  assert.equal(resolveCodex({ ...options, env: { CODEX_BIN: 'C:codex.exe' } }), undefined);
});

test('Windows npm shim은 셸 없이 설치된 플랫폼 바이너리 또는 Electron의 Node 모드로 실행합니다', () => {
  const home = 'C:\\Users\\Studio Owner';
  const appdata = win32.join(home, 'AppData\\Roaming');
  const npm = win32.join(appdata, 'npm');
  const shim = win32.join(npm, 'codex.cmd');
  const root = win32.join(npm, 'node_modules\\@openai\\codex');
  const entry = win32.join(root, 'bin\\codex.js');
  const node = 'C:\\Program Files\\AI Studio\\AI Studio.exe';
  const opts = { platform: 'win32', node, home, env: { APPDATA: appdata }, electron: '42.0' };
  for (const [arch, cpu, folder, sub] of [
    ['x64', 'x86_64', win32.join(root, 'node_modules\\@openai\\codex-win32-x64'), 'bin'],
    ['arm64', 'aarch64', win32.join(root, '..\\codex-win32-arm64'), 'bin'],
    ['x64', 'x86_64', root, 'codex'],
  ]) {
    const binary = win32.join(folder, 'vendor', cpu + '-pc-windows-msvc', sub, 'codex.exe');
    const cli = resolveCodex({ ...opts, arch, lookup: lookupIn(shim, entry, binary) });
    assert(cli);
    assert.equal(cli.command, binary);
    assert.deepEqual(cli.prefix, []);
    assert.equal(cli.env.ELECTRON_RUN_AS_NODE, undefined);
  }
  const fallback = resolveCodex({ ...opts, lookup: lookupIn(shim, entry) });
  assert(fallback);
  assert.equal(fallback.command, node);
  assert.deepEqual(fallback.prefix, [entry]);
  assert.equal(fallback.env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(resolveCodex({ ...opts, lookup: lookupIn(shim) }), undefined);
});
