// Disposable Electron profile, two isolated workspaces and a mock folder picker. No AI calls.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const root = await mkdtemp(join(tmpdir(), 'studio-writing-'));
const game = join(root, 'game');
const exportsFolder = join(root, 'exports');
const binary = process.argv[2];
let app: import('playwright-core').ElectronApplication | undefined;
try {
  await mkdir(game);
  await mkdir(exportsFolder);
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
  page.setDefaultTimeout(6500);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.locator('dialog');
  const shot = async (name: string) => {
    if (process.env.STUDIO_SMOKE_CAPTURE)
      await page.screenshot({ path: resolve('.data', name + '.png') });
  };
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await dialog.locator('[name=path]').fill(game);
  await dialog.locator('button.primary').click();
  await button('더보기').click();
  await button('작가실 만들기').click();
  await dialog.locator('button.primary').click();

  const row = button('소설 작가 프로필');
  await row.waitFor();
  const position = () => page.locator('.campus-me').evaluate((el) => [el.style.left, el.style.top]);
  const initial = await position();
  await row.click();
  await dialog.getByRole('button', { name: '대화', exact: true }).waitFor();
  assert.equal(await dialog.getByRole('button', { name: '업무 맡기기', exact: true }).count(), 0);
  assert.deepEqual(await position(), initial);
  await page.keyboard.press('Escape');
  await button('팀원 목록 접기').click();
  await page.reload();
  await button('팀원 목록 펼치기').click();
  await page.reload();
  await row.waitFor();
  await page.getByLabel('직원 검색').fill('소설 작가');
  assert.equal(await page.locator('.directory-profile').count(), 1);
  await button('검색 초기화').click();
  await button('소설 작가 대화').click();
  await page.locator('.direct-chat textarea').waitFor();
  assert.deepEqual(await position(), initial);
  await button('대화 닫기').click();
  await shot('writer-team');

  const title = '달빛 나루';
  const original = '달빛 아래 🌙\n사공이 강을 건넌다.';
  const author = '테스트 작가';
  const note = '첫 두 글자의 생성 출처를 확인함';
  const file = join(root, 'novel', '원고', title + '.md');
  const input = page.getByLabel('원고 편집', { exact: true });
  await button('더보기').click();
  await button('원고 편집실').click();
  await button('새 글').click();
  await dialog.getByLabel('제목').fill(title);
  await button('새 글 만들기').click();
  await input.fill(original);
  await page.getByLabel('기록자', { exact: true }).fill(author);
  await page.getByLabel('수정 메모').fill('첫 문장과 시점 설정');
  await button('저장').click();
  await button('이력 2').waitFor();
  assert.equal(await readFile(file, 'utf8'), original);
  await page.reload();
  await button('더보기').click();
  await button('원고 편집실').click();
  await page.locator('.paper-reader').getByText('사공이 강을 건넌다.', { exact: false }).waitFor();
  await button('편집').click();
  assert.equal(await input.inputValue(), original);
  assert.equal(await page.getByLabel('기록자', { exact: true }).inputValue(), author);
  await shot('writer-paper');

  // Drive a real keyboard selection, so the editor computes its own UTF-16 offsets.
  await input.evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(0, 0));
  await input.press('Shift+ArrowRight');
  await input.press('Shift+ArrowRight');
  await button('선택 구간 출처').click();
  assert.equal(await dialog.locator('blockquote').innerText(), '달빛');
  await dialog.getByLabel('선택 영역의 출처').selectOption('ai');
  await dialog.getByLabel('표시 근거').fill(note);
  await button('출처 기록 저장').click();
  await button('이력 3').waitFor();
  assert.equal(await page.locator('.written-by .by-ai').innerText(), '달빛');
  assert.equal(await page.locator('.written-by .by-human').textContent(), original.slice(2));
  await shot('writer-origins');
  await button('편집').click();
  const edited = original + '\n새벽이 왔다.';
  await input.fill(edited);
  await page.getByText('임시 보관됨', { exact: false }).waitFor();
  assert.equal(await readFile(file, 'utf8'), original);
  await page.reload();
  await button('더보기').click();
  await button('원고 편집실').click();
  assert.equal(await input.inputValue(), edited);
  await input.press('ControlOrMeta+s');
  await button('이력 4').click();
  await dialog.locator('.written-by ins').first().waitFor();
  await shot('writer-history');
  await dialog.getByRole('button', { name: /^v2\s/ }).click();
  await button('이 버전 복원').click();
  await button('새 버전으로 복원').click();
  await button('이력 5').waitFor();
  assert.equal(await input.inputValue(), original);
  assert.equal(await readFile(file, 'utf8'), original);

  // Stub only the native chooser. The IPC version check and archive writer run normally.
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, exportsFolder);
  await button('내보내기').click();
  assert.equal(await dialog.getByRole('checkbox').isChecked(), false);
  await button('보관 폴더 선택').click();
  await page.getByText('창작 기록을 저장했어요.', { exact: false }).waitFor();
  const files = await readdir(exportsFolder);
  assert.equal(files.length, 1);
  const fromArchive = (...path: string[]) => readFile(join(exportsFolder, files[0], ...path), 'utf8');
  const record = JSON.parse(await fromArchive('창작기록.json'));
  assert.equal(record.includePrompts, false);
  assert.equal(record.versions.length, 5);
  assert.equal(record.versions[1].author, author);
  assert.equal(record.versions[2].note, note);
  assert.deepEqual(record.versions[2].attribution, { start: 0, end: 2, kind: 'ai' });
  assert.deepEqual(record.versions[3].spans[0], { start: 0, end: 2, kind: 'ai' });
  assert.equal(record.versions[4].restoreVersion, 2);
  assert.deepEqual(record.versions[4].spans, record.versions[1].spans);
  assert.equal(await fromArchive('버전', '0004.md'), edited);
  assert.equal(await fromArchive('최종본.md'), original);
  assert((await fromArchive('창작기록.html')).includes(note));
  assert.deepEqual(await readdir(game), []);
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 작가실 팀원과 대화, 목록 유지, 원고 저장·임시본 복구, 구간 출처와 근거, 이력 비교·복원, HTML·JSON·원문 내보내기',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
