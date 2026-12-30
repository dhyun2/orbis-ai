// Uses a disposable application profile and workspace. No model requests.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const root = await mkdtemp(join(tmpdir(), 'studio-retire-room-'));
const path = join(root, 'game');
const binary = process.argv[2];
let app: import('playwright-core').ElectronApplication | undefined;
try {
  await mkdir(path);
  app = await _electron.launch({
    executablePath: binary ? resolve(binary) : createRequire(import.meta.url)('electron'),
    args: binary ? [] : [resolve('.')],
    env: {
      ...process.env,
      STUDIO_DATA: join(root, 'db'),
      STUDIO_IMPORT: '',
      CODEX_HOME: join(root, 'codex'),
      CODEX_BIN: join(root, 'absent'),
      CLAUDE_BIN: join(root, 'absent'),
    },
  });
  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.setDefaultTimeout(5500);
  const state = () => page.evaluate(() => window.studio.request({ action: 'state' }));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.locator('dialog');
  const shot = async (name: string) => {
    if (process.env.STUDIO_SMOKE_CAPTURE)
      await page.screenshot({ path: resolve('.data', name + '.png') });
  };
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await dialog.locator('[name=path]').fill(path);
  await dialog.locator('button.primary').click();
  await button('사무실 꾸미기').waitFor();

  const settings = async (name: string) => {
    await button('사무실 설정').click();
    await button(name).click();
  };
  const seated = async () =>
    (await state()).projects[0].floors.flatMap((f) => f.seats.filter(Boolean)).sort();
  const before = await seated();
  const saved = () => dialog.waitFor({ state: 'hidden' });
  const decorate = () => button('사무실 꾸미기').click();
  const remove = async () => {
    await button('방 삭제').click();
    await button('삭제 확정').click();
    await saved();
  };
  await decorate();
  await button('방 삭제').click();
  assert.equal(await dialog.locator('.room-question li').count(), 3);
  await shot('room-moves');
  await button('취소').click();
  assert.equal(await page.locator('.campus-desk').count(), 12);
  await remove();
  assert.deepEqual(await seated(), before);
  await page.reload();
  await page.locator('.plaza .campus-desk').first().waitFor();
  assert.equal(await page.locator('.campus-desk').count(), 9);
  assert.equal(await page.locator('.room-sign').count(), 3);
  await settings('자리 배치');
  await dialog.locator('.desks-mini').waitFor();
  assert.equal(await dialog.locator('.desks-mini button').count(), 9);
  assert.equal(await dialog.locator('.desks-mini button small').first().innerText(), '4');
  await page.keyboard.press('Escape');
  for (const [name, selector] of [
    ['픽셀', '.ais-room .ais-desk'],
    ['3D', '.loft .ais-desk'],
    ['숲속', '.campus-desk'],
  ]) {
    await settings(name);
    await page.locator(selector).first().waitFor();
    assert.equal(await page.locator(selector).count(), 9);
  }
  await decorate();
  await shot('room-restore');
  await button('방 복원').click();
  await saved();
  assert.equal(await page.locator('.campus-desk').count(), 12);
  await decorate();
  await button('오른쪽 확장').click();
  await button('확장하고 저장').click();
  await saved();
  assert.equal(await page.locator('.campus-desk').count(), 18);
  for (const i of [4, 5]) {
    await decorate();
    await dialog.locator('.floor-sketch button').nth(i).click();
    await remove();
  }
  await decorate();
  await dialog.locator('.open-plot').first().click();
  await button('확장 구역 접기').click();
  await button('축소 확정').click();
  await saved();
  assert.equal(await page.locator('.campus-desk').count(), 12);
  assert.deepEqual((await state()).projects[0].floors[0].wings, []);
  assert.deepEqual(await seated(), before);
  assert.deepEqual(await readdir(path), []);
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 직원 보존, 삭제 확인과 취소, 지도 4종, 자리 배치, 방 복원, 증축 폭 축소',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
