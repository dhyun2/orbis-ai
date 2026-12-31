import type { Snapshot } from '@studio/contracts';
// Disposable Electron data, model cache, workspace and CLI. No live models or link navigation.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron } from 'playwright-core';

const root = await realpath(await mkdtemp(join(tmpdir(), 'studio-orchestration-')));
const project = join(root, 'project');
const home = join(root, 'codex');
const cli = join(root, 'fixture.mjs');
const packaged = process.argv[2];
const model = 'gpt-6.2-sol';
const draft = '인계할 초안입니다.';
const url = 'http://localhost:5173/demo';
const pixel =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const items = [
  { type: 'image', title: '미리보기 이미지', path: 'preview.png' },
  { type: 'image', title: '수정 시안', path: 'option.png', caption: '두 번째 안' },
  { type: 'file', title: '작업본', path: 'draft.md' },
  { type: 'link', title: '테스트 주소', url },
];
const report = [
  '초안과 이미지를 제출했습니다.',
  '',
  '```studio-report',
  JSON.stringify({ items }),
  '```',
].join('\n');

let app: import('playwright-core').ElectronApplication | undefined;
try {
  await mkdir(project);
  await mkdir(home);
  await writeFile(
    join(home, 'models_cache.json'),
    JSON.stringify({
      models: [
        {
          slug: model,
          visibility: 'list',
          display_name: model,
          supported_reasoning_levels: [{ effort: 'high' }],
        },
      ],
    }),
  );
  await writeFile(
    cli,
    `
    import {writeFile} from 'node:fs/promises';
    import {join} from 'node:path';
    const args = process.argv.slice(2);
    if (args[0] === '--version') console.log('codex-cli 0.0.1');
    else if (args[0] === 'login') console.log('Logged in using ChatGPT');
    else if (args[0] === 'exec') {
      let prompt = '';
      for await (const chunk of process.stdin) prompt += chunk;
      const emit = o => console.log(JSON.stringify(o));
      emit({type:'turn.started'});
      let text;
      if (args.includes('workspace-write')) {
        const dir = args[args.indexOf('--cd')+1];
        if (args.includes('--model')) throw Error('대화 모델이 별도 업무에 적용됐습니다.');
        await writeFile(join(dir,'draft.md'),${JSON.stringify(draft)},{flag:'wx'});
        await writeFile(join(dir,'preview.png'),Buffer.from('${pixel}','base64'),{flag:'wx'});
        await writeFile(join(dir,'option.png'),Buffer.from('${pixel}','base64'),{flag:'wx'});
        text = ${JSON.stringify(report)};
      } else if (prompt.includes('"verdict":"accept"') && prompt.includes(${JSON.stringify(draft)})) {
        text = JSON.stringify({ verdict:'accept', reason:'초안과 대상 파일명을 확인했습니다.' });
      } else {
        const i = args.indexOf('--model');
        text = 'CLI 모델 ' + (i < 0 ? '미지정' : args[i+1]);
      }
      emit({type:'item.completed',item:{type:'agent_message',text,phase:'final_answer'}});
      emit({type:'turn.completed',usage:{input_tokens:2,output_tokens:1}});
    }
  `,
  );
  app = await _electron.launch({
    executablePath: packaged ? resolve(packaged) : createRequire(import.meta.url)('electron'),
    args: packaged ? [] : [resolve('.')],
    env: {
      ...process.env,
      STUDIO_DATA: join(root, 'db'),
      STUDIO_IMPORT: '',
      CODEX_HOME: home,
      CODEX_BIN: cli,
      CLAUDE_BIN: join(root, 'absent'),
    },
  });
  const page = await app.firstWindow({ timeout: 15000 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const state = () => page.evaluate(() => window.studio.request({ action: 'state' }));
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await page.locator('dialog [name=path]').fill(project);
  await page.locator('dialog button.primary').click();
  await button('개발 대화').waitFor();
  async function waitForState<T>(read: (s: Snapshot) => T, ready: (v: T) => boolean | undefined) {
    const deadline = Date.now() + 12000;
    for (;;) {
      const current = read(await state());
      if (ready(current)) return current;
      if (Date.now() > deadline) assert.fail('실행 대기 시간 초과 · ' + JSON.stringify(current));
      await delay(75);
    }
  }
  await waitForState(
    (s) => s.connection,
    (c) => c.connected,
  );
  const projectId = (await state()).projects[0].id;
  const action = async (
    action: 'role',
    data: { name: string; description: string; canWrite: boolean },
  ) => {
    const result = await page.evaluate((d) => window.studio.request(d), { projectId, action, ...data });
    assert.ok(result && typeof result === 'object' && 'id' in result && typeof result.id === 'string');
    return result.id;
  };
  const taskDone = async (id: string) => {
    const task = await waitForState(
      (s) => s.tasks.find((t) => t.id === id),
      (t) => t && !['queued', 'running'].includes(t.status),
    );
    assert.ok(task);
    assert.equal(task.status, 'review', task.runs.at(-1)!.error);
    return task;
  };
  const chat = page.locator('.direct-chat');
  const picker = chat.getByLabel('대화 모델', { exact: true });
  const reply = chat.locator('.direct-line:not(.mine) .direct-message');
  await button('개발 대화').click();
  await picker.selectOption(model);
  await chat.getByLabel('대화 추론 강도').selectOption('high');
  await chat.getByLabel('메시지', { exact: true }).fill('어떤 모델을 사용 중이야?');
  await button('보내기').click();
  await reply.waitFor();
  assert.equal(await reply.innerText(), 'CLI 모델 ' + model);
  assert.match(await chat.locator('.reply-model').innerText(), /gpt-6\.2-sol/);
  await button('대화 닫기').click();
  await page.reload();
  await button('개발 대화').click();
  await reply.waitFor();
  assert.equal(await picker.inputValue(), model);
  assert.equal(await chat.getByLabel('대화 추론 강도').inputValue(), 'high');
  const snapshot = await state();
  assert.equal(snapshot.rooms[0].messages.at(-1)!.model, model);
  assert.equal(snapshot.rooms[0].models!.developer.model, model);
  const developer = snapshot.projects[0].roles.find((r) => r.id === 'developer')!;
  assert.equal(developer.model, '');
  const request = '전투 화면 시안 만들어줘';
  await chat.getByLabel('메시지', { exact: true }).fill(request);
  await chat.getByText('개발 · 이미지 자동 배정', { exact: true }).waitFor();
  assert.equal(await chat.getByRole('button', { name: /업무로 맡기기/ }).count(), 0);
  assert.equal((await state()).tasks.length, 0);
  await chat.getByRole('button', { name: '보내기', exact: true }).click();
  await chat.locator('.chat-delivery[data-phase=assigned]').waitFor();
  assert.equal(await page.locator('dialog .delegate-form').count(), 0);
  const { tasks, rooms } = await state();
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].request, request);
  const { id } = tasks[0];
  assert.equal(rooms[0].messages.find((m) => m.delivery?.phase === 'assigned')?.delivery?.taskId, id);
  const task = await taskDone(id);
  const run = task.runs.at(-1);
  assert.ok(run);
  assert.equal(task.roleId, 'developer');
  assert.equal(task.desk, true);
  assert.equal(run.write, true);
  await chat.locator('.chat-delivery[data-phase=report] .chat-delivery-open').click();
  await page.locator('dialog .record h2').filter({ hasText: task.title }).waitFor();
  await button('닫기').click();
  await button('대화 닫기').click();
  assert.deepEqual(
    run.items!.map((i) => i.type),
    ['image', 'image', 'file', 'link'],
  );
  const folders = await readdir(developer.folder.root);
  assert.equal(folders.length, 1);
  assert.match(folders[0], /^report-.+-1$/);
  assert.equal(await readFile(join(developer.folder.root, folders[0], 'draft.md'), 'utf8'), draft);
  assert.deepEqual(await readdir(project), []);
  await button('보고함').click();
  await button('이미지').click();
  const cards = page.locator('.gallery-card');
  await cards.nth(1).locator('.gallery-open img').waitFor();
  assert.equal(await cards.count(), 2);
  await cards.first().locator('.gallery-open').click();
  await page.locator('dialog[aria-label="이미지 크게 보기"] img').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.locator('.gallery-view img[alt="수정 시안"]').waitFor();
  await button('원본 크기').click();
  await page.locator('.gallery-view img.actual').waitFor();
  await page.keyboard.press('Escape');
  await cards.first().locator('.gallery-open:focus').waitFor();
  for (const card of await cards.all()) await card.locator('input[type=checkbox]').check();
  await button('비교하기').click();
  const panels = page.locator('dialog[aria-label="이미지 비교"] .gallery-panel');
  await panels.nth(1).locator('img').waitFor();
  assert.equal(await panels.count(), 2);
  if (process.env.STUDIO_SMOKE_CAPTURE)
    await page.screenshot({ path: resolve('.data/comparison.png') });
  await panels
    .first()
    .getByRole('button', { name: /보고서 열기/ })
    .click();
  const results = page.getByRole('region', { name: '제출한 결과물' });
  const image = results.locator('.report-image img').first();
  await image.scrollIntoViewIfNeeded();
  assert.equal(
    await image.evaluate(async (el) => {
      if (!(el instanceof HTMLImageElement)) return 0;
      await el.decode();
      return el.naturalWidth;
    }),
    1,
  );
  await image.click();
  await page.locator('.report-focus img').waitFor();
  await button('미리보기 닫기').click();
  assert.equal(await results.locator('.report-excerpt').innerText(), draft);
  await button('원문 읽기').click();
  assert.equal(await page.locator('.report-focus pre').innerText(), draft);
  await button('미리보기 닫기').click();
  const link = results.getByRole('region', { name: '테스트 주소' });
  assert.equal(await link.locator('.report-path').innerText(), url);
  assert.ok(await link.getByRole('button', { name: '브라우저로 열기' }).isEnabled());

  const roleId = await action('role', { name: '편집자', description: '초안 검토', canWrite: true });
  const editor = (await state()).projects[0].roles.find((r) => r.id === roleId)!;
  assert.notEqual(editor.folder.root, developer.folder.root);
  const filename = '전달본.md';
  const target = join(editor.folder.root, filename);
  await page.locator('details.transfer summary').click();
  const transfer = page.locator('details.transfer form');
  await transfer.locator('select').first().selectOption({ label: 'draft.md' });
  await transfer.locator('select').last().selectOption(roleId);
  await transfer.locator('[name=filename]').fill(filename);
  await button('인계 검토 요청').click();
  await button('반영 승인').waitFor();
  const reviewId = (await state()).tasks.find((t) => t.handoff?.sourceId === id)!.id;
  const review = await taskDone(reviewId);
  assert.equal(review.handoff!.status, 'agreed', review.runs.at(-1)!.report);
  assert.deepEqual(await readdir(editor.folder.root), []);
  await button('반영 승인').click();
  await page.locator('.submitted-files strong').filter({ hasText: '반영 완료' }).waitFor();
  assert.equal((await state()).tasks.find((t) => t.id === reviewId)!.handoff!.status, 'merged');
  assert.equal(await readFile(target, 'utf8'), draft);
  assert.deepEqual(await readdir(project), []);
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 대화 모델 선택과 유지, 자동 배정과 보고, 이미지 확대·비교와 보고서 이동, 문서·링크, 인계 동의와 승인 후 반영',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
