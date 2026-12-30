import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, realpath, writeFile, readFile, mkdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { violations } from '../scripts/layers.ts';
import {
  gameOwner,
  unityRoot,
  scopeList,
  tree,
  preview,
  bind,
  validateScope,
  runScoped,
} from '@studio/workspace';
async function project(t: test.TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'scope-run-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'play'));
  await mkdir(join(root, 'art'));
  await writeFile(join(root, 'play/item.md'), 'v1');
  await writeFile(join(root, '.env'), 'private');
  const p = {
    path: root,
    roles: [
      { id: 'dev', name: '기획', canWrite: true },
      { id: 'art', name: '아트', canWrite: true },
    ],
    custom: [],
  };
  bind(p, 'play', 'dev');
  bind(p, 'art', 'art');
  return p;
}
test('UI, 역할 어댑터와 계약 패키지의 상위 참조 차단', () => {
  for (const code of [
    'import {Studio} from "@studio/engine"',
    'import("../engine/index.mjs")',
    'require("node:fs")',
    'export * from "@studio/agents"',
    'import(name)',
  ]) {
    assert.ok(violations('renderer', 'test.mjs', code).length, code);
  }
  assert.equal(violations('engine', 'test.mjs', 'import x from "@studio/agents"').length, 0);
  assert.ok(violations('agents', 'test.mjs', 'import x from "@studio/engine"').length);
  assert.ok(violations('contracts', 'test.mjs', 'import "electron"').length);
});
test('소속 경로와 메타, 통합 경계를 구분한다', () => {
  assert.equal(gameOwner('Unity/Assets/Game/Design.meta'), 'design');
  assert.equal(gameOwner('Unity/Assets/Game/DesignX/File.cs'), 'integration');
  assert.equal(gameOwner('Unity/Assets/Game/Gameplay/Combat/Battle.cs'), 'gameplay');
  assert.equal(gameOwner('tools/check_cloud_book.py'), 'integration');
  assert.equal(gameOwner('marketing/index.html'), 'marketing');
});
test('폴더 지연 조회, 타 직원과 링크, 상위 경로, 숨김 파일 차단', async (t) => {
  const p = await project(t);
  await symlink(join(p.path, 'art'), join(p.path, 'external'), 'junction');
  const root = await tree(p);
  assert.equal(root.entries.length, 2);
  assert.equal(root.entries[0].label, '아트');
  assert.throws(() => validateScope(p, p.roles[1], 'play'));
  assert.throws(() => validateScope(p, p.roles[0], ''));
  await assert.rejects(tree(p, 'external'));
  await assert.rejects(tree(p, '..'));
  await assert.rejects(preview(p, '.env'));
  await assert.rejects(preview(p, 'play/../.env'));
  assert.equal((await preview(p, 'play/item.md')).text, 'v1');
});
test('담당 직원만 사본에서 수정하고 검증된 변경만 원본으로 전달한다', async (t) => {
  const p = await project(t);
  const opts = { prompt: 'change', write: true };
  const result = await runScoped(
    p,
    p.roles[0],
    'play',
    async ({ cwd }) => {
      assert.notEqual(cwd, p.path);
      await writeFile(join(cwd, 'item.md'), 'v2');
      await writeFile(join(cwd, 'new.md'), 'new');
      return { report: '완료' };
    },
    opts,
  );
  assert.match(result.report, /2개/);
  const file = join(p.path, 'play/item.md');
  assert.equal(await readFile(file, 'utf8'), 'v2');
  await assert.rejects(
    runScoped(
      p,
      p.roles[0],
      'play',
      async ({ cwd }) => {
        await writeFile(join(cwd, 'item.md'), 'v3');
        await symlink(file, join(cwd, 'link'));
        return { report: '오류' };
      },
      opts,
    ),
  );
  assert.equal(await readFile(file, 'utf8'), 'v2');
  await assert.rejects(
    runScoped(
      p,
      p.roles[0],
      'play',
      async ({ cwd }) => {
        await writeFile(join(cwd, 'item.md'), 'v4');
        await writeFile(file, 'other');
        return { report: '충돌' };
      },
      opts,
    ),
  );
  assert.equal(await readFile(file, 'utf8'), 'other');
});

test('원본에 실재하는 단일 Unity 프로젝트만 직군과 연결합니다', async (t) => {
  const { path } = await project(t);
  const p = { path, roles: [], custom: [], unityRoot: '' };
  await mkdir(join(path, 'tools'));
  for (const name of ['roles.py', 'studio.py']) await writeFile(join(path, 'tools', name), '');
  const setUp = async (name: string) => {
    const root = 'Unity/Assets/' + name;
    for (const child of ['Design', 'Gameplay', 'Story', 'Editor', 'Resources/Ledger'])
      await mkdir(join(path, root, child), { recursive: true });
    await writeFile(join(path, root, 'Contracts.cs'), '');
    return root;
  };
  assert.equal(unityRoot(p), '');
  const root = await setUp('Space + Sea');
  await symlink(join(path, root), join(path, 'Unity/Assets/Alias'), 'junction');
  const fake = await setUp('NotReady');
  await rm(join(path, fake, 'Gameplay'), { recursive: true });
  await symlink(join(path, root, 'Gameplay'), join(path, fake, 'Gameplay'), 'junction');
  p.unityRoot = unityRoot(p);
  assert.equal(p.unityRoot, root);
  const areas = scopeList(p);
  assert(areas.some((a) => a.path === root + '/Story' && a.ids.includes('story_writer')));
  assert(areas.some((a) => a.path === root + '/Editor' && a.ids.includes('integrator')));
  assert(!areas.some((a) => a.path.startsWith(fake)));
  assert.equal(gameOwner(root + '/Resources/heading.ttf.meta', p.unityRoot), 'design');
  assert.equal(gameOwner(root + '/Gameplay.meta', p.unityRoot), 'gameplay');
  assert.equal(gameOwner(fake + '/Design/File.cs', p.unityRoot), 'integration');
  assert.equal(gameOwner(root + '2/Design/File.cs', p.unityRoot), 'integration');
  const folder = await tree(p, root);
  assert(folder.entries.find((e) => e.name === 'Resources')?.mixed);
  assert.deepEqual(folder.entries.find((e) => e.name === 'Gameplay')?.owners, ['unity_engineer']);
  await setUp('Game');
  p.unityRoot = unityRoot(p);
  assert.equal(p.unityRoot, '');
  assert.equal(gameOwner('Unity/Assets/Game/Gameplay/Test.cs', p.unityRoot), 'integration');
  assert(!scopeList(p).some((a) => a.path.startsWith('Unity/Assets/')));
});
