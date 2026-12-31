// Real Electron, IPC and report storage. The CLI uses only a disposable sample scene.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, type ElectronApplication, type Locator, type Page } from 'playwright-core';

const root = await realpath(await mkdtemp(join(tmpdir(), 'orbis-chat-delegation-')));
const project = join(root, '별빛 정거장');
const scene = join(project, 'sample.png');
const cli = join(root, 'fixture.mjs');
const calls = join(root, 'calls');
const proceed = join(root, 'proceed');
const binary = process.argv[2];
const request = '디자인팀에 부탁해서 게임화면 전부 캡쳐해줘';
const designer = 'UI·UX 디자인';
const instructions = '게임 화면 캡처와 이미지 보고를 담당한다.';
const answer = '샘플 게임의 시작 화면을 캡처했어요.';
const item = { type: 'image', title: '시작 화면', path: 'start.png' };
const report = [answer, '', '```studio-report', JSON.stringify({ items: [item] }), '```'].join('\n');

async function sampleScreen(page: Page) {
  // Keep the fixture out of the app's React tree and remove it before any interaction.
  await page.evaluate(() => {
    const card = document.createElement('div');
    card.id = 'sample-game';
    card.style.cssText = 'position:fixed;top:0;left:0;z-index:99999;width:480px;height:270px';
    card.innerHTML = `<svg viewBox="0 0 480 270" style="display:block;width:480px;height:270px" xmlns="http://www.w3.org/2000/svg">
      <rect width="480" height="270" fill="#172452"/>
      <circle cx="411" cy="53" r="32" fill="#ffe5a5"/>
      <path fill="#455595" d="M0 170L90 106L168 164L316 110L480 186V270H0Z"/>
      <path fill="#283069" d="M0 211L110 151L251 220L421 130L480 169V270H0Z"/>
      <rect x="155" y="173" width="170" height="52" rx="26" fill="#94f1cf"/>
      <g font-family="sans-serif" font-weight="bold" fill="#fff">
        <text x="19" y="29" font-size="16">✦ 샘플 게임 화면</text>
        <text x="240" y="114" text-anchor="middle" font-size="44">별빛 정거장</text>
        <text x="240" y="207" text-anchor="middle" font-size="22" fill="#172452">게임 시작</text>
      </g>
    </svg>`;
    document.body.append(card);
  });
  const card = page.locator('#sample-game');
  const png = await card.screenshot({ path: scene, scale: 'css' });
  await card.evaluate((el) => el.remove());
  return png;
}

