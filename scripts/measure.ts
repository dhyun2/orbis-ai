// Local Electron lab. Each build gets a fresh profile and the same empty
// project. No AI requests, project reads or writes outside that fixture.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const runs = Number(process.env.STUDIO_SAMPLES ?? 5);
assert(Number.isInteger(runs) && runs >= 1 && runs <= 50, 'STUDIO_SAMPLES는 1부터 50까지입니다.');
const instrumentation = await readFile(
  resolve('node_modules/web-vitals/dist/web-vitals.iife.js'),
  'utf8',
);
const keys = ['FCP', 'LCP', 'INP', 'CLS', 'TTFB', 'floor'] as const;
type Sample = Partial<Record<(typeof keys)[number], number>>;
declare global {
  interface Window {
    observed: Sample;
  }
}
function median(values: number[]) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}

async function profile(target: string) {
  const root = await mkdtemp(join(tmpdir(), 'orbis-lab-'));
  let app: import('playwright-core').ElectronApplication | undefined;
  try {
    const path = join(root, 'example');
    await mkdir(path);
    app = await _electron.launch({
      executablePath: createRequire(import.meta.url)('electron'),
      args: [resolve(target)],
      env: {
        ...process.env,
        STUDIO_DATA: join(root, 'data'),
        STUDIO_IMPORT: '',
        CODEX_HOME: join(root, 'home'),
        CODEX_BIN: join(root, 'absent'),
        CLAUDE_BIN: join(root, 'absent'),
      },
    });
    const page = await app.firstWindow({ timeout: 15000 });
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await page.bringToFront();
    await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus());
    await button('프로젝트 등록').click();
    await page.locator('dialog [name=path]').fill(path);
    await page.locator('dialog button.primary').click();
    await button('개발 대화').waitFor();
    await page.addInitScript({
      content:
        instrumentation +
        `
    window.observed={};
    for (const key of ['CLS','FCP','INP','LCP','TTFB']){
      webVitals['on'+key](({name,value})=>window.observed[name]=value,{reportAllChanges:true,durationThreshold:16});
    }
    function floor(){
      const canvas=document.querySelector('.plaza .campus-track canvas');
      if(!canvas||!canvas.clientWidth){requestAnimationFrame(floor);return}
      requestAnimationFrame(()=>window.observed.floor=performance.now());
    }
    requestAnimationFrame(floor);
  `,
    });
    const samples: Sample[] = [];
    for (let iteration = 0; iteration < runs; iteration++) {
      await page.reload();
      await page.waitForFunction(() => !!window.observed.floor);
      await page.waitForTimeout(300);
      await button('개발 대화').click();
      await button('대화 닫기').click();
      await button('더보기').click();
      await page.locator('dialog').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('dialog').waitFor({ state: 'hidden' });
      // Let Chromium deliver event timing and buffered layout changes.
      await page.waitForTimeout(500);
      const sample = await page.evaluate(() => window.observed);
      assert(sample.FCP && sample.floor, '측정에 실패했습니다. 창을 화면에 유지하세요.');
      samples.push(sample);
    }
    // Check the actual app's private metrics store separately from our observer.
    if (resolve(target) === resolve('.')) {
      await button('더보기').click();
      await page.locator('dialog').getByRole('button', { name: '설정', exact: true }).click();
      await page.locator('.vitals summary').click();
      assert.match(await page.locator('.vitals dl').innerText(), /FCP\s+\d+ ms/);
    }
    assert.deepEqual(errors, []);
    const p50 = Object.fromEntries(
      keys.map((k) => [k, median(samples.flatMap((row) => row[k] ?? []))]),
    );
    console.log(JSON.stringify({ target, runs, p50, samples }));
  } finally {
    await app?.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}
for (const target of process.argv.length > 2 ? process.argv.slice(2) : ['.']) await profile(target);
