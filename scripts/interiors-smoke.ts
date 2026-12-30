// Uses a disposable application profile and workspace. No model requests.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm, readdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const root = await mkdtemp(join(tmpdir(), 'studio-rooms-'));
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
  const resize = (width: number, height: number) =>
    app!.evaluate(
      ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
      [width, height],
    );
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await dialog.locator('[name=path]').fill(path);
  await dialog.locator('button.primary').click();
  await button('사무실 꾸미기').waitFor();
  await button('더보기').click();
  await button('작가실 만들기').click();
  await dialog.locator('button.primary').click();
  await button('집필실 꾸미기').waitFor();
  const writer = (await state()).projects.find((p) => p.writerSourceId)!;
  assert.equal(writer.roles.length, 5);
  assert.equal(writer.path, await realpath(join(root, 'novel')));
  await shot('writer-home');
  // Exercise the separate forest floor and its horizontal camera.
  await button('사무실 설정').click();
  await button('숲속').click();
  await button('집필실 꾸미기').click();
  await button('오른쪽 확장').click();
  await button('왼쪽 확장').click();
  await button('확장 취소').click();
  await dialog.getByLabel('방 이름').fill('달빛 다락');
  await button('한밤의 별').click();
  await dialog.getByLabel('벽과 러그 색').fill('#735595');
  await dialog.getByLabel('바닥').selectOption('walnut');
  await dialog.getByLabel('왼쪽 소품').selectOption('lamp');
  await dialog.getByLabel('오른쪽 소품').selectOption('cat');
  await dialog.getByLabel('책상 러그').uncheck();
  await shot('writer-editor');
  await resize(880, 660);
  await shot('writer-small');
  assert(await page.locator('.modal-body').evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
  await button('확장하고 저장').click();
  await button('달빛 다락 꾸미기').waitFor();
  assert.equal(await page.locator('.campus-desk').count(), 18);
  const world = page.locator('.campus-track');
  const offset = () => world.evaluate((el) => getComputedStyle(el).transform);
  const first = await offset();
  await button('왼쪽 방 보기').click();
  assert.notEqual(await offset(), first);
  await button('오른쪽 방 보기').click();
  await button('13번 빈자리').click();
  await dialog.locator('select').first().selectOption('novelist');
  await button('선택한 자리로 이동').click();
  await dialog.waitFor({ state: 'hidden' });
  await button('팀원 5').click();
  await button('소설 작가에게 이동').click();
  await page.locator('.station-links').waitFor();
  await page.waitForFunction(
    () => parseFloat(document.querySelector<HTMLElement>('.campus-me')!.style.left) > 600,
  );
  await page.locator('.campus-me:not(.walking)').waitFor();
  await shot('writer-expanded');
  await button('바로가기 닫기').click();
  await button('사무실 꾸미기').click();
  await button('왼쪽 확장').click();
  await button('취소').click();
  await button('더보기').click();
  await button('원래 프로젝트로 이동').click();
  assert.equal(await page.locator('.campus-desk').count(), 12);
  await button('더보기').click();
  await button('작가실로 이동').click();
  await page.reload();
  await button('달빛 다락 꾸미기').waitFor();
  const data = await state();
  const f = data.projects.find((p) => p.writerSourceId)!.floors[0];
  assert.deepEqual(f.wings, ['right']);
  assert.equal(f.seats[12], 'novelist');
  assert.equal(f.rooms[4].rug, false);
  assert.equal(f.rooms[4].accent, '#735595');
  assert.equal(data.projects.length, 2);
  assert.deepEqual(await readdir(path), []);
  await button('사무실 설정').click();
  await button('픽셀').click();
  await button('다음 →').click();
  await page.locator('.ais-desk').first().waitFor();
  assert.equal(await page.locator('.ais-desk').count(), 6);
  await button('사무실 설정').click();
  await button('3D').click();
  await button('다음 →').click();
  await page.locator('.loft .ais-desk').first().waitFor();
  assert.equal(await page.locator('.loft .ais-desk').count(), 6);
  await button('사무실 설정').click();
  await button('숲속').click();
  await button('사무실 꾸미기').click();
  for (let i = 0; i < 5; i++) await button(i % 2 ? '오른쪽 확장' : '왼쪽 확장').click();
  assert(await button('왼쪽 확장').isDisabled());
  await shot('writer-max');
  await button('확장하고 저장').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.campus-desk').count(), 48);
  await button('46번 빈자리').click();
  assert.equal(await page.locator('.desks-mini [aria-pressed=true] small').innerText(), '46');
  await shot('writer-seats');
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 작가실 분리, 방별 인테리어, 좌우 확장, 재접속, 좌석 이동, 카메라, 3D·픽셀 추가 좌석, 최대 48석',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
