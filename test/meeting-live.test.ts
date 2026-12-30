import assert from 'node:assert/strict';
import test from 'node:test';
import { activeAgents } from '../apps/renderer/live-agents.ts';
import type { Message, Project, Role, Room, Task } from '@studio/contracts';
import { currentDiscussion, liveMeetings } from '../apps/renderer/meetings.ts';
import { companyActivity, tenantFloor } from '../apps/renderer/tenants.ts';

const opened = '2026-01-01T09:00:00Z';
const later = '2026-01-01T10:00:00Z';

function line(id: string, roleId: string, fields: Partial<Message> = {}): Message {
  return { id, roleId, name: roleId, text: id, time: opened, mode: 'discussion', ...fields };
}

function room(id: string, fields: Partial<Room> = {}): Room {
  return {
    id,
    projectId: 'game',
    title: id,
    roleIds: ['planner', 'editor'],
    messages: [line(id, 'director')],
    status: 'running',
    activeRoleId: 'planner',
    pendingRoleIds: ['editor'],
    progress: '',
    updated: opened,
    ...fields,
  };
}

function company(id: string): Project {
  const roles = ['planner', 'editor'].map((roleId): Role => ({
    id: roleId,
    name: id + '-' + roleId,
    description: '',
    canWrite: false,
    look: { animal: 'cat', outfit: 'shirt', color: 'blue' },
    folder: { root: '/' + id + '/' + roleId, scope: '' },
    provider: 'codex',
    model: '',
    effort: '',
    reportSpec: '',
    developmentArea: '',
  }));
  return {
    id,
    name: id,
    path: '/' + id,
    roles,
    created: opened,
    guard: '',
    git: false,
    game: false,
    areas: [],
    floors: [{ id: 'first', name: '1층', seats: roles.map((r) => r.id), wings: [], rooms: [] }],
  };
}

test('독립 의견과 토론을 구분하고 마지막 질문 뒤의 답변만 보여 준다', () => {
  const moderator = line('반례는?', 'producer', { moderator: true });
  const answer = line('검토 의견', 'editor');
  const meeting = room('기획 회의', {
    managed: true,
    roleIds: ['producer', 'planner', 'editor'],
    pendingRoleIds: [],
    messages: [
      line('첫 질문', 'director', { mode: 'independent' }),
      line('독립 의견', 'planner', { mode: 'independent' }),
      moderator,
      answer,
    ],
  });
  assert.deepEqual(currentDiscussion(meeting), {
    question: moderator,
    replies: [answer],
    speaker: 'planner',
  });
  meeting.messages.push(line('업무 배정', 'producer', { mode: 'dispatch' }));
  assert.deepEqual(currentDiscussion(meeting).replies, [answer]);

  const followUp = line('다음 질문', 'director');
  meeting.messages.push(followUp);
  meeting.status = 'queued';
  assert.deepEqual(currentDiscussion(meeting), { question: followUp, replies: [], speaker: '' });
});

test('대기, 종료, 실패, 중지 상태에서 지난 발언자가 남지 않는다', () => {
  const projects = [company('game')];
  const tenants = tenantFloor(projects, 0, 'game');
  for (const status of ['queued', 'idle', 'failed', 'cancelled'] as const) {
    const previous = room('최근 회의', { status, activeRoleId: 'planner', managed: true });
    assert.equal(currentDiscussion(previous).speaker, '');
    const activity = companyActivity({ projects, rooms: [previous], missions: [], tasks: [] }, tenants);
    const visible = activity.get('game')?.meeting;
    if (status === 'queued') assert.equal(visible?.speaker, '');
    else assert.equal(visible, undefined);
  }
});

test('회의실에는 같은 회사의 진행 중인 다인 회의만 표시한다', () => {
  const rooms = [
    room('다른 회사', { projectId: 'studio' }),
    room('개인 대화', { roleIds: ['planner'], pendingRoleIds: [] }),
    room('업무 배정 후', { managed: true, status: 'idle', activeRoleId: '', pendingRoleIds: [] }),
    room('회의 대기', { status: 'queued', activeRoleId: '', pendingRoleIds: ['editor'] }),
    room('토론'),
  ];
  for (const pin of ['다른 회사', '개인 대화', '업무 배정 후', '삭제된 방']) {
    assert.deepEqual(
      liveMeetings(rooms, 'game', pin).map((r) => r.id),
      ['토론', '회의 대기'],
    );
  }
});

