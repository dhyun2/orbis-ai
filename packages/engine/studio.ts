import type { AgentGateway, AgentEvent, AgentRequest, CliStatus } from '@studio/agents';
import type { AgentConfig, Snapshot, Room, Status } from '@studio/contracts';
import {
  agentConfig,
  errorMessage,
  latestRun,
  type ActiveJob,
  type AgentRole,
  type EngineDeps,
  type EngineMission,
  type EngineProject,
  type EngineRun,
  type EngineTask,
  type Records,
  type Registration,
  type TaskOptions,
} from './domain.ts';
import type {
  Command,
  EngineAction,
  IdAction,
  UpdateOnly,
  RoomChange,
  LedgerChange,
} from './commands.ts';
import type {
  RevisionView,
  ManuscriptInput,
  ManuscriptArchive,
  ManuscriptList,
} from './manuscripts.ts';
import { projectSnapshot, taskSnapshot, missionSnapshot } from './snapshot.ts';
import { RecordRepository } from './repository.ts';
export type {
  ActiveJob,
  AgentRole,
  EngineDeps,
  EngineMission,
  EngineProject,
  EngineRun,
  EngineTask,
} from './domain.ts';
export type {
  Revision,
  RevisionView,
  ManuscriptInput,
  ManuscriptArchive,
  ManuscriptList,
} from './manuscripts.ts';
export type { EngineAction, IdAction, UpdateOnly, Command } from './commands.ts';
import { DatabaseSync } from 'node:sqlite';
import { realpathSync, statSync, existsSync } from 'node:fs';
import { basename, isAbsolute, join, sep, parse } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  readRoster,
  defaultRoster,
  modelChoices,
  buildPrompt,
  codexStatus,
  runCodex,
  claudeStatus,
  runClaude,
} from '@studio/agents';
import { folderBase, deskFolder, scopedProject } from './folders.ts';
import { chatWorkPrompt, deliver, imageCount, notice } from './chat-work.ts';
import { ReportStore } from './report-store.ts';
import { handoff, recordDecision } from './handoff.ts';
import { viewerPrompt, collectReport } from './reporting.ts';
import { taskRoot } from './development.ts';
import { Production } from './production.ts';
import { configureBuilding, furnish } from './building.ts';
import { setupWriters, writerRoster, writerScopes } from './writers.ts';
import { Manuscripts, writerIdentity, verifyWriter } from './manuscripts.ts';
import {
  InputError,
  check,
  validLook,
  isActive as active,
  maxSeats,
  resolveDelegation,
  type Delegation,
  writerRooms,
  usableSeat,
} from '@studio/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
export { InputError } from '@studio/contracts';
import { newRoom, startRound, addReply, finishRoom, roomPrompt } from './rooms.ts';
import { validateScope, runScoped, bind, scopeList, gameRoot, unityRoot } from '@studio/workspace';

function field(value: unknown, length: number, label: string) {
  check(
    typeof value === 'string' && value.trim() && value.length <= length && !value.includes('\0'),
    label + '을(를) 확인해 주세요.',
  );
  return value.trim();
}
function speakers(project: EngineProject, ids: unknown): string[] {
  const roles = [...project.roles, ...project.custom];
  check(
    Array.isArray(ids) && ids.length > 0 && ids.length <= maxSeats,
    '담당자를 1명에서 6명까지 선택하세요.',
  );
  check(new Set(ids).size === ids.length, '같은 담당자를 두 번 선택할 수 없습니다.');
  for (const id of ids) {
    check(
      typeof id === 'string' && id !== 'director' && roles.some((r) => r.id === id),
      '프로젝트에 등록된 담당자를 선택하세요.',
    );
  }
  return ids;
}
const now = () => new Date().toISOString();

