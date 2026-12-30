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

let app;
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
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const request = async (data) => {
    const result = await page.evaluate((d) => window.studio.request(d), data);
    assert.ok(!result.error, result.error);
    return result;
  };
  const state = () => request({ action: 'state' });
  await page.bringToFront();
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await button('프로젝트 등록').click();
  await page.locator('dialog [name=path]').fill(project);
  await page.locator('dialog button.primary').click();
  await button('개발 대화').waitFor();
  async function waitForState(read, ready) {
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
  const action = async (action, data) => (await request({ projectId, action, ...data })).id;
  const taskDone = async (id) => {
    const task = await waitForState(
      (s) => s.tasks.find((t) => t.id === id),
      (t) => t && !['queued', 'running'].includes(t.status),
    );
    assert.equal(task.status, 'review', task.runs.at(-1).error);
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
  assert.equal(snapshot.rooms[0].messages.at(-1).model, model);
  assert.equal(snapshot.rooms[0].models.developer.model, model);
  const developer = snapshot.projects[0].roles.find((r) => r.id === 'developer');
  assert.equal(developer.model, '');
  await button('업무로 맡기기').click();
  const form = page.locator('dialog .delegate-form');
  const title = '초안과 시안 제작';
  assert.equal(await form.locator('[name=roleId]').inputValue(), 'developer');
  await form.locator('[name=title]').fill(title);
  await form.locator('[name=request]').fill('작업본과 미리보기, 실행 주소를 제출해 줘.');
  await form.locator('[name=write]').check();
  await form.locator('button.primary').click();
  await page.locator('dialog .record h2').filter({ hasText: title }).waitFor();
  const { id } = (await state()).tasks.find((t) => t.title === title);
  const task = await taskDone(id);
  const run = task.runs.at(-1);
  assert.equal(task.roleId, 'developer');
  assert.equal(task.desk, true);
  assert.equal(run.write, true);
  await button('닫기').click();
  await button('대화 닫기').click();
  assert.deepEqual(
    run.items.map((i) => i.type),
    ['image', 'file', 'link'],
  );
  assert.equal(await readFile(join(developer.folder.root, 'draft.md'), 'utf8'), draft);
  assert.deepEqual(await readdir(project), []);
  await button('보고함').click();
  await page.locator('.task-row').filter({ hasText: title }).click();
  const results = page.getByRole('region', { name: '제출한 결과물' });
  const image = results.locator('.report-image img');
  await image.scrollIntoViewIfNeeded();
  assert.equal(
    await image.evaluate(async (el) => {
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
  const editor = (await state()).projects[0].roles.find((r) => r.id === roleId);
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
  const reviewId = (await state()).tasks.find((t) => t.handoff?.sourceId === id).id;
  const review = await taskDone(reviewId);
  assert.equal(review.handoff.status, 'agreed', review.runs.at(-1).report);
  assert.deepEqual(await readdir(editor.folder.root), []);
  await button('반영 승인').click();
  await page.locator('.submitted-files strong').filter({ hasText: '반영 완료' }).waitFor();
  assert.equal((await state()).tasks.find((t) => t.id === reviewId).handoff.status, 'merged');
  assert.equal(await readFile(target, 'utf8'), draft);
  assert.deepEqual(await readdir(project), []);
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 대화 모델 선택과 유지, 개인 업무, 이미지·문서·링크 보고서, 인계 동의와 승인 후 반영',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