let app: ElectronApplication | undefined;
try {
  await mkdir(project);
  await writeFile(
    cli,
    `
    import { appendFileSync, copyFileSync, existsSync, constants } from 'node:fs';
    import { join } from 'node:path';
    const args = process.argv.slice(2);
    if (args[0] === '--version') console.log('codex-cli 0.0.1');
    else if (args[0] === 'login') console.log('Logged in using ChatGPT');
    else if (args[0] === 'exec') {
      process.stdin.setEncoding('utf8');
      let prompt = '';
      for await (const chunk of process.stdin) prompt += chunk;
      const design = prompt.includes(${JSON.stringify(instructions)});
      appendFileSync(${JSON.stringify(calls)}, design ? 'design\\n' : 'unexpected\\n');
      if (!design || !args.includes('workspace-write') || !prompt.includes(${JSON.stringify(request)}))
        throw Error('디자인 담당에게 원문과 결과물 저장 권한이 전달되지 않았습니다.');
      const emit = event => console.log(JSON.stringify(event));
      emit({ type: 'turn.started' });
      const dir = args[args.indexOf('--cd') + 1];
      const deadline = Date.now()+12000;
      while (!existsSync(${JSON.stringify(proceed)}) && Date.now()<deadline)
        await new Promise((done)=>setTimeout(done,25));
      copyFileSync(${JSON.stringify(scene)}, join(dir, ${JSON.stringify(item.path)}), constants.COPYFILE_EXCL);
      const text = ${JSON.stringify(report)};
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
  const state = () => page.evaluate(() => window.studio.request({ action: 'state' }));
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  const png = await sampleScreen(page);
  await button('프로젝트 등록').click();
  await page.locator('dialog [name=path]').fill(project);
  await page.locator('dialog button.primary').click();
  await button('기획 대화').waitFor();
  await page.waitForFunction(
    async () => (await window.studio.request({ action: 'state' })).connection.connected,
  );
  const projectId = (await state()).projects[0].id;
  const role = await page.evaluate((data) => window.studio.request(data), {
    projectId,
    action: 'role',
    name: designer,
    description: instructions,
    provider: 'codex',
    canWrite: true,
  });
  assert.ok(role && typeof role === 'object' && 'id' in role && typeof role.id === 'string');
  await button(designer + ' 대화').waitFor();
  await button('기획 대화').click();
  const direct = page.locator('.direct-chat');
  const message = direct.getByLabel('메시지', { exact: true });
  await message.fill(request);
  await direct.getByText(designer + ' · 이미지 자동 배정', { exact: true }).waitFor();
  await page.keyboard.press('Enter');
  await direct
    .locator('.chat-delivery[data-phase=assigned] .chat-delivery-open')
    .filter({ hasText: '업무 보기' })
    .waitFor();
  await writeFile(proceed, 'ok');

  async function delivery(panel: Locator) {
    const assignment = panel.locator('.chat-delivery[data-phase=assigned]');
    const result = panel.locator('.chat-delivery[data-phase=report]');
    await assignment.waitFor();
    await result.locator('.chat-delivery-open').filter({ hasText: '보고서 열기' }).waitFor();
    assert.ok((await result.innerText()).includes(answer));
    const image = result.locator('.chat-delivery-image img');
    await image.waitFor();
    await image.evaluate((img: HTMLImageElement) => img.decode());
    return result;
  }

  const result = await delivery(direct);
  assert.equal(await message.inputValue(), '');
  if (process.env.STUDIO_SMOKE_CAPTURE === '1')
    await page.screenshot({ path: resolve('.data/chat-delegation.png'), scale: 'css' });
  await result.locator('button.chat-delivery-image').click();
  const preview = page.locator('dialog.report-focus img');
  await preview.waitFor();
  await preview.evaluate((img: HTMLImageElement) => img.decode());
  assert.equal(await preview.getAttribute('src'), 'data:image/png;base64,' + png.toString('base64'));
  await button('미리보기 닫기').click();
  await preview.waitFor({ state: 'hidden' });

  await button('대화 전체 화면').click();
  const thread = page.locator('.chat-thread');
  const history = await delivery(thread);
  if (process.env.STUDIO_SMOKE_CAPTURE === '1')
    await page.screenshot({ path: resolve('.data/chat-delegation-history.png'), scale: 'css' });
  await history.locator('.chat-delivery-open').click();
  const results = page.getByRole('region', { name: '제출한 결과물' });
  await results.scrollIntoViewIfNeeded();
  await results.locator('.report-image img').waitFor();

  const { tasks, rooms } = await state();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].roleId, role.id);
  assert.equal(tasks[0].status, 'review');
  assert.equal(tasks[0].runs[0].items?.[0].path, item.path);
  assert.equal(rooms.length, 1);
  assert.deepEqual(rooms[0].roleIds, ['planner']);
  assert.equal(rooms[0].messages[0].text, request);
  assert.deepEqual(
    rooms[0].messages.map((m) => m.roleId),
    ['director', role.id, role.id],
  );
  assert.deepEqual(
    rooms[0].messages.slice(1).map((m) => m.delivery),
    ['assigned', 'report'].map((phase) => ({ taskId: tasks[0].id, version: 1, phase })),
  );
  assert.equal(await readFile(calls, 'utf8'), 'design\n');
  await page.keyboard.press('Escape');
  await results.waitFor({ state: 'hidden' });
  const fullMessage = thread.getByLabel('메시지', { exact: true });
  await fullMessage.fill(request);
  await thread.getByText(designer + ' · 이미지 자동 배정', { exact: true }).waitFor();
  await thread.getByRole('button', { name: '보내기', exact: true }).click();
  await thread.locator('.chat-delivery[data-phase=report] .chat-delivery-image img').nth(1).waitFor();
  const next = await state();
  assert.equal(next.rooms.length, 1);
  assert.equal(next.tasks.length, 2);
  assert.equal(next.rooms[0].messages.filter((m) => m.delivery?.phase === 'report').length, 2);
  assert.equal(await readFile(calls, 'utf8'), 'design\ndesign\n');
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 기획 대화 Enter · 전체 대화 보내기 → 요청당 디자인 담당 1회 배정 → 이미지 보고·확대',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
