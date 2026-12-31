// End-to-end desktop checks with isolated storage and a fixture CLI. This test
// never loads the developer's projects or sends a request to an AI provider.
import { execFileSync } from 'node:child_process';
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, mkdir, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = await mkdtemp(join(tmpdir(), 'studio-electron-'));
const path = join(root, 'project');
const fake = join(root, 'mock.mjs');
const require = createRequire(import.meta.url);
const packaged = process.argv[2];
let app: import('playwright-core').ElectronApplication | undefined;
try {
  await mkdir(path);
  await writeFile(
    fake,
    `
    const args=process.argv.slice(2);
    if(args[0]==='--version')console.log('codex-cli 0.0.1');
    else if(args[0]==='login')console.log('Logged in using ChatGPT');
    else if(args[0]==='exec'){
      let prompt='';for await(const chunk of process.stdin) prompt+=chunk;
      const emit=o=>console.log(JSON.stringify(o));
      emit({type:'turn.started'});
      await new Promise(done=>setTimeout(done,400));
      const development=prompt.includes('워크트리별편집담당');
      const ids=development?['planner','developer']:['planner','qa_reviewer'];
      if(args.includes('workspace-write')){
        const {writeFile}=await import('node:fs/promises');
        const {join}=await import('node:path');
        await writeFile(join(args[args.indexOf('--cd')+1],'score.mjs'),'export const bonus = 2;\\n');
      }
      const text=prompt.includes('"verdict":')?JSON.stringify({verdict:'pass',summary:'점수만 변경되었습니다.'}):prompt.includes('"ids":') ? JSON.stringify({ids,reason:'검토 관점'}) :
        prompt.includes('"jobs":') ? JSON.stringify({decision:'다른 기준',jobs:ids.map(id=>({id,title:'검토 '+id,request:'각자 판단'}))}) :
        prompt.includes('디렉터에게 보낼 종합보고')?'테스트용 종합보고서':'의견 검토';
      emit({type:'item.completed',item:{type:'agent_message',text,phase:'final_answer'}});
      emit({type:'turn.completed',usage:{input_tokens:1,output_tokens:2}});
    }
  `,
  );
  app = await _electron.launch({
    executablePath: packaged ? resolve(packaged) : require('electron'),
    args: packaged ? [] : [resolve('.')],
    timeout: 15000,
    env: {
      ...process.env,
      STUDIO_DATA: join(root, 'db'),
      STUDIO_IMPORT: '',
      CODEX_BIN: fake,
      CLAUDE_BIN: join(root, 'absent'),
    },
  });
  const p = await app.firstWindow({ timeout: 14000 });
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(6200);
  const btn = (name: string) => p.getByRole('button', { name, exact: true });
  const dialog = p.locator('dialog');
  const submit = () => dialog.locator('button.primary').click();
  const nav = async (name: string) => {
    const primary = p.locator('nav').getByRole('button', { name, exact: true });
    if (await primary.count()) return primary.click();
    await btn('더보기').click();
    await dialog.getByRole('button', { name, exact: true }).click();
  };
  const close = () => p.keyboard.press('Escape');
  const newMission = async () => {
    await nav('총괄 현황');
    await p
      .locator('.header-actions')
      .getByRole('button', { name: '총괄에게 맡기기', exact: true })
      .click();
    await dialog.locator('textarea').waitFor();
  };
  const state = () => p.evaluate(() => window.studio.request({ action: 'state' }));
  await p.bringToFront();
  await p.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
  await btn('프로젝트 등록').click();
  await dialog.locator('[name=path]').fill(path);
  const roster = dialog.getByRole('checkbox', { name: '기존 직군 불러오기' });
  assert(await roster.isChecked());
  await roster.uncheck();
  assert(!(await roster.isChecked()));
  await submit();
  await p
    .locator('.campus-desk')
    .first()
    .waitFor()
    .catch(async (error) => {
      console.error('초기 등록 화면', await p.locator('body').innerText(), errors);
      throw error;
    });
  assert.equal(await p.locator('.campus-desk').count(), 12);
  const officeMenu = async (name: string) => {
    await btn('사무실 설정').click();
    await btn(name).click();
  };
  const avatar = p.locator('.campus-me');
  const x = await avatar.evaluate((el) => el.style.left);
  // Cold packaged launches can take longer than a fixed sleep to draw the first frame.
  await p.bringToFront();
  await p.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))),
  );
  await p.keyboard.down('d');
  try {
    await p.waitForFunction(
      (start) => document.querySelector<HTMLElement>('.campus-me')?.style.left !== start,
      x,
    );
    assert.notEqual(x, await avatar.evaluate((el) => el.style.left));
  } finally {
    await p.keyboard.up('d');
  }
  await btn('팀원 4').click();
  await p.locator('.team-search input').fill('총괄');
  await btn('총괄 프로듀서에게 이동').click();
  await p.locator('.station-links').waitFor();
  assert.equal(await p.getByRole('button', { name: /업무 맡기기/ }).count(), 0);
  await p.keyboard.press('e');
  await p.locator('.direct-chat textarea').fill('이어서 작성할 메시지');
  await btn('대화 닫기').click();
  await p.locator('.station-links').getByRole('button', { name: '대화', exact: true }).click();
  assert.equal(await p.locator('.direct-chat textarea').inputValue(), '이어서 작성할 메시지');
  await btn('대화 닫기').click();
  await p.waitForFunction(
    async () => (await window.studio.request({ action: 'state' })).connection.connected,
    null,
    { timeout: 5000 },
  );
  assert.equal((await state()).connection.version, 'codex-cli 0.0.1');
  const old = (await state()).projects[0];
  assert.equal(old.roles.length, 4);
  await btn('확대').click();
  await btn('내 위치로').click();
  await p.locator('.campus-lift').click();
  await dialog.getByText('구름 승강기').waitFor();
  await close();
  await officeMenu('층 추가');
  await dialog.locator('input').fill('테스트 층');
  await submit();
  await p.locator('.plaza .campus-desk.vacant').nth(3).click();
  await btn('이 자리에 새 직원 등록').click();
  await btn('무작위').click();
  await dialog.locator('[name=name]').fill('테스트 연구원');
  await dialog.locator('[name=description]').fill('테스트 정리');
  await submit();
  await btn('캐릭터 꾸미기').click();
  const next = (await state()).projects[0];
  assert.equal(next.floors[1].seats[3], next.roles[4].id);
  assert(!old.roles.some((r) => r.look.color === next.roles[4].look.color));
  await btn('토끼').click();
  await dialog.locator('.ais-look-colors button').first().click();
  await btn('캐릭터 저장').click();
  await btn('캐릭터 꾸미기').waitFor();
  assert.equal((await state()).projects[0].roles[4].look.animal, 'rabbit');
  await close();
  await officeMenu('자리 배치');
  await dialog.locator('select').first().selectOption('producer');
  await dialog.locator('.desks-mini button').nth(3).click();
  await btn('자리 맞바꾸기').click();
  await dialog.waitFor({ state: 'hidden' });
  const moved = (await state()).projects[0];
  assert.equal(moved.floors[1].seats[3], 'producer');
  assert.equal(moved.floors[0].seats[0], next.roles[4].id);
  await newMission();
  await dialog.locator('textarea').fill('테스트 진행');
  await dialog.locator('[name=limit]').selectOption('2');
  await submit();
  await btn('지금 점검').click();
  await btn('회의실 입장').click();
  await p.locator('.chat-managed').waitFor();
  assert.equal(await p.locator('.meet-plate').count(), 3);
  await p.locator('.chat-mission').click();
  await p.locator('.report-letter').waitFor({ timeout: 20000 });
  const completed = await state();
  assert.equal(completed.missions[0].status, 'review');
  assert(completed.missions[0].checks.length >= 2);
  assert.equal(completed.rooms[0].messages.length, 7);
  assert.equal(completed.tasks.filter((t) => t.status === 'submitted').length, 2);
  await p.locator('.report-letter').click();
  await dialog.getByText('테스트용 종합보고서', { exact: true }).waitFor();
  await btn('보고서 채택').click();
  await dialog.locator('.accepted').waitFor();
  await close();
  await nav('우리 사무실');
  await p.locator('.ais-meeting').click();
  await p.locator('.meet-plate').first().click();
  await p.locator('.chat-line.is-jump').waitFor();
  await nav('직원 명부');
  await p.locator('.employee').first().click();
  await dialog.locator('.agent-fields summary').click();
  await dialog.locator('input[name=model]').fill('fixture-model');
  await dialog.locator('select[name=effort]').selectOption('high');
  await btn('설정 저장').click();
  await btn('설정 저장').waitFor({ state: 'hidden' });
  assert.equal((await state()).projects[0].roles[0].model, 'fixture-model');
  await dialog.locator('input[name=provider][value=claude]').check();
  await btn('설정 저장').click();
  await btn('설정 저장').waitFor({ state: 'hidden' });
  const switched = (await state()).projects[0].roles[0];
  assert.equal(switched.effort, '');
  assert.equal(switched.provider, 'claude');
  await dialog.locator('input[name=provider][value=codex]').check();
  await btn('설정 저장').click();
  await btn('설정 저장').waitFor({ state: 'hidden' });
  await dialog.getByRole('button', { name: '대화', exact: true }).click();
  const direct = p.locator('.direct-chat');
  const draft = '직접 지시 초안';
  await direct.getByLabel('메시지', { exact: true }).fill(draft);
  assert.equal(await direct.getByRole('button', { name: /업무로 맡기기/ }).count(), 0);
  await btn('대화 닫기').click();
  await btn('바로 대화 · 총괄 프로듀서').click();
  assert.equal(await direct.getByLabel('메시지', { exact: true }).inputValue(), draft);
  await btn('대화 닫기').click();
  assert.equal((await state()).missions.length, completed.missions.length);
  await newMission();
  await dialog.locator('textarea').fill(draft);
  await submit();
  await btn('전체 중지').click();
  await btn('다시 맡기기').waitFor();
  assert.equal((await state()).missions[0].status, 'cancelled');
  for (const menu of [
    '업무 관리',
    '보고함',
    '조사 자료',
    '운영비',
    '프로젝트 폴더',
    '설정',
    '총괄 현황',
    '우리 사무실',
  ]) {
    await nav(menu);
    if (menu === '우리 사무실') await p.locator('.campus-track canvas').waitFor();
    else await p.locator('.title h1').filter({ hasText: menu }).waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      menu,
    );
  }
  const dev = join(root, '보너스 점수판');
  await mkdir(dev);
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@localhost',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd: dev, encoding: 'utf8' },
    ).trim();
  git('init', '-qb', 'main');
  const score = join(dev, 'score.mjs');
  await writeFile(score, 'export const bonus = 1;\n');
  git('add', 'score.mjs');
  git('commit', '-qm', 'init');
  const head = git('rev-parse', 'HEAD');
  await p.locator('.hud-group button').first().click();
  await btn('프로젝트 등록').click();
  await dialog.locator('[name=path]').fill(dev);
  await submit();
  await dialog.waitFor({ state: 'hidden' });
  await newMission();
  assert.equal(await btn('개발 및 QA').getAttribute('aria-pressed'), 'true');
  await dialog.locator('textarea').fill('보너스 점수를 1에서 2로 올려 주세요');
  await submit();
  await btn('변경 승인').waitFor({ timeout: 30000 });
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(await readFile(score, 'utf8'), 'export const bonus = 1;\n');
  assert((await p.locator('.delivery-preview').innerText()).includes('bonus = 2'));
  if (process.env.STUDIO_SMOKE_CAPTURE) {
    await p.locator('.toast').waitFor({ state: 'hidden' });
    await p.locator('.delivery').scrollIntoViewIfNeeded();
    await p.locator('.delivery').screenshot({ path: resolve('.data/approval.png') });
  }
  await btn('변경 승인').click();
  await dialog.getByText('취소', { exact: true }).click();
  assert.equal(git('rev-parse', 'HEAD'), head);
  await btn('변경 승인').click();
  await btn('승인하고 반영').click();
  await p
    .locator('.delivery-workspaces summary')
    .filter({ hasText: '정리 완료' })
    .waitFor({ timeout: 14000 });
  const finished = (await state()).missions.find((m) => m.release === 'merged' && m.cleaned);
  assert.ok(finished?.merged?.commit);
  assert.equal(git('rev-parse', 'HEAD'), finished.merged.commit);
  assert.notEqual(git('rev-parse', 'HEAD'), head);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(await readFile(score, 'utf8'), 'export const bonus = 2;\n');
  assert.deepEqual(errors, []);
  console.log(
    'Electron 통과 · 직원 등록, 외형, 층, 맞교환, 총괄·회의·종합보고, 채택, 프로필과 공유층 대화 초안 유지, 미션 취소, 화면 전환, 직원 검색, Git QA 승인 및 병합',
  );
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
