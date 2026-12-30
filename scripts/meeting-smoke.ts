// Block each mock reply until the office shows the corresponding participant.
// The real meeting queue, IPC and rendering run unmodified.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';
const root = await mkdtemp(join(tmpdir(), 'office-meeting-'));
const project = join(root, '오후의 문구점'),
  fake = join(root, 'fixture.mjs');
const binary = process.argv[2];
let app: import('playwright-core').ElectronApplication | undefined;
try {
  await mkdir(project);
  await writeFile(
    fake,
    `
 import {existsSync,writeFileSync} from 'node:fs';
 import {setTimeout as wait} from 'node:timers/promises';
 const argv=process.argv.slice(2);
 if(argv[0]==='--version')console.log('codex-cli 0.0.1');
 else if(argv[0]==='login')console.log('Logged in using ChatGPT');
 else if(argv[0]==='exec'){
  for await(const _ of process.stdin){}
  const emit=event=>console.log(JSON.stringify(event));
  emit({type:'turn.started'});
  let n=1;
  while(existsSync(import.meta.dirname+'/turn'+n))n++;
  writeFileSync(import.meta.dirname+'/turn'+n,'');
  for(let i=0;i<1800&&!existsSync(import.meta.dirname+'/ready'+n);i++)await wait(40);
  const text=['첫 화면에는 세 가지 시안을 나란히 놓죠.','같은 크기로 맞추고, 선택한 이미지만 확대할 수 있게 할게요.','작은 화면에서도 글자가 겹치지 않는지 확인하겠습니다.'][n-1];
  emit({type:'item.completed',item:{type:'agent_message',text,phase:'final_answer'}});
  emit({type:'turn.completed',usage:{input_tokens:1,output_tokens:1}});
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
      CODEX_BIN: fake,
      CLAUDE_BIN: join(root, 'absent'),
    },
  });
  const page = await app.firstWindow({ timeout: 15000 });
  page.setDefaultTimeout(9000);
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const state = () => page.evaluate(() => window.studio.request({ action: 'state' }));
  const shot = async (name: string) => {
    if (process.env.STUDIO_SMOKE_CAPTURE)
      await page.screenshot({ path: resolve('.data/' + name + '.png'), scale: 'css' });
  };
  const mode = async (name: string) => {
    await button('사무실 설정').click();
    await button(name).click();
  };
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await page.locator('dialog [name=path]').fill(project);
  await page.locator('dialog button.primary').click();
  await button('개발 대화').waitFor();
  await page.waitForFunction(
    async () => (await window.studio.request({ action: 'state' })).connection.connected,
  );
  const projectId = (await state()).projects[0].id;
  const profile = button('개발 프로필').locator('.agent-badge');
  const desk = button('오후의 문구점 개발 자리').locator('.agent-badge');
  await profile.filter({ hasText: 'Codex' }).waitFor();
  await page.evaluate(
    (projectId) =>
      window.studio.request({
        action: 'provider',
        projectId,
        roleId: 'developer',
        provider: 'claude',
        model: 'sonnet',
        effort: '',
      }),
    projectId,
  );
  await profile.filter({ hasText: 'Claude' }).waitFor();
  assert.equal(await desk.textContent(), 'Claude');
  assert.equal(await profile.getAttribute('title'), 'Claude · sonnet');
  assert.equal(await page.locator('.plaza .campus-desk .agent-badge').count(), 4);
  const plates = page.locator('.plaza .campus-desk:not(.vacant) .plaque');
  const tags = await plates.evaluateAll((nodes) =>
    nodes.map((node) => {
      const name = node.querySelector<HTMLElement>('.desk-name')!;
      const badge = node.querySelector<HTMLElement>('.agent-badge')!;
      const a = name.getBoundingClientRect(),
        b = badge.getBoundingClientRect();
      return {
        role: name.innerText,
        provider: badge.dataset.provider,
        color: getComputedStyle(badge).backgroundColor,
        adjacent: a.right <= b.left && a.top < b.bottom && b.top < a.bottom,
        prominent:
          parseFloat(getComputedStyle(name).fontSize) > parseFloat(getComputedStyle(badge).fontSize),
      };
    }),
  );
  assert.ok(tags.every((t) => t.role && t.adjacent && t.prominent));
  assert.equal(new Set(tags.map((t) => t.provider)).size, 2);
  assert.equal(new Set(tags.map((t) => t.color)).size, 2);
  await shot('floor-idle');
  await page.keyboard.down('d');
  try {
    await page.locator('.campus-me[data-heading=right][data-stride]').waitFor();
    const frames = await page.evaluate(async () => {
      const el = document.querySelector<HTMLElement>('.campus-me')!;
      const frames = new Set<string>();
      for (let i = 0; i < 14; i++) {
        await new Promise(requestAnimationFrame);
        frames.add(el.dataset.stride ?? '');
      }
      return frames.size;
    });
    assert(frames >= 2);
  } finally {
    await page.keyboard.up('d');
  }
  await page.locator('.campus-me:not(.walking)').waitFor();
  const title = '신상품 시안 검토';
  const reply = await page.evaluate(
    async ({ projectId, title }) =>
      window.studio.request({
        action: 'room',
        projectId,
        title,
        mode: 'discussion',
        roleIds: ['planner', 'developer', 'qa_reviewer'],
        models: { developer: { provider: 'codex', model: 'fixture-model', effort: '' } },
        text: '메모지 세 가지를 한 화면에서 어떻게 비교하면 좋을까요?',
      }),
    { projectId, title },
  );
  assert(reply && typeof reply === 'object' && 'id' in reply);
  const seated = page.locator('.meeting-walker[data-motion=seated]');
  await page.locator('.meeting-walker[data-stride]').first().waitFor();
  assert.equal(await page.locator('.campus-desk .campus-animal').count(), 1);
  async function names(selector: string) {
    const labels = page.locator(selector);
    await labels.nth(2).waitFor();
    assert.deepEqual((await labels.allInnerTexts()).sort(), ['기획', '개발', '독립 QA'].sort());
    assert.ok(
      await labels.evaluateAll((nodes) =>
        nodes.every((n) => n.clientWidth > 0 && n.scrollWidth <= n.clientWidth + 1),
      ),
      selector + ' 이름 잘림',
    );
  }
  await names('.walker-plate strong');
  await shot('floor-walking');
  await seated.nth(2).waitFor();
  await page.locator('.meeting-walker[data-speaker=true]').click();
  const peek = page.getByRole('complementary', { name: '회의 지켜보기' });
  await peek.getByText(title, { exact: true }).waitFor();
  await writeFile(join(root, 'ready1'), '');
  await peek.getByText('첫 화면에는 세 가지 시안을 나란히 놓죠.').waitFor();
  await peek.getByText('개발 발언 준비 중').waitFor();
  await profile.filter({ hasText: 'Codex' }).waitFor();
  assert.equal(await profile.getAttribute('title'), 'Codex · fixture-model');
  assert.equal(await desk.textContent(), 'Codex');
  assert.equal(await peek.locator('.agent-badge').count(), 3);
  await names('.walker-plate strong');
  await shot('floor-meeting');
  const tableBox = await page.locator('.campus-meet.is-live').boundingBox();
  const transcript = await peek.boundingBox();
  assert(
    await button('전체 대화 보기').evaluate(
      (el) => el.getBoundingClientRect().bottom <= window.innerHeight,
    ),
  );
  assert(
    tableBox && transcript && tableBox.x + tableBox.width <= transcript.x,
    JSON.stringify({ tableBox, transcript }),
  );
  await button('회의 보기 닫기').click();
  await page.locator('.campus-meet.is-live').click();
  await button('전체 대화 보기').click();
  await button('사무실에서 보기').click();
  await peek.getByText(title, { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await peek.waitFor({ state: 'hidden' });
  for (const [name, selector] of [
    ['숲속', '.campus-meet.is-live'],
    ['픽셀', '.ais-meeting.ais-occupied'],
    ['3D', '.loft-sign.loft-live'],
    ['공유층', '.campus-meet.is-live'],
  ]) {
    await mode(name);
    const table = page.locator(selector);
    await table.waitFor();
    const plate =
      name === '픽셀' ? '.ais-nameplate' : name === '3D' ? '.loft-plate' : '.campus-desk .plaque';
    assert.equal(await page.locator(plate + ' .agent-badge').count(), 4, name + ' 직원 명찰');
    if (name === '숲속') await shot('campus-meeting');
    if (name === '3D') {
      await page.waitForTimeout(2400);
      assert.equal(await page.locator('.loft-attendee').count(), 3);
      await names('.loft-attendee-label strong');
      await shot('loft-meeting');
    }
    if (name === '픽셀') {
      await names('.ais-attendee-label strong');
      await shot('pixel-meeting');
    }
    await table.click();
    await peek.getByText('개발 발언 준비 중').waitFor();
    await button('회의 보기 닫기').click();
  }
  await seated.nth(2).waitFor();
  await button('회의실').click();
  await writeFile(join(root, 'ready2'), '');
  await peek.getByText('독립 QA 발언 준비 중').waitFor();
  await writeFile(join(root, 'ready3'), '');
  await peek.getByText('회의 종료', { exact: true }).waitFor();
  await peek.getByText('작은 화면에서도 글자가 겹치지 않는지 확인하겠습니다.').waitFor();
  await page.locator('.meeting-walker[data-motion=returning]').first().waitFor();
  await page.locator('.meeting-walker').first().waitFor({ state: 'detached' });
  assert.equal(await page.locator('.campus-desk .campus-animal').count(), 4);
  assert.equal((await state()).rooms[0].messages.length, 4);
  assert.equal(await profile.textContent(), 'Claude');
  assert.equal(await desk.textContent(), 'Claude');
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 거리별 걸음, 세 명 회의실 왕복, 네 가지 보기, 실제 발언과 화자 갱신, 전체 대화 전환',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
