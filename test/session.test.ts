import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeState, type Entry, type Snapshot } from '@studio/contracts';
import { createSession, projectRows, type StatePort } from '../apps/renderer/store.ts';

function snapshot(generation: number, delta = false, entries: Entry[] = []): Snapshot {
  return {
    generation,
    delta,
    connection: { connected: true },
    claude: { connected: false },
    models: [{ id: 'local', name: '기본' }],
    projects: [],
    tasks: [],
    rooms: [],
    missions: [],
    entries,
  };
}

function deferredPort() {
  const reads: (PromiseWithResolvers<Snapshot | null> & { since: number })[] = [];
  const listeners = new Set<(generation: number) => void>();
  const port: StatePort = {
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read(since) {
      const pending = Promise.withResolvers<Snapshot | null>();
      reads.push({ ...pending, since });
      return pending.promise;
    },
  };
  return {
    port,
    reads,
    listeners,
    notify(generation: number) {
      for (const listener of listeners) listener(generation);
    },
    async respond(index: number, result: Snapshot | null) {
      const read = reads[index];
      assert.ok(read, '대기 중인 조회가 있어야 합니다.');
      read.resolve(result);
      await read.promise;
    },
  };
}

test('조회 중에 알림이 몰리면 가장 최근 세대까지 한 번에 따라잡는다', async (t) => {
  const session = createSession();
  const mock = deferredPort();
  t.after(session.connect(mock.port));
  const generations: number[] = [];
  t.after(session.state.subscribe(() => generations.push(session.generation())));
  for (const revision of [2, 5, 3, 5]) mock.notify(revision);
  assert.deepEqual(
    mock.reads.map((r) => r.since),
    [-1],
  );
  await mock.respond(0, snapshot(1));
  assert.deepEqual(
    mock.reads.map((r) => r.since),
    [-1, 1],
  );
  mock.notify(7);
  await mock.respond(1, snapshot(7, true));
  mock.notify(6);
  mock.notify(7);
  assert.deepEqual(
    mock.reads.map((r) => r.since),
    [-1, 1],
  );
  assert.deepEqual(generations, [1, 7]);
});

test('먼저 도착한 최신 명령 결과를 늦은 조회나 중복 명령으로 덮어쓰지 않는다', async (t) => {
  const session = createSession();
  const mock = deferredPort();
  t.after(session.connect(mock.port));
  await mock.respond(0, snapshot(1));
  mock.notify(2);
  session.accept(snapshot(4, true));
  const accepted = session.state.getState();
  assert.equal(accepted.snapshot?.generation, 4);
  session.accept(snapshot(3));
  session.accept(snapshot(4));
  await mock.respond(1, snapshot(2, true));
  assert.equal(session.state.getState(), accepted);
  mock.notify(5);
  assert.deepEqual(
    mock.reads.map((r) => r.since),
    [-1, 1, 4],
  );
  await mock.respond(2, snapshot(5, true));
  assert.equal(session.generation(), 5);
});

test('연결을 끊으면 대기하던 조회의 성공과 실패 모두 새 세션에 영향을 주지 않는다', async (t) => {
  const session = createSession();
  const mock = deferredPort();
  const first = session.connect(mock.port);
  first();
  assert.equal(mock.listeners.size, 0);
  mock.notify(9);
  assert.equal(mock.reads.length, 1);
  const second = session.connect(mock.port);
  second();
  t.after(session.connect(mock.port));
  await mock.respond(2, snapshot(2));
  const current = session.state.getState();
  assert.equal(current.snapshot?.generation, 2);
  await mock.respond(0, snapshot(10));
  mock.reads[1].reject(new Error('세션 만료'));
  await assert.rejects(mock.reads[1].promise, /세션 만료/);
  assert.equal(session.state.getState(), current);
  assert.equal(mock.listeners.size, 1);
});

test('다른 프로젝트의 변경은 현재 프로젝트 목록과 연결 정보의 참조를 유지한다', () => {
  const game: Entry = {
    id: 'a',
    projectId: 'game',
    type: 'expense',
    note: '그림',
    date: '2026-01-01',
    amount: 100,
  };
  const book: Entry = { ...game, id: 'b', projectId: 'book', note: '교정' };
  const initial = snapshot(1, false, [game, book]);
  const selectGame = projectRows<Entry>();
  const selectBook = projectRows<Entry>();
  const gameRows = selectGame(initial.entries, game.projectId);
  const bookRows = selectBook(initial.entries, book.projectId);
  assert.deepEqual(gameRows, [game]);
  assert.deepEqual(bookRows, [book]);

  const updated = { ...book, amount: 200 };
  const next = mergeState(initial, snapshot(2, true, [updated]));
  assert.notEqual(next.entries, initial.entries);
  assert.equal(next.entries[0], game);
  for (const key of [
    'connection',
    'claude',
    'models',
    'projects',
    'tasks',
    'rooms',
    'missions',
  ] as const) {
    assert.equal(next[key], initial[key], key);
  }
  assert.equal(selectGame(next.entries, game.projectId), gameRows);
  const newBookRows = selectBook(next.entries, book.projectId);
  assert.notEqual(newBookRows, bookRows);
  assert.deepEqual(newBookRows, [updated]);
  assert.deepEqual(bookRows, [book]);

  const removed = mergeState(next, snapshot(3, true, [{ ...updated, void: true }]));
  assert.equal(selectGame(removed.entries, game.projectId), gameRows);
  assert.deepEqual(selectBook(removed.entries, book.projectId), []);
  assert.deepEqual(selectGame(removed.entries, book.projectId), []);
});