test('고정한 회의가 우선이며 발언 진행 시간 때문에 회의 순서가 바뀌지 않는다', () => {
  const rooms = [
    room('b', { updated: later }),
    room('대기', { status: 'queued', activeRoleId: '', managed: true }),
    room('총괄', { managed: true }),
    room('a'),
    room('새 회의', { messages: [line('질문', 'director', { time: later })], updated: later }),
  ];
  const initialOrder = rooms.map((r) => r.id);
  const ids = (pin?: string) => liveMeetings(rooms, 'game', pin).map((r) => r.id);
  assert.deepEqual(ids(), ['총괄', '새 회의', 'a', 'b', '대기']);
  assert.deepEqual(ids('대기'), ['대기', '총괄', '새 회의', 'a', 'b']);
  assert.deepEqual(
    rooms.map((r) => r.id),
    initialOrder,
  );
});

test('직원 ID가 같은 두 회사의 참석자, 발언 순서와 고정 회의를 따로 표시한다', () => {
  const projects = [company('game'), company('novel')];
  const tenants = tenantFloor(projects, 0, 'game');
  const rooms = [
    room('게임 회의'),
    room('소설 회의', { projectId: 'novel', activeRoleId: 'editor', pendingRoleIds: [] }),
    room('게임 검토', {
      status: 'queued',
      roleIds: ['editor', 'planner'],
      activeRoleId: '',
      pendingRoleIds: ['editor'],
    }),
  ];
  const snapshot = { projects, rooms, tasks: [], missions: [] };
  const activity = companyActivity(snapshot, tenants, '게임 검토');
  const game = activity.get('game')?.meeting;
  const novel = activity.get('novel')?.meeting;
  assert.equal(game?.id, '게임 검토');
  assert.equal(game.speaker, '');
  assert.deepEqual(
    game.participants.map((r) => r.name),
    ['game-editor', 'game-planner'],
  );
  assert.equal(novel?.id, '소설 회의');
  assert.equal(novel.speaker, 'editor');
  assert.deepEqual(
    novel.participants.map((r) => r.name),
    ['novel-planner', 'novel-editor'],
  );
  assert.deepEqual(
    activity.get('novel')?.tasks.map((t) => t.id),
    ['room:소설 회의'],
  );

  const finished = rooms.map((r) => (r.id === '게임 검토' ? { ...r, status: 'idle' as const } : r));
  const next = companyActivity({ ...snapshot, rooms: finished }, tenants, '게임 검토');
  assert.equal(next.get('game')?.meeting?.id, '게임 회의');
  assert.equal(next.get('game')?.meeting?.speaker, 'planner');
});

test('명찰은 회사와 회의별 실행기를 분리하고 회의가 끝나면 기본 설정으로 돌아간다', () => {
  const claude = { provider: 'claude', model: 'sonnet', effort: '' } as const;
  const codex = { provider: 'codex', model: '', effort: 'high' } as const;
  const first = room('담당자 회의', { models: { planner: claude, editor: codex } });
  const second = room('작가 회의', { projectId: 'novel', models: { planner: codex } });
  const badges = activeAgents([], [first, second]);
  assert.deepEqual(badges.get('game')?.get('planner'), claude);
  assert.deepEqual(badges.get('novel')?.get('planner'), codex);
  assert.deepEqual(badges.get('game')?.get('editor'), codex);
  const listening = activeAgents([], [{ ...first, activeRoleId: 'editor', pendingRoleIds: [] }]);
  assert.deepEqual(listening.get('game')?.get('planner'), claude);
  assert.equal(activeAgents([], [{ ...first, status: 'idle' }]).size, 0);
  assert.equal(activeAgents([], [{ ...first, status: 'cancelled' }]).size, 0);
});

test('명찰에는 대기 중인 대화보다 실행 중인 최신 업무의 모델이 우선한다', () => {
  const codex = { provider: 'codex', model: 'current', effort: 'high' } as const;
  const claude = { provider: 'claude', model: 'sonnet', effort: '' } as const;
  const queued = room('질문', {
    status: 'queued',
    roleIds: ['planner'],
    activeRoleId: '',
    pendingRoleIds: ['planner'],
    models: { planner: claude },
  });
  const run = {
    version: 1,
    created: opened,
    status: 'running',
    write: false,
    feedback: '',
    events: [],
  } as const;
  const task: Task = {
    id: 'task',
    projectId: 'game',
    roleId: 'planner',
    roleName: '기획',
    title: '안건',
    request: '',
    scope: '',
    created: opened,
    updated: opened,
    number: 1,
    status: 'running',
    runs: [
      { ...run, ...claude, events: [], status: 'review' },
      { ...run, ...codex, version: 2, events: [] },
    ],
  };
  assert.deepEqual(activeAgents([task], [queued]).get('game')?.get('planner'), codex);
  assert.deepEqual(
    activeAgents([{ ...task, status: 'review' }], [queued])
      .get('game')
      ?.get('planner'),
    claude,
  );
});
