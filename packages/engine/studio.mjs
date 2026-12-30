import { DatabaseSync } from 'node:sqlite';
import { realpathSync, statSync, existsSync } from 'node:fs';
import { basename, isAbsolute, join, sep, parse } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  readRoster,
  modelChoices,
  buildPrompt,
  codexStatus,
  runCodex,
  claudeStatus,
  runClaude,
} from '@studio/agents';
import { folderBase, deskFolder, scopedProject } from './folders.mjs';
import { ReportStore } from './report-store.mjs';
import { handoff, recordDecision } from './handoff.mjs';
import { viewerPrompt, collectReport } from './reporting.mjs';
import { taskRoot } from './development.mjs';
import { Production } from './production.mjs';
import { configureBuilding, furnish } from './building.mjs';
import { setupWriters, writerRoster, writerScopes } from './writers.mjs';
import { Manuscripts, writerIdentity, verifyWriter } from './manuscripts.mjs';
import {
  InputError,
  check,
  validLook,
  isActive as active,
  maxSeats,
  writerRooms,
  usableSeat,
} from '@studio/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
export { InputError } from '@studio/contracts';
import { newRoom, startRound, addReply, finishRoom, roomPrompt } from './rooms.mjs';
import {
  developerArea,
  validateScope,
  runScoped,
  bind,
  scopeList,
  gameRoot,
  unityRoot,
} from '@studio/workspace';

