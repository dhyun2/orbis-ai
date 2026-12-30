// Exercise project ownership from both sides of the shared corridor with no real user profile.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const root = await mkdtemp(join(tmpdir(), 'studio-plaza-'));
const game = join(root, 'game');
const binary = process.argv[2];
let app: import('playwright-core').ElectronApplication | undefined;
try {
  await mkdir(game);
  app = await _electron.launch({
    executablePath: binary ? resolve(binary) : createRequire(import.meta.url)('electron'),
    args: binary ? [] : [resolve('.')],
    env: {
      ...process.env,
      STUDIO_DATA: join(root, 'db'),
      STUDIO_IMPORT: '',
      CODEX_BIN: join(root, 'absent'),
      CLAUDE_BIN: join(root, 'absent'),
    },
  });
  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.setDefaultTimeout(6500);
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.locator('dialog');
  const state = () => page.evaluate(() => window.studio.request({ action: 'state' }));
  const current = () => page.evaluate(() => localStorage.getItem('studio-project'));
  const stage = page.locator('.plaza');
  const world = page.locator('.plaza .campus-track');
  const size = () => world.evaluate((el) => el.getBoundingClientRect().width);
  const offset = () => world.evaluate((el) => el.getBoundingClientRect().left);
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await btn('프로젝트 등록').click();
  await dialog.locator('[name=path]').fill(game);
  await dialog.locator('button.primary').click();
  await dialog.waitFor({ state: 'hidden' });
  await btn('더보기').click();
  await btn('작가실 만들기').click();
  await dialog.locator('button.primary').click();
  await btn('작가실 회사 선택').waitFor();
  const initial = await state();
  const source = initial.projects.find((x) => !x.writerSourceId)!;
  const writer = initial.projects.find((x) => x.writerSourceId)!;
  assert.equal(await current(), writer.id);
  assert.equal(await stage.locator('.campus-desk').count(), 24);
  assert.equal(await stage.locator('.company-sign').count(), 2);
  const base = await size();
  await btn('확대').click();
  assert((await size()) > base);
  const before = await offset();
  const box = await stage.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.66, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.notEqual(await offset(), before);
  await btn('층 전체 보기').click();
  assert((await size()) <= base);
  assert((await size()) <= box.width + 1);
  assert((await world.evaluate((el) => el.getBoundingClientRect().height)) <= box.height + 1);
  await btn(source.name + ' 회사 선택').click();
  await btn('총괄 프로듀서 프로필').waitFor();
  assert.equal(await current(), source.id);
  await btn('작가실 총괄 편집장 자리').click();
  await page.locator('.station-card').waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector<HTMLElement>('.campus-me')!;
    return parseFloat(el.style.left) > 800 && !el.classList.contains('walking');
  });
  await page.locator('.station-links button').first().click();
  await page.locator('.direct-chat[aria-label="총괄 편집장 1:1 대화"]').waitFor();
  assert.equal(await current(), writer.id);
  await page.locator('.direct-chat textarea').fill('편집장에게만');
  await btn('대화 닫기').click();
  await btn(source.name + ' 팀원 보기').click();
  await btn('총괄 프로듀서 대화').click();
  assert.equal(await page.locator('.direct-chat textarea').inputValue(), '');
  await btn('대화 닫기').click();
  await btn('작가실 집필실 꾸미기').click();
  await btn('왼쪽 확장').click();
  await dialog.getByLabel('방 이름').fill('플라자 서재');
  await btn('확장하고 저장').click();
  await btn('플라자 서재 꾸미기').waitFor();
  await btn('층 전체 보기').click();
  assert.equal(await stage.locator('.campus-desk').count(), 30);
  await btn('작가실 13번 빈자리').click();
  assert.equal(await dialog.locator('.desks-mini [aria-pressed=true] small').innerText(), '13');
  await page.keyboard.press('Escape');
  const latest = await state();
  assert.deepEqual(
    latest.projects.find((p) => p.id === source.id),
    source,
  );
  assert.deepEqual(latest.projects.find((p) => p.id === writer.id)!.floors[0].wings, ['left']);
  for (const k of ['entries', 'rooms', 'tasks', 'missions'] as const)
    assert.deepEqual(latest[k], initial[k]);
  assert.deepEqual(await readdir(game), []);
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 입주사 전환, 확대·드래그, 회사 간 걷기, 동명 역할의 대화 분리, 다른 회사의 방 확장·빈자리',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
