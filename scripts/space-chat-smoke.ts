// A fresh profile and nonexistent CLIs ensure that opening a conversation never sends work.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const root = await mkdtemp(join(tmpdir(), 'studio-space-'));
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
  page.setDefaultTimeout(9500);
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.locator('dialog');
  const state = () => page.evaluate(() => window.studio.request({ action: 'state' }));
  const current = () => page.evaluate(() => localStorage.getItem('studio-project'));
  const press = () => page.keyboard.press('Space');
  const panel = page.locator('.direct-chat');
  const close = async () => {
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
  };
  const chat = async (name: string, draft = '') => {
    await press();
    const input = panel.locator('textarea:focus');
    await input.waitFor();
    assert.equal(await panel.count(), 1);
    assert.equal(await panel.getAttribute('aria-label'), name + ' 1:1 대화');
    assert.equal(await input.inputValue(), draft);
    return input;
  };
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await btn('프로젝트 등록').click();
  await dialog.locator('[name=path]').waitFor();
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
  await btn('층 전체 보기').click();
  await btn(source.name + ' 회사 선택').click();
  await btn('총괄 프로듀서 프로필').waitFor();
  await page.locator('.campus-scene').focus();
  await press();
  assert.equal(await panel.count(), 0);
  await btn('작가실 총괄 편집장 자리').click();
  await page.locator('.campus-me.walking').waitFor();
  await press();
  assert.equal(await current(), source.id);
  await page.locator('.campus-me.walking').waitFor({ state: 'hidden' });
  await page.locator('.station-card').waitFor();
  await page.evaluate(() => {
    for (const extra of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
      { isComposing: true },
      { repeat: true },
    ]) {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: ' ',
          code: 'Space',
          bubbles: true,
          cancelable: true,
          ...extra,
        }),
      );
    }
  });
  assert.equal(await panel.count(), 0);
  const input = await chat('총괄 편집장');
  assert.equal(await current(), writer.id);
  await input.fill('공백');
  await press();
  assert.equal(await input.inputValue(), '공백 ');
  await close();
  await chat('총괄 편집장', '공백 ');
  // Both companies have a "producer". Space must use the project and role
  // at the walker's feet while keeping the original conversation intact.
  await btn('층 전체 보기').click();
  await btn(source.name + ' 총괄 프로듀서 자리').click();
  await page.locator('.station-arrival').waitFor();
  assert.equal(await panel.getAttribute('aria-label'), '총괄 편집장 1:1 대화');
  assert.equal(await current(), writer.id);
  const producerX = await page
    .locator('.campus-me')
    .evaluate((el) => parseFloat((el as HTMLElement).style.left));
  const producer = await chat('총괄 프로듀서');
  assert.equal(await current(), source.id);
  await producer.fill('첫 초안');

  await btn(source.name + ' 기획 자리').click();
  await page.locator('.station-arrival').waitFor();
  assert.equal(await panel.getAttribute('aria-label'), '총괄 프로듀서 1:1 대화');
  const planner = await chat('기획');
  await planner.fill('두 번째');
  await press();
  assert.equal(await planner.inputValue(), '두 번째 ');
  // No manual focus switch. The first arrow closes even a nonempty draft.
  await page.keyboard.down('ArrowLeft');
  try {
    await page.waitForFunction((x) => {
      const me = document.querySelector<HTMLElement>('.campus-me');
      return me && parseFloat(me.style.left) <= x;
    }, producerX);
  } finally {
    await page.keyboard.up('ArrowLeft');
  }
  await panel.waitFor({ state: 'detached' });
  await page.locator('.station-arrival').waitFor();
  await chat('총괄 프로듀서', '첫 초안');
  await btn(source.name + ' 기획 자리').click();
  await page.locator('.station-arrival').waitFor();
  await chat('기획', '두 번째 ');
  await close();
  await btn(source.name + ' 팀원 보기').click();
  await btn('사무실 지도').click();
  const map = page.locator('dialog.plaza-map');
  await map.getByLabel('직원 또는 방 이름').fill('총괄 프로듀서');
  await map.locator('.pm-target strong').filter({ hasText: '총괄 프로듀서' }).waitFor();
  assert.equal(await map.locator('polyline').count(), 1);
  await btn('찾아가기').click();
  await map.waitFor({ state: 'hidden' });
  await panel.waitFor({ state: 'detached' });
  await page.locator('.station-arrival').waitFor();
  await chat('총괄 프로듀서', '첫 초안');
  await close();
  const search = page.locator('.team-search input');
  await search.fill('총괄');
  await press();
  assert.equal(await search.inputValue(), '총괄 ');
  await search.fill('');
  await btn('사무실 설정').focus();
  await press();
  await btn('층 추가').waitFor();
  assert.equal(await panel.count(), 0);
  assert.equal(await btn('3D').count(), 0);
  await page.keyboard.press('Escape');
  await btn('사무실 지도').click();
  await dialog.waitFor();
  await press();
  assert.equal(await panel.count(), 0);
  await page.keyboard.press('Escape');
  await btn('지도 닫기').waitFor({ state: 'hidden' });
  const latest = await state();
  for (const k of ['entries', 'rooms', 'tasks', 'missions'] as const)
    assert.deepEqual(latest[k], initial[k]);
  assert.deepEqual(await readdir(game), []);
  assert.deepEqual(errors, []);
  console.log('Electron 통과 · 공유층 지도와 스페이스바 대화, 타사 직원, 이동, 초안·공백, 업무 미전송');
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