function field(value, length, label) {
  check(
    typeof value === 'string' && value.trim() && value.length <= length && !value.includes('\0'),
    label + '을(를) 확인해 주세요.',
  );
  return value.trim();
}
function agentConfig({ provider = 'codex', model = '', effort = '' }) {
  check(['codex', 'claude'].includes(provider), '사용할 CLI를 선택하세요.');
  check(
    typeof model === 'string' && (model === '' || /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(model)),
    '모델 ID는 영문이나 숫자로 시작하고 영문, 숫자, 점, 밑줄, 붙임표만 96자까지 사용할 수 있습니다.',
  );
  check(
    effort === '' || (provider === 'codex' && ['low', 'medium', 'high', 'xhigh'].includes(effort)),
    'Codex 직원의 추론 강도를 확인하세요. Claude에서는 기본값만 사용할 수 있습니다.',
  );
  return { provider, model, effort };
}
function speakers(project, ids) {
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

const overlaps = (a, b) => a === b || a.startsWith(b + sep) || b.startsWith(a + sep);
function folder(input) {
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
function editGuard(root) {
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
  constructor(file, deps = {}) {
    this.db = new DatabaseSync(file);
    this.db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, kind TEXT, data TEXT)',
    );
    this.saveRow = this.db.prepare('INSERT OR REPLACE INTO items (id,kind,data) VALUES (?,?,?)');
    this.rows = this.db.prepare('SELECT data FROM items WHERE kind=?');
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
    this.onChange = deps.onChange;

    this.runners = new Map();
    this.writerJobs = new Map();
    this.generation = 0;
    this.modified = new Map();
    this.stopping = false;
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
  desk(p, role) {
    const desk = deskFolder(this.workspaces, p, role);
    if (desk.scope) check(!editGuard(p.path) && !gameRoot(p), '이 폴더는 검토 전용입니다.');
    return desk;
  }
  read(kind) {
    return this.rows.all(kind).map((x) => JSON.parse(x.data));
  }
  save(kind, value) {
    this.saveRow.run(value.id, kind, JSON.stringify(value));
    this.generation++;
    this.modified.set(value.id, this.generation);
    this.onChange?.(this.generation);
  }
  describe(p, previous) {
    furnish(p, previous);
    p.game = gameRoot(p);
    p.unityRoot = p.game ? unityRoot(p) : '';
    p.git = existsSync(join(p.path, '.git'));
    p.guard = editGuard(p.path);
    p.areas = scopeList(p);
    for (const r of [...p.roles, ...p.custom]) {
      r.reportSpec = Object.hasOwn(p.reportSpecs ?? {}, r.id) ? p.reportSpecs[r.id] : '';
      // Imported roles are replaced on reload. Keep overrides keyed by project and role ID.
      const provider = Object.hasOwn(p.providers ?? {}, r.id) ? p.providers[r.id] : r.provider;
      const settings = Object.hasOwn(p.modelSettings ?? {}, r.id) ? p.modelSettings[r.id] : r;
      Object.assign(r, agentConfig({ provider, model: settings.model, effort: settings.effort }));
    }
  }
  available(p, id, selection) {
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
    this.onChange?.(this.generation + 1);
    this.generation++;
    return this.connection;
  }
  project(id) {
    const project = this.projects.find((p) => p.id === id);
    check(project, '등록된 프로젝트를 먼저 선택하세요.');
    return project;
  }
  async createWritersRoom(sourceProjectId) {
    const source = this.project(sourceProjectId);
    const found = source.writerSourceId
      ? source
      : this.projects.find((p) => p.writerSourceId === source.id);
    if (found) {
      check(folder(found.path) === found.path, '작가실 폴더 위치가 변경됐습니다.');
      verifyWriter(found);
      return found.id;
    }
    if (this.writerJobs.has(source.id)) return this.writerJobs.get(source.id).done;
    check(folder(source.path) === source.path, '프로젝트 경로가 변경됐습니다.');
    const job = {};
    job.done = setupWriters(source, this.projects, (data) => {
      job.path = data.path;
      return this.register(data, source.id);
    });
    this.writerJobs.set(source.id, job);
    try {
      return await job.done;
    } finally {
      this.writerJobs.delete(source.id);
    }
  }
  checkRegistration(path, writerSourceId) {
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
  async register(data, writerSourceId) {
    const path = folder(data.path);
    this.checkRegistration(path, writerSourceId);
    const roles = await this.deps.readRoster(path);
    this.checkRegistration(path, writerSourceId);
    const p = {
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
  async reload(p) {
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
  addRole(p, data) {
    const name = field(data.name, 40, '직원 이름');
    check(![...p.roles, ...p.custom].some((r) => r.name === name), '같은 이름의 직원이 있습니다.');
    const parent = data.parentId
      ? [...p.roles, ...p.custom].find((r) => r.id === data.parentId && !r.parentId)
      : null;
    check(!data.parentId || parent, '상위 직군을 선택하세요.');
    check(!parent || !data.canWrite || parent.canWrite, '상위 직군보다 큰 권한을 부여할 수 없습니다.');
    const role = {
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
      if (dest.seats[desired.index] !== role.id)
        configureBuilding(p, {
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
  handleEntry(p, d) {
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
  handleRoom(p, d) {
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
        this.available(p, id, Object.hasOwn(models, id) ? models[id] : undefined);
      }
      const mode = d.mode ?? (fresh && ids.length > 1 ? 'independent' : 'discussion');
      check(['independent', 'discussion'].includes(mode), '회의 방식을 선택하세요.');
      startRound(room, ids, field(d.text, 8000, '대화 내용'), mode);
      room.models = models;
    }
    this.save('room', room);
    if (fresh) this.rooms.push(room);
    if (fresh || d.action === 'say') this.pump();
    return room.id;
  }
  hasRelatedWrite(p) {
    return this.tasks.some(
      (t) => active(t) && t.runs.at(-1)?.write && overlaps(this.project(t.projectId).path, p.path),
    );
  }
  manuscript(data) {
    const p = this.project(data?.projectId);
    check(p.writerSourceId && !editGuard(p.path), '등록된 작가실을 선택하세요.');
    // Scoped publication checks its entire input folder for conflicts.
    // Editing a different shelf does not perturb the running task.
    const conflicts = (item) =>
      active(item) &&
      item.projectId === p.id &&
      (!item.scope || (typeof data.path === 'string' && data.path.startsWith(item.scope + '/')));
    const busy =
      this.tasks.some((t) => t.runs.at(-1)?.write && conflicts(t)) ||
      this.missions.some((m) => (m.editorId || m.develop) && conflicts(m));
    return this.manuscripts.request(p, data, busy);
  }
  async action(d) {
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
    if (['handoff', 'mergeFile', 'declineFile'].includes(d.action)) return handoff(this, p, d);
    if (['approveMerge', 'discardTrees'].includes(d.action)) return this.production.dev.decide(p, d);
    if (['look', 'seat', 'floor', 'renameFloor', 'decorate', 'extend', 'editRoom'].includes(d.action)) {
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
    if (['stopMission', 'checkMission'].includes(d.action)) return this.production.stop(p, d);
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
    if (['bind', 'provider'].includes(d.action)) {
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
    if (['entry', 'settle', 'void'].includes(d.action)) return this.handleEntry(p, d);
    if (['room', 'say', 'stopRoom', 'invite'].includes(d.action)) return this.handleRoom(p, d);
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
    const mission = t.missionId && this.missions.find((m) => m.id === t.missionId);
    check(!mission?.develop, '개발 업무는 총괄 현황에서 확인하고 반영하세요.');
    check(
      !mission || !active(mission),
      '팀 운영 중에는 총괄 현황에서 전체 중지할 수 있습니다. 개별 피드백은 종합보고 후에 남겨 주세요.',
    );
    const run = t.runs.at(-1);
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
      this.queue(
        t,
        p,
        role,
        d.write === true,
        field(d.feedback, 8000, '피드백'),
        d.desk === true && d.write === true,
      );
    } else throw new InputError('알 수 없는 요청입니다.');
    if (t.summary && mission && d.action === 'accept') {
      mission.status = t.status;
      this.production.save(mission);
    }
    return t.id;
  }
  submit(p, roleId, title, request, extra = {}, write = false) {
    const role = [...p.roles, ...p.custom].find((r) => r.id === roleId);
    check(role, '담당자를 다시 확인하세요.');
    const t = {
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
    t.number = t.control ? 0 : this.tasks.filter((item) => !item.control).length + 1;
    this.queue(t, p, role, write, '');
    return t.id;
  }
  queue(t, p, role, write, feedback, useDesk = false) {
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
      const dest = this.desk(p, role);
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
    const run = {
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
    this.save('task', t);
    if (run.version === 1) this.tasks.push(t);
    this.pump();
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
      const run = t.runs?.at(-1);
      const role = run ? t.roleId : t.pendingRoleIds[0];
      const write = run?.write === true;
      const shared =
        t.desk && this.projects.some((other) => other.id !== p.id && overlaps(other.path, p.path));
      const path =
        t.workPath ||
        (t.desk && !shared ? deskFolder(this.workspaces, p, run.role, false).root : p.path);
      const busy = [...this.runners.values()].some(
        (x) =>
          (overlaps(path, x.path) && (x.write || write)) ||
          (x.role === role && overlaps(p.path, x.projectPath)),
      );
      if (busy) continue;
      const controller = new AbortController();
      const running = { controller, write, role, path, projectPath: p.path };
      this.runners.set(t.id, running);
      if (run) {
        t.status = run.status = 'running';
        t.updated = run.started = now();
        this.save('task', t);
      } else {
        t.activeRoleId = t.pendingRoleIds.shift();
        t.status = 'running';
        t.progress = '답변을 준비하고 있습니다.';
        t.updated = now();
        this.save('room', t);
      }
      const job = run
        ? this.execute(t, p, run, controller.signal)
        : this.speak(t, p, controller.signal);
      running.done = job.finally(() => {
        this.runners.delete(t.id);
        this.production.completed(t);
        this.pump();
      });
    }
  }
  async speak(room, project, signal) {
    let privateRoot;
    const base = [...project.roles, ...project.custom].find((r) => r.id === room.activeRoleId);
    const speaker =
      base && Object.hasOwn(room.models ?? {}, base.id) ? { ...base, ...room.models[base.id] } : base;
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
      else finishRoom(room, 'failed', String(error.message).slice(0, 1200));
    }
    if (privateRoot) rmSync(privateRoot, { recursive: true, force: true });
    this.save('room', room);
  }
  async execute(t, p, run, signal) {
    try {
      check(folder(p.path) === p.path, '프로젝트 경로가 변경됐습니다.');
      const desk = t.desk ? this.desk(p, run.role) : null;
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
      const options = {
        cwd,
        model: run.role.model,
        effort: run.role.effort,
        prompt:
          t.control || t.audit || t.handoff
            ? prompt
            : prompt + '\n\n' + viewerPrompt(run.role, run.write),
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
      const worker = t.missionId && !t.control && !t.summary && run.version === 1;
      this.finish(t, worker ? 'submitted' : 'review');
    } catch (e) {
      this.finish(
        t,
        signal.aborted ? 'cancelled' : 'failed',
        signal.aborted
          ? '디렉터가 중지했습니다. 중지 전 변경 사항은 유지됩니다.'
          : String(e.message).slice(0, 1200),
      );
    }
  }
  log(t, event) {
    if (t.status !== 'running') return;
    const run = t.runs.at(-1);
    run.events.push({ time: now(), kind: event.kind, text: String(event.text).slice(0, 800) });
    if (run.events.length > 80) run.events.shift();
    t.updated = now();
    this.save('task', t);
  }
  finish(t, status, error = '') {
    const run = t.runs.at(-1);
    run.status = t.status = status;
    run.ended = t.updated = now();
    run.error = error;
    this.save('task', t);
  }
  snapshot(since = -1) {
    const delta = Number.isSafeInteger(since) && since >= 0 && since <= this.generation;
    const changed = (item) => !delta || (this.modified.get(item.id) || 0) > since;
    return {
      delta,
      generation: this.generation,
      connection: this.connection,
      models: this.models,
      claude: this.claude,
      projects: this.projects
        .filter(changed)
        .map(({ roles, custom, writerIdentity: _identity, ...p }) => ({
          ...p,
          roles: [...roles, ...custom].map(({ instructions: _hidden, ...r }) => ({
            ...r,
            folder: deskFolder(this.workspaces, { ...p, roles, custom }, r, false),
            developmentArea: p.git && !p.writerSourceId ? developerArea(p, r) : '',
          })),
        })),
      missions: this.missions.filter(changed).sort((a, b) => b.updated.localeCompare(a.updated)),
      tasks: this.tasks
        .filter((t) => !t.control && changed(t))
        .map(({ runs, ...t }) => ({
          ...t,
          runs: runs.map(({ role, ...run }) => ({ ...run, ...agentConfig(role ?? {}) })),
        }))
        .sort((a, b) => b.updated.localeCompare(a.updated)),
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
