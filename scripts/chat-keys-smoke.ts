// The real Electron renderer sends keys through IPC. Only CLI replies are simulated.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, type ElectronApplication, type Locator } from 'playwright-core';

const root = await mkdtemp(join(tmpdir(), 'orbis-chat-keys-'));
const project = join(root, '오후의 문구점');
const cli = join(root, 'fixture.mjs');
const calls = join(root, 'calls');
const binary = process.argv[2];
const answers = [
  '세 가지를 같은 크기로 보여 주면 좋겠어요.',
  '모바일에서는 하나씩 확대해 볼 수 있어요.',
  '비교 기준도 함께 정리할게요.',
];
let app: ElectronApplication | undefined;
try {
  await mkdir(project);
  await writeFile(calls, '');
  await writeFile(
    cli,
    `
    import { appendFileSync, readFileSync } from 'node:fs';
    const action = process.argv[2];
    if (action === '--version') console.log('codex-cli 0.0.1');
    else if (action === 'login') console.log('Logged in using ChatGPT');
    else if (action === 'exec') {
      for await (const _ of process.stdin) {}
      const file = ${JSON.stringify(calls)};
      const index = readFileSync(file).length;
      appendFileSync(file, '+');
      const text = ${JSON.stringify(answers)}[index];
      const emit = event => console.log(JSON.stringify(event));
      emit({ type: 'turn.started' });
      emit({ type: 'item.completed', item: { type: 'agent_message', phase: 'final_answer', text } });
      emit({ type: 'turn.completed', usage: { input_tokens: 2, output_tokens: 1 } });
    }`,
  );
  app = await _electron.launch({
    executablePath: binary ? resolve(binary) : createRequire(import.meta.url)('electron'),
    args: binary ? [] : [resolve('.')],
    env: {
      ...process.env,
      STUDIO_DATA: join(root, 'data'),
      STUDIO_IMPORT: '',
      CODEX_HOME: join(root, 'home'),
      CODEX_BIN: cli,
      CLAUDE_BIN: join(root, 'absent'),
    },
  });
  const page = await app.firstWindow({ timeout: 15000 });
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const history: string[][] = [];
  async function checkHistory() {
    const state = await page.evaluate(() => window.studio.request({ action: 'state' }));
    assert.equal(state.rooms.length, history.length ? 1 : 0);
    assert.deepEqual(
      state.rooms.flatMap((r) => r.messages.map((m) => [m.roleId, m.text])),
      history,
    );
    assert.equal(state.tasks.length, 0);
    assert.equal(state.missions.length, 0);
    assert.equal((await readFile(calls)).length, history.length / 2);
  }
  async function multiline(input: Locator, first: string, second: string) {
    await input.fill(first);
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.insertText(second);
    const draft = first + '\n' + second;
    assert.equal(await input.inputValue(), draft);
    await input.evaluate((el) => {
      // Exercise Blink IME flags independently. Playwright's hardware Enter cannot set these.
      for (const options of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
        el.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            bubbles: true,
            cancelable: true,
            ...options,
          }),
        );
      }
    });
    await checkHistory();
    assert.equal(await input.inputValue(), draft);
    return draft;
  }
  async function send(panel: Locator, draft: string) {
    const input = panel.getByLabel('메시지', { exact: true });
    assert.equal(await input.inputValue(), draft);
    assert(await input.evaluate((el) => document.activeElement === el));
    const answer = answers[history.length / 2];
    // Do not use locator.press here. Its implicit focus could hide focus loss after a send.
    await page.keyboard.press('Enter');
    await panel.getByText(answer, { exact: true }).waitFor();
    if (await panel.evaluate((el) => el.classList.contains('direct-chat'))) {
      await panel.locator('textarea:focus').waitFor({ state: 'detached' });
      await page.keyboard.press('Enter');
    }
    await panel.locator('textarea:focus').waitFor();
    assert.equal(await input.inputValue(), '');
    history.push(['director', draft], ['developer', answer]);
    await checkHistory();
  }

  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await page.locator('dialog [name=path]').fill(project);
  await page.locator('dialog button.primary').click();
  await button('개발 대화').waitFor();
  await page.waitForFunction(
    async () => (await window.studio.request({ action: 'state' })).connection.connected,
  );
  await button('회의실 · 대화').click();
  const thread = page.locator('.chat-thread');
  const input = thread.getByLabel('메시지', { exact: true });
  await thread.locator('.chat-picker').getByText('개발', { exact: true }).click();
  await send(
    thread,
    await multiline(input, '메모지 세 가지를 소개하려고 해.', '어떻게 비교하면 좋을까?'),
  );
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  await thread.locator('input[type=file]').setInputFiles({
    name: '이전.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await button('이전.png 제거').waitFor();
  const followUp = '모바일에서는 어떻게 보여 줄까?';
  await page.keyboard.insertText(followUp);
  await send(thread, followUp);
  const image = thread.getByRole('button', { name: '이전.png 크게 보기' });
  await image.locator('img').waitFor();
  assert.equal(await image.locator('img').getAttribute('src'), 'data:image/png;base64,' + png);
  await image.click();
  await button('사진 닫기').click();
  await input.focus();

  const request = '모바일 화면을 캡처해서 이미지로 보고서에 첨부해 줘.';
  await page.keyboard.insertText(request);
  const preview = thread.getByText('개발 · 이미지 자동 배정', { exact: true });
  await preview.waitFor();
  if (process.env.STUDIO_SMOKE_CAPTURE)
    await page.screenshot({ path: resolve('.data/chat-keys.png'), scale: 'css' });
  assert.equal(await thread.getByRole('button', { name: /업무로 (맡기기|옮기기)/ }).count(), 0);
  assert.equal(await page.locator('dialog .delegate-form').count(), 0);
  assert.equal(await input.inputValue(), request);
  await checkHistory();
  await input.fill('');
  await preview.waitFor({ state: 'hidden' });
  await checkHistory();

  await button('우리 사무실').click();
  await button('개발 대화').click();
  const direct = page.locator('.direct-chat');
  await direct.getByText(answers[1], { exact: true }).waitFor();
  const message = direct.getByLabel('메시지', { exact: true });
  await send(direct, await multiline(message, '비교 기준이 필요해.', '어떤 항목을 보면 좋을까?'));
  await message.fill('사진과 함께 보낼 메모');
  await message.evaluate((el, encoded) => {
    const files = new DataTransfer();
    files.items.add(
      new File([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], '새사진.png', {
        type: 'image/png',
      }),
    );
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: files, bubbles: true, cancelable: true }),
    );
  }, png);
  await button('새사진.png 제거').waitFor();
  await page.keyboard.down('ArrowDown');
  try {
    await direct.waitFor({ state: 'detached' });
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  await button('개발 대화').click();
  await button('새사진.png 제거').click();
  assert.equal(await message.inputValue(), '사진과 함께 보낼 메모');
  assert.equal(await direct.getByRole('button', { name: '이전.png 크게 보기' }).count(), 1);
  await checkHistory();
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 새 대화와 후속 질문, 1:1 Enter 전송, Shift+Enter 줄바꿈, IME·반복 키 보호, 입력 초점, 자동 배정 예고, 사진 전송·붙여넣기와 초안 복구',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