const overlaps = (a: string, b: string) => a === b || a.startsWith(b + sep) || b.startsWith(a + sep);
function folder(input: unknown) {
  const path = field(input, 4096, '폴더 경로').replace(/^~\//, homedir() + '/');
  check(isAbsolute(path), '프로젝트의 전체 경로를 입력해 주세요.');
  try {
    const root = realpathSync(path);
    check(
      statSync(root).isDirectory() && root !== parse(root).root && root !== homedir(),
      '작업할 프로젝트 폴더를 지정해 주세요.',
    );
    return root;
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('폴더를 찾을 수 없거나 읽을 권한이 없습니다.');
  }
}
// The shared mobile game's instructions require isolated worktrees for edits.
function editGuard(root: string) {
  for (let dir = root; dir !== parse(dir).root; dir = parse(dir).dir) {
    if (
      existsSync(join(dir, 'tools/studio.py')) &&
      existsSync(join(dir, 'tools/roles.py')) &&
      existsSync(join(dir, '.git')) &&
      statSync(join(dir, '.git')).isDirectory()
    ) {
      return '게임 원본은 검토 전용입니다. 총괄에게 개발을 맡기면 직군별 워크트리에서 작업하고 승인 후 반영합니다.';
    }
  }
  return '';
}
export class Studio {
  readonly db;
  private readonly records: RecordRepository;
  readonly manuscripts;
  readonly reports;
  readonly workspaces;
  readonly projects;
  readonly tasks;
  readonly rooms;
  readonly entries;
  readonly missions;
  readonly deps: AgentGateway;
  readonly production: Production;
  models;
  connection: CliStatus;
  claude: CliStatus;
  readonly runners = new Map<string, ActiveJob>();
  private readonly writerJobs = new Map<string, { path?: string; done: Promise<string> }>();
  stopping = false;
  constructor(file: string, deps: EngineDeps = {}) {
    this.db = new DatabaseSync(file);
    this.records = new RecordRepository(this.db, deps.onChange);
    this.manuscripts = new Manuscripts(this.db);
    this.reports = new ReportStore(this.db);
    this.workspaces = folderBase(file);
    this.projects = this.read('project');
    this.tasks = this.read('task');
    this.rooms = this.read('room');
    this.entries = this.read('entry');
    this.missions = this.read('mission');
    this.deps = {
      readRoster,
      runCodex,
      codexStatus,
      runClaude,
      claudeStatus: deps.codexStatus ? async () => ({ connected: false }) : claudeStatus,
      ...deps,
    };
    this.models = modelChoices();
    this.claude = { connected: false, pending: true };
    this.connection = { connected: false, auth: '', version: '', pending: true };
    for (const p of this.projects) {
      const migrate = !p.floors || [...p.roles, ...p.custom].some((r) => !validLook(r.look));
      const identity = p.writerSourceId && !p.writerIdentity && writerIdentity(p.path);
      if (identity) p.writerIdentity = identity;
      this.describe(p);
      if (migrate || identity) this.save('project', p);
    }
    for (const task of this.tasks.filter(active)) {
      this.finish(
        task,
        'failed',
        '로컬 실행기가 종료되어 중단됐습니다. 파일 상태를 확인한 뒤 다시 요청해 주세요.',
      );
    }
    for (const room of this.rooms.filter(active)) {
      finishRoom(room, 'failed', '실행기가 종료되어 대화가 중단됐습니다. 앞선 발언은 보존했습니다.');
      this.save('room', room);
    }
    this.production = new Production(this);
  }
  desk(p: EngineProject, role?: AgentRole) {
    const desk = deskFolder(this.workspaces, p, role);
    if (desk.scope) check(!editGuard(p.path) && !gameRoot(p), '이 폴더는 검토 전용입니다.');
    return desk;
  }
  get generation() {
    return this.records.generation;
  }
  read<K extends keyof Records>(kind: K) {
    return this.records.read(kind);
  }
  save<K extends keyof Records>(kind: K, value: Records[K]) {
    this.records.save(kind, value);
  }
  describe(p: EngineProject, previous?: AgentRole[]) {
    furnish(p, previous);
    p.game = gameRoot(p);
    p.unityRoot = p.game ? unityRoot(p) : '';
    p.git = existsSync(join(p.path, '.git'));
    p.guard = editGuard(p.path);
    p.areas = scopeList(p);
    for (const r of [...p.roles, ...p.custom]) {
      r.reportSpec = p.reportSpecs && Object.hasOwn(p.reportSpecs, r.id) ? p.reportSpecs[r.id] : '';
      // Imported roles are replaced on reload. Keep overrides keyed by project and role ID.
      const provider = p.providers && Object.hasOwn(p.providers, r.id) ? p.providers[r.id] : r.provider;
      const settings =
        p.modelSettings && Object.hasOwn(p.modelSettings, r.id) ? p.modelSettings[r.id] : r;
      Object.assign(r, agentConfig({ provider, model: settings.model, effort: settings.effort }));
    }
  }
  available(p: EngineProject, id: string, selection?: AgentConfig) {
    const r = [...p.roles, ...p.custom].find((x) => x.id === id);
    const claude = (selection?.provider ?? r?.provider) === 'claude';
    check(
      r && !this.stopping && (claude ? this.claude : this.connection).connected,
      (claude ? 'Claude Code' : 'Codex') + ' 로그인 후 연결 상태를 다시 확인하세요.',
    );
  }
  async refresh() {
    this.models = modelChoices();
    [this.connection, this.claude] = await Promise.all(
      [this.deps.codexStatus(), this.deps.claudeStatus()].map((probe) =>
        probe.catch(() => ({ connected: false, error: '로그인 상태를 확인할 수 없습니다.' })),
      ),
    );
    this.records.advance();
    return this.connection;
  }
  project(id: string) {
    const project = this.projects.find((p) => p.id === id);
    check(project, '등록된 프로젝트를 먼저 선택하세요.');
    return project;
  }
  async createWritersRoom(sourceProjectId: string) {
    const source = this.project(sourceProjectId);
    const found = source.writerSourceId
      ? source
      : this.projects.find((p) => p.writerSourceId === source.id);
    if (found) {
      check(folder(found.path) === found.path, '작가실 폴더 위치가 변경됐습니다.');
      verifyWriter(found);
      return found.id;
    }
    const pending = this.writerJobs.get(source.id);
    if (pending) return pending.done;
    check(folder(source.path) === source.path, '프로젝트 경로가 변경됐습니다.');
    const reserved: { path?: string } = {};
    const done = setupWriters(source, this.projects, (data) => {
      reserved.path = data.path;
      return this.register(data, source.id);
    });
    const job = { ...reserved, done };
    this.writerJobs.set(source.id, job);
    try {
      return await job.done;
    } finally {
      this.writerJobs.delete(source.id);
    }
  }
  checkRegistration(path: string, writerSourceId?: string) {
    check(!overlaps(path, this.workspaces), '앱의 직원 작업 폴더와 겹치는 경로입니다.');
    for (const [id, job] of this.writerJobs)
      check(
        id === writerSourceId || !job.path || !overlaps(job.path, path),
        '작가실을 만드는 중입니다.',
      );
    check(
      !this.projects.some(
        (other) =>
          other.path !== path &&
          overlaps(other.path, path) &&
          (writerSourceId || other.writerSourceId || other.bindings?.length),
      ),
      '이미 작업 경계가 지정된 프로젝트와 겹칩니다.',
    );
    check(
      !this.projects.some((p) => p.path === path),
      '이미 등록한 폴더입니다. 프로젝트 목록에서 선택하세요.',
    );
  }
  async register(data: Registration, writerSourceId?: string) {
    const path = folder(data.path);
    this.checkRegistration(path, writerSourceId);
    const roles =
      data.importRoles === false && !writerSourceId
        ? defaultRoster()
        : await this.deps.readRoster(path);
    this.checkRegistration(path, writerSourceId);
    const p: EngineProject = {
      game: false,
      git: false,
      unityRoot: '',
      areas: [],
      floors: [],
      id: randomUUID(),
      name: field(data.name || basename(path), 80, '프로젝트 이름'),
      path,
      roles: writerSourceId ? writerRoster(roles) : roles,
      custom: [],
      guard: editGuard(path),
      created: now(),
    };
    if (writerSourceId) {
      p.writerSourceId = writerSourceId;
      p.writerIdentity = writerIdentity(p.path);
      verifyWriter(p);
      for (const { path, id } of writerScopes) bind(p, path, id);
    }
    this.describe(p);
    for (const role of p.roles) this.desk(p, role);
    if (writerSourceId) {
      const floor = p.floors[0];
      floor.name = '작가실';
      floor.rooms = writerRooms();
      configureBuilding(p, {
        projectId: p.id,
        action: 'seat',
        floorId: floor.id,
        index: 6,
        roleId: 'lore_editor',
        occupant: null,
      });
    }
    this.save('project', p);
    this.projects.push(p);
    return p.id;
  }
  async reload(p: EngineProject) {
    check(folder(p.path) === p.path, '폴더 위치가 변경됐습니다.');
    const roles = await this.deps.readRoster(p.path);
    check(
      !this.production.dev.publishing.has(p.id) &&
        !this.missions.some((m) => m.projectId === p.id && active(m)),
      '총괄 업무가 끝난 뒤 갱신하세요.',
    );
    const previous = p.roles;
    const next = p.writerSourceId ? writerRoster(roles) : roles;
    for (const role of next)
      if (!previous.some((old) => old.id === role.id)) this.desk({ ...p, roles: next }, role);
    p.roles = next;
    p.guard = editGuard(p.path);
    this.describe(p, previous);
    this.save('project', p);
  }
  addRole(p: EngineProject, data: Command<'role'>) {
    const name = field(data.name, 40, '직원 이름');
    check(![...p.roles, ...p.custom].some((r) => r.name === name), '같은 이름의 직원이 있습니다.');
    const parent = data.parentId
      ? [...p.roles, ...p.custom].find((r) => r.id === data.parentId && !r.parentId)
      : null;
    check(!data.parentId || parent, '상위 직군을 선택하세요.');
    check(!parent || !data.canWrite || parent.canWrite, '상위 직군보다 큰 권한을 부여할 수 없습니다.');
    const role: AgentRole = {
      parentId: parent?.id || '',
      ...agentConfig(data),
      id: randomUUID(),
      name,
      description: field(data.description, 300, '담당 업무'),
      instructions: field(data.instructions || data.description, 5000, '역할 지침'),
      canWrite: data.canWrite === true,
      custom: true,
    };
    if (data.look !== undefined) {
      check(validLook(data.look), '캐릭터를 다시 선택하세요.');
      const { animal, outfit, color } = data.look;
      role.look = { animal, outfit, color };
    }
    const desired = data.seat;
    if (desired)
      check(
        Number.isInteger(desired.index) &&
          p.floors.some(
            (f) =>
              f.id === desired.floorId &&
              f.seats[desired.index] === null &&
              usableSeat(f, desired.index),
          ),
        '선택한 빈자리를 확인하세요.',
      );
    this.desk({ ...p, custom: [...p.custom, role] }, role);
    p.custom.push(role);
    this.describe(p);
    if (desired) {
      const dest = p.floors.find((f) => f.id === desired.floorId);
      check(dest, '선택한 층을 확인하세요.');
      if (dest.seats[desired.index] !== role.id)
        configureBuilding(p, {
          projectId: p.id,
          action: 'seat',
          floorId: dest.id,
          index: desired.index,
          roleId: role.id,
          occupant: null,
        });
    }
    this.save('project', p);
    return role.id;
  }
  handleEntry(p: EngineProject, d: LedgerChange) {
    if (d.action === 'entry') {
      check(
        typeof d.amount === 'number' || (typeof d.amount === 'string' && /^\d+$/.test(d.amount)),
        '원 단위로 금액을 입력해 주세요.',
      );
      const amount = Number(d.amount);
      check(
        Number.isSafeInteger(amount) && amount > 0 && amount <= 1e12,
        '원 단위로 금액을 입력해 주세요.',
      );
      check(['opening', 'income', 'expense', 'pending'].includes(d.type), '거래 종류를 선택하세요.');
      check(
        !d.taskId || this.tasks.some((t) => t.projectId === p.id && t.id === d.taskId),
        '해당 프로젝트 업무를 선택하세요.',
      );
      check(
        /^\d{4}-\d\d-\d\d$/.test(d.date) &&
          Number.isFinite(Date.parse(d.date)) &&
          new Date(d.date).toISOString().slice(0, 10) === d.date,
        '거래일을 확인하세요.',
      );
      const e = {
        id: randomUUID(),
        created: now(),
        projectId: p.id,
        taskId: d.taskId || '',
        note: field(d.note, 150, '거래 내용'),
        type: d.type,
        amount,
        date: d.date,
      };
      this.save('entry', e);
      this.entries.push(e);
      return e.id;
    }
    const e = this.entries.find((e) => e.id === d.id && e.projectId === p.id);
    check(e && !e.void, '거래 내역을 찾을 수 없습니다.');
    if (d.action === 'settle') {
      check(e.type === 'pending', '이미 처리한 거래입니다.');
      e.type = 'expense';
      e.settledAt = now();
      e.dueDate = e.date;
      e.date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
    } else e.void = true;
    this.save('entry', e);
    return e.id;
  }
  private assignChat(
    p: EngineProject,
    room: Room,
    text: string,
    choice: NonNullable<Delegation<AgentRole>>,
  ) {
    finishRoom(room, 'idle');
    if (choice.kind === 'clarify') {
      notice(room, choice.reason);
      return;
    }
    const { role, images, capture } = choice;
    const message = room.messages.at(-1);
    check(message?.roleId === 'director', '디렉터의 요청을 확인하세요.');
    try {
      check(
        !this.tasks.some(
          (t) =>
            active(t) && t.origin?.roomId === room.id && t.roleId === role.id && t.request === text,
        ),
        '같은 요청을 이미 진행 중이에요. 결과가 나오면 여기에 올릴게요.',
      );
      if (images)
        check(
          role.canWrite && role.provider === 'codex',
          role.name + ' 직원은 읽기 전용이에요. 파일을 작성할 수 있는 Codex 직원을 지정해 주세요.',
        );
      const task = this.prepareTask(
        p,
        role.id,
        text.replace(/\s+/gu, ' ').slice(0, 100),
        text,
        {
          origin: { roomId: room.id, messageId: message.id, images, capture },
          desk: images,
        },
        images,
      );
      deliver(room, task, 'assigned');
      return task;
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      notice(room, error.message);
    }
  }
  handleRoom(p: EngineProject, d: RoomChange) {
    let assigned: EngineTask | undefined;
    const fresh = d.action === 'room';
    const room = fresh
      ? newRoom(p.id, field(d.title, 120, '대화 제목'), speakers(p, d.roleIds))
      : this.rooms.find((r) => r.id === d.id && r.projectId === p.id);
    check(room, '해당 프로젝트의 대화방을 선택하세요.');

    check(!room.managed, '총괄이 운영 중인 회의입니다. 총괄 현황에서 중지할 수 있습니다.');
    if (d.action === 'invite') {
      const next = [...new Set([...room.roleIds, ...speakers(p, d.roleIds)])];
      check(next.length <= maxSeats, '대화에는 최대 6명까지 참여할 수 있습니다.');
      room.roleIds = next;
      room.updated = now();
    } else if (d.action === 'stopRoom') {
      check(active(room), '진행 중인 대화가 없습니다.');
      const runner = this.runners.get(room.id);
      if (runner && room.status === 'running') {
        runner.controller.abort();
        room.progress = '중지 요청 중';
        room.updated = now();
      } else finishRoom(room, 'cancelled');
    } else {
      check(!active(room), '현재 발언이 끝난 후 다시 말씀해 주세요.');
      check(folder(p.path) === p.path, '프로젝트 경로가 변경되었습니다.');
      const ids = speakers(p, d.roleIds === undefined ? room.roleIds : d.roleIds);
      check(
        ids.every((id) => room.roleIds.includes(id)),
        '대화방에 참여한 담당자만 지명할 수 있습니다.',
      );
      const overrides = d.models ?? {};
      check(
        typeof overrides === 'object' &&
          !Array.isArray(overrides) &&
          Object.keys(overrides).every((k) => ids.includes(k)),
        '이번에 발언할 직원의 모델만 지정하세요.',
      );
      const mode = d.mode ?? (fresh && ids.length > 1 ? 'independent' : 'discussion');
      check(['independent', 'discussion'].includes(mode), '회의 방식을 선택하세요.');
      const text = field(d.text, 8000, '대화 내용');
      const delegation =
        mode === 'discussion' && !room.missionId
          ? resolveDelegation(text, [...p.roles, ...p.custom], ids)
          : null;
      const models = { ...room.models };
      for (const id of ids) {
        if (Object.hasOwn(overrides, id)) {
          const config = overrides[id];
          if (config === null) delete models[id];
          else {
            check(
              config &&
                typeof config === 'object' &&
                !Array.isArray(config) &&
                Object.hasOwn(config, 'provider'),
              '대화 모델을 선택하세요.',
            );
            models[id] = agentConfig(config);
          }
        }
        if (!delegation) this.available(p, id, Object.hasOwn(models, id) ? models[id] : undefined);
      }
      startRound(room, ids, text, mode);
      room.models = models;
      if (delegation) assigned = this.assignChat(p, room, text, delegation);
    }
    if (assigned) {
      this.records.saveDelivery(assigned, room);
      this.tasks.push(assigned);
    } else this.save('room', room);
    if (fresh) this.rooms.push(room);
    if (fresh || d.action === 'say') this.pump();
    return room.id;
  }
  hasRelatedWrite(p: EngineProject) {
    return this.tasks.some(
      (t) => active(t) && t.runs.at(-1)?.write && overlaps(this.project(t.projectId).path, p.path),
    );
  }
  manuscript(data: ManuscriptInput & { op: 'list' }): ManuscriptList;
  manuscript(data: ManuscriptInput & { op: 'export' }): ManuscriptArchive;
  manuscript(
    data: ManuscriptInput & { op: Exclude<ManuscriptInput['op'], 'list' | 'export'> },
  ): RevisionView;
  manuscript(data: ManuscriptInput): ManuscriptArchive | ManuscriptList | RevisionView;
  manuscript(data: ManuscriptInput) {
    const p = this.project(data?.projectId);
    check(p.writerSourceId && !editGuard(p.path), '등록된 작가실을 선택하세요.');
    // Scoped publication checks its entire input folder for conflicts.
    // Editing a different shelf does not perturb the running task.
    const conflicts = (item: EngineTask | EngineMission) =>
      active(item) &&
      item.projectId === p.id &&
      (!item.scope || (typeof data.path === 'string' && data.path.startsWith(item.scope + '/')));
    const busy =
      this.tasks.some((t) => t.runs.at(-1)?.write && conflicts(t)) ||
      this.missions.some((m) => (m.editorId || m.develop) && conflicts(m));
    return this.manuscripts.request(p, data, busy);
  }
  action(d: IdAction): Promise<string>;
  action(d: UpdateOnly): Promise<void>;
  action(d: EngineAction): Promise<string | void>;
  async action(d: EngineAction): Promise<string | void> {
    check(d && typeof d === 'object', '요청을 확인하세요.');
    if (d.action === 'register') return this.register(d);
    if (d.action === 'refresh') {
      await this.refresh();
      return;
    }
    const p = this.project(d.projectId);
    if (d.action === 'writersRoom') return this.createWritersRoom(p.id);
    if (p.writerSourceId) {
      if (['reload', 'bind', 'mission', 'room', 'say'].includes(d.action)) verifyWriter(p);
      check(
        d.action !== 'approveMerge' && !(d.action === 'mission' && d.develop === true),
        '작가실은 팀 작업에서 직원별 작업 폴더에 저장하세요.',
      );
    }
    check(
      ![...this.production.dev.publishing.keys()].some((id) => overlaps(this.project(id).path, p.path)),
      '승인한 변경을 처리하고 있습니다.',
    );
    if (d.action === 'handoff' || d.action === 'mergeFile' || d.action === 'declineFile')
      return handoff(this, p, d);
    if (d.action === 'approveMerge' || d.action === 'discardTrees')
      return this.production.dev.decide(p, d);
    if (
      d.action === 'look' ||
      d.action === 'seat' ||
      d.action === 'floor' ||
      d.action === 'renameFloor' ||
      d.action === 'decorate' ||
      d.action === 'extend' ||
      d.action === 'editRoom'
    ) {
      const id = configureBuilding(p, d);
      this.save('project', p);
      return id;
    }
    if (d.action === 'mission')
      return this.production.start(p, {
        title: field(d.title, 120, '제목'),
        request: field(d.request, 16000, '업무 지시'),
        limit: d.limit,
        interval: d.interval,
        develop: d.develop === true,
        staffFolders: d.staffFolders === true,
        editorId: d.editorId,
        scope: d.scope,
      });
    if (d.action === 'stopMission' || d.action === 'checkMission') return this.production.stop(p, d);
    if (d.action === 'reportSpec') {
      const role = [...p.roles, ...p.custom].find((r) => r.id === d.roleId);
      check(
        role && typeof d.spec === 'string' && d.spec.length <= 2000 && !d.spec.includes('\0'),
        '담당자와 보고서 양식(2,000자 이내)을 확인하세요.',
      );
      p.reportSpecs = { ...p.reportSpecs, [role.id]: d.spec.trim() };
      role.reportSpec = d.spec.trim();
      this.save('project', p);
      return;
    }
    if (d.action === 'bind' || d.action === 'provider') {
      check(
        ![...this.tasks, ...this.rooms, ...this.missions].some(
          (t) => active(t) && overlaps(this.project(t.projectId).path, p.path),
        ),
        '진행 중인 업무와 대화가 끝나면 변경하세요.',
      );
      if (d.action === 'bind') {
        check(
          !this.projects.some((other) => other.id !== p.id && overlaps(other.path, p.path)),
          '중첩 등록된 폴더에서는 경계를 지정할 수 없습니다.',
        );
        bind(p, d.path, d.roleId);
      } else {
        const r = [...p.roles, ...p.custom].find((r) => r.id === d.roleId);
        check(r && d.provider !== undefined, '직원과 사용할 CLI를 선택하세요.');
        // A provider switch must not carry a model or reasoning option across CLIs.
        const { provider, model, effort } = agentConfig(r.provider === d.provider ? { ...r, ...d } : d);
        p.providers = { ...p.providers, [r.id]: provider };
        p.modelSettings = { ...p.modelSettings, [r.id]: { model, effort } };
      }
      this.describe(p);
      this.save('project', p);
      return;
    }
    if (d.action === 'reload') {
      await this.reload(p);
      return;
    }
    if (d.action === 'role') return this.addRole(p, d);
    if (d.action === 'entry' || d.action === 'settle' || d.action === 'void')
      return this.handleEntry(p, d);
    if (d.action === 'room' || d.action === 'say' || d.action === 'stopRoom' || d.action === 'invite')
      return this.handleRoom(p, d);
    if (d.action === 'task') {
      const role = [...p.roles, ...p.custom].find((r) => r.id === d.roleId);
      check(role, '직원을 선택하세요.');
      check(
        !this.tasks.some(
          (t) =>
            active(t) && t.projectId === p.id && t.title === d.title?.trim() && t.roleId === role.id,
        ),
        '같은 이름의 업무가 이미 진행 중입니다.',
      );
      return this.submit(
        p,
        role.id,
        field(d.title, 120, '제목'),
        field(d.request, 16000, '업무 지시'),
        { scope: typeof d.scope === 'string' ? d.scope : '', desk: d.desk === true },
        d.write === true,
      );
    }
    const t = this.tasks.find((t) => t.id === d.id && t.projectId === p.id);
    check(
      t && !t.control && t.runs.length === d.version,
      '업무가 변경되었습니다. 최신 기록을 확인하세요.',
    );
    const mission = t.missionId ? this.missions.find((m) => m.id === t.missionId) : undefined;
    check(!mission?.develop, '개발 업무는 총괄 현황에서 확인하고 반영하세요.');
    check(
      !mission || !active(mission),
      '팀 운영 중에는 총괄 현황에서 전체 중지할 수 있습니다. 개별 피드백은 종합보고 후에 남겨 주세요.',
    );
    const run = latestRun(t);
    check(
      !t.handoff ||
        d.action === 'cancel' ||
        (d.action === 'accept' && ['declined', 'rejected', 'merged'].includes(t.handoff.status)),
      '인계 검토 결과에 따라 반영하거나 보류하세요.',
    );
    if (d.action === 'cancel') {
      check(active(t), '이미 종료된 실행입니다.');
      const running = this.runners.get(t.id);
      if (running) {
        running.controller.abort();
        this.log(t, { kind: 'cancel', text: '중지 요청 중' });
      } else this.finish(t, 'cancelled', '실행 전에 취소했습니다.');
    } else if (d.action === 'accept') {
      check(t.status === 'review', '검토할 새 보고서가 없습니다.');
      t.status = 'accepted';
      run.acceptedAt = t.acceptedAt = now();
      t.updated = t.acceptedAt;
      this.save('task', t);
    } else if (d.action === 'revise') {
      check(!active(t), '이미 진행 중인 업무입니다.');
      const role = [...p.roles, ...p.custom].find((r) => r.id === t.roleId);
      check(role, '프로젝트에 이 담당자가 없습니다. 역할을 다시 확인하세요.');
      this.prepareRun(
        t,
        p,
        role,
        d.write === true,
        field(d.feedback, 8000, '피드백'),
        d.desk === true && d.write === true,
      );
      this.saveRun(t, 'assigned');
      this.pump();
    } else throw new InputError('알 수 없는 요청입니다.');
    if (t.summary && mission && d.action === 'accept') {
      mission.status = t.status;
      this.production.save(mission);
    }
    return t.id;
  }
  submit(
    p: EngineProject,
    roleId: string,
    title: string,
    request: string,
    extra: TaskOptions = {},
    write = false,
  ) {
    const task = this.prepareTask(p, roleId, title, request, extra, write);
    this.save('task', task);
    this.tasks.push(task);
    this.pump();
    return task.id;
  }
  private prepareTask(
    p: EngineProject,
    roleId: string,
    title: string,
    request: string,
    extra: TaskOptions,
    write: boolean,
  ) {
    const role = [...p.roles, ...p.custom].find((r) => r.id === roleId);
    check(role, '담당자를 다시 확인하세요.');
    const t: EngineTask = {
      updated: now(),
      status: 'queued',
      number: extra.control ? 0 : this.tasks.filter((item) => !item.control).length + 1,
      id: randomUUID(),
      projectId: p.id,
      roleId,
      roleName: role.name,
      title,
      request,
      scope: '',
      created: now(),
      runs: [],
      ...extra,
    };

    this.prepareRun(t, p, role, write, '');
    return t;
  }
  private prepareRun(
    t: EngineTask,
    p: EngineProject,
    role: AgentRole,
    write: boolean,
    feedback: string,
    useDesk = false,
  ) {
    this.available(p, role.id);
    if (p.writerSourceId) verifyWriter(p);
    check(folder(p.path) === p.path, '프로젝트 경로가 변경되었습니다.');
    // Old clients with no scope may never use the whole checkout for a direct edit.
    const desk =
      useDesk ||
      t.desk ||
      (write &&
        !t.development &&
        !t.scope &&
        !p.bindings?.length &&
        !p.writerSourceId &&
        !p.game &&
        !editGuard(p.path));
    if (desk) {
      const dest = t.origin?.images
        ? deskFolder(this.workspaces, p, role, false, { id: t.id, version: t.runs.length + 1 })
        : this.desk(p, role);
      check(t.scope === dest.scope, '담당 폴더가 변경되었습니다. 새 업무로 요청하세요.');
      if (write) check(role.canWrite && role.provider === 'codex', '이 담당자는 검토 전용입니다.');
      if (dest.scope && write) validateScope(p, role, dest.scope);
    }
    if (t.development) t.workPath = taskRoot(this, p, t, write);
    else if (write) {
      check(
        !this.missions.some(
          (m) => active(m) && m.develop && overlaps(this.project(m.projectId).path, p.path),
        ),
        '총괄 개발이 끝난 뒤에 개별 편집을 시작하세요.',
      );
      check(role.canWrite, '이 담당자는 검토 전용입니다.');
      const guard = desk && !t.scope ? '' : editGuard(p.path);
      check(!guard, guard);
      check(
        !this.projects.some(
          (other) =>
            other.id !== p.id &&
            overlaps(other.path, p.path) &&
            (other.game || other.guard || other.bindings?.length || p.game || p.bindings?.length),
        ),
        '중첩 프로젝트의 경계가 있어 수정할 수 없습니다.',
      );
      if (!desk) validateScope(p, role, t.scope);
    }
    if (desk) t.desk = true;
    const run: EngineRun = {
      version: t.runs.length + 1,
      created: now(),
      write,
      feedback,
      status: 'queued',
      events: [],
      role: { ...role },
    };
    delete t.acceptedAt;
    t.runs.push(run);
    t.status = 'queued';
    t.updated = run.created;
  }
  pump() {
    if (this.stopping) return;
    // Tasks and single speaking turns share the same concurrency, role and
    // folder locks. Release the lock between speakers to let other work run.
    for (const t of [...this.tasks, ...this.rooms]
      .filter((t) => t.status === 'queued')
      .sort((a, b) => a.updated.localeCompare(b.updated))) {
      if (this.runners.size >= 3) return;
      if (this.runners.has(t.id)) continue;
      const p = this.project(t.projectId);
      const task = 'runs' in t;
      const role = task ? t.roleId : t.pendingRoleIds[0];
      const run = task ? latestRun(t) : undefined;
      const write = run?.write === true;
      const shared =
        task &&
        t.desk &&
        this.projects.some((other) => other.id !== p.id && overlaps(other.path, p.path));
      const path =
        (task && t.workPath) ||
        (task && t.desk && !shared && run
          ? deskFolder(this.workspaces, p, run.role, false).root
          : p.path);
      const busy = [...this.runners.values()].some(
        (x) =>
          (overlaps(path, x.path) && (x.write || write)) ||
          (x.role === role && overlaps(p.path, x.projectPath)),
      );
      if (busy) continue;
      const controller = new AbortController();
      const running: ActiveJob = { controller, write, role, path, projectPath: p.path };
      this.runners.set(t.id, running);
      let job: Promise<void>;
      if (task) {
        check(run, '업무 이력을 확인하세요.');
        t.status = run.status = 'running';
        t.updated = run.started = now();
        this.save('task', t);
        job = this.execute(t, p, run, controller.signal);
      } else {
        t.pendingRoleIds.shift();
        t.activeRoleId = role;
        t.status = 'running';
        t.progress = '답변을 준비하고 있습니다.';
        t.updated = now();
        this.save('room', t);
        job = this.speak(t, p, controller.signal);
      }
      running.done = job.finally(() => {
        this.runners.delete(t.id);
        this.production.completed(t);
        this.pump();
      });
    }
  }
  async speak(room: Room, project: EngineProject, signal: AbortSignal) {
    let privateRoot;
    const base = [...project.roles, ...project.custom].find((r) => r.id === room.activeRoleId);
    const speaker =
      base && room.models && Object.hasOwn(room.models, base.id)
        ? { ...base, ...room.models[base.id] }
        : base;
    try {
      check(speaker, '담당자 명단이 변경됐습니다. 참여자를 다시 확인하세요.');
      check(folder(project.path) === project.path, '프로젝트 경로가 변경됐습니다.');
      if (room.mode === 'independent') privateRoot = mkdtempSync(join(tmpdir(), 'studio-opinion-'));
      const run = speaker.provider === 'claude' ? this.deps.runClaude : this.deps.runCodex;
      const result = await run({
        cwd: privateRoot || project.path,
        model: speaker.model,
        effort: speaker.effort,
        prompt: roomPrompt(project, room, speaker, this.tasks),
        write: false,
        signal,
        onEvent: (event) => {
          if (
            signal.aborted ||
            room.status !== 'running' ||
            this.runners.get(room.id)?.controller.signal !== signal
          )
            return;
          room.progress = String(event.text).slice(0, 320);
          room.updated = now();
          this.save('room', room);
        },
      });
      signal.throwIfAborted();
      check(result.report?.trim(), '답변 없이 실행이 끝났습니다.');
      addReply(room, speaker, result);
    } catch (error) {
      if (signal.aborted) finishRoom(room, 'cancelled');
      else finishRoom(room, 'failed', errorMessage(error).slice(0, 1200));
    }
    if (privateRoot) rmSync(privateRoot, { recursive: true, force: true });
    this.save('room', room);
  }
  async execute(t: EngineTask, p: EngineProject, run: EngineRun, signal: AbortSignal) {
    try {
      check(folder(p.path) === p.path, '프로젝트 경로가 변경됐습니다.');
      const desk = t.origin?.images
        ? deskFolder(this.workspaces, p, run.role, true, { id: t.id, version: run.version })
        : t.desk
          ? this.desk(p, run.role)
          : null;
      if (desk) check(desk.scope === t.scope, '담당 폴더가 변경되었습니다.');
      const scoped = desk ? scopedProject(p, run.role, desk) : { p, path: t.scope };
      const cwd = desk?.root || taskRoot(this, p, t, run.write);
      const artifactRoot =
        desk?.root || (!t.development && run.write && t.scope ? join(cwd, t.scope) : cwd);
      if (run.write && !t.development && (!desk || desk.scope))
        check(!editGuard(p.path), '편집 경로를 확인하세요.');
      const previous = t.runs
        .slice(0, -1)
        .reverse()
        .find((x) => x.report);
      const prompt =
        t.control || t.audit || t.handoff
          ? t.request
          : buildPrompt({
              project: { ...p, path: run.write && !t.development ? '.' : cwd },
              role: run.role,
              title: t.title,
              request: t.request,
              feedback: run.feedback,
              previousReport: previous?.report || '',
              write: run.write,
            });
      const options: AgentRequest & { deskLabel?: string } = {
        cwd,
        model: run.role.model,
        effort: run.role.effort,
        prompt:
          t.control || t.audit || t.handoff
            ? prompt
            : [prompt, chatWorkPrompt(t, p.path, run.write), viewerPrompt(run.role, run.write)]
                .filter(Boolean)
                .join('\n\n'),
        deskLabel: desk && !desk.scope ? run.role.name + ' 개인 폴더' : undefined,
        write: run.write,
        signal,
        onEvent: (e) => this.log(t, e),
      };
      const result =
        run.write && !t.development
          ? await runScoped(
              scoped.p,
              run.role,
              scoped.path,
              (opts) => this.deps.runCodex(opts),
              options,
              scoped.p.writerSourceId
                ? {
                    verify: () => verifyWriter(p),
                    publish: (path, data, hash) =>
                      this.manuscripts.publish(p, path, data, hash, t, run),
                  }
                : undefined,
            )
          : run.role.provider === 'claude'
            ? await this.deps.runClaude({
                ...options,
                prompt:
                  options.prompt +
                  '\nClaude 검토에는 읽기/검색만 허용된다. 명령을 실행하지 말고 미검사로 표시한다.',
              })
            : await this.deps.runCodex(options);
      if (signal.aborted) throw new Error('실행 중지');
      check(result.report?.trim(), '보고서 없이 실행이 끝났습니다.');
      run.report = result.report;
      if (t.handoff) recordDecision(t, run);
      else if (!t.audit && !t.control) {
        await collectReport(this.reports, t, run, artifactRoot, result);
        signal.throwIfAborted();
      }
      run.threadId = result.threadId;
      run.usage = result.usage;
      if (t.origin?.images && run.write && !imageCount(run)) {
        this.finish(
          t,
          'failed',
          '저장된 이미지가 없어요. 보고서에서 캡처 환경과 첨부 결과를 확인해 주세요.',
        );
        return;
      }
      const worker = t.missionId && !t.control && !t.summary && run.version === 1;
      this.finish(t, worker ? 'submitted' : 'review');
    } catch (e) {
      this.finish(
        t,
        signal.aborted ? 'cancelled' : 'failed',
        signal.aborted
          ? '디렉터가 중지했습니다. 중지 전 변경 사항은 유지됩니다.'
          : errorMessage(e).slice(0, 1200),
      );
    }
  }
  log(t: EngineTask, event: AgentEvent) {
    if (t.status !== 'running') return;
    const run = latestRun(t);
    run.events.push({ time: now(), kind: event.kind, text: String(event.text).slice(0, 800) });
    if (run.events.length > 80) run.events.shift();
    t.updated = now();
    this.save('task', t);
  }
  finish(t: EngineTask, status: Status, error = '') {
    const run = latestRun(t);
    run.status = t.status = status;
    run.ended = t.updated = now();
    run.error = error;
    this.saveRun(t, 'report');
  }
  private saveRun(t: EngineTask, phase: 'assigned' | 'report') {
    const origin = t.origin;
    if (origin) {
      const room = this.rooms.find((r) => r.projectId === t.projectId && r.id === origin.roomId);
      if (room && room.messages.some((m) => m.id === origin.messageId && m.roleId === 'director')) {
        deliver(room, t, phase);
        this.records.saveDelivery(t, room);
        return;
      }
    }
    this.save('task', t);
  }
  snapshot(since = -1): Snapshot {
    const delta = Number.isSafeInteger(since) && since >= 0 && since <= this.generation;
    const changed = (item: { id: string }) => !delta || this.records.changed(item.id, since);
    return {
      delta,
      generation: this.generation,
      connection: this.connection,
      models: this.models,
      claude: this.claude,
      projects: this.projects
        .filter(changed)
        .map((project) => projectSnapshot(project, this.workspaces)),
      missions: this.missions
        .filter(changed)
        .sort((a, b) => b.updated.localeCompare(a.updated))
        .map(missionSnapshot),
      tasks: this.tasks
        .filter((task) => !task.control && changed(task))
        .sort((a, b) => b.updated.localeCompare(a.updated))
        .map(taskSnapshot),
      rooms: this.rooms.filter(changed).sort((a, b) => b.updated.localeCompare(a.updated)),
      entries: this.entries.filter((e) => changed(e) && (delta || !e.void)),
    };
  }
  async shutdown() {
    this.stopping = true;
    const background = this.production.close();
    for (const runner of this.runners.values()) runner.controller.abort();
    await Promise.allSettled([
      background,
      ...[...this.writerJobs.values()].map((job) => job.done),
      ...[...this.runners.values()].map((r) => r.done),
    ]);
    this.db.close();
  }
}
