import {
  check,
  validLook,
  type Mission,
  type Project,
  type Role,
  type Task,
  type Handoff,
} from '@studio/contracts';
import { developerArea } from '@studio/workspace';
import { agentConfig, type EngineMission, type EngineProject, type EngineTask } from './domain.ts';
import { deskFolder } from './folders.ts';

// Project and run records carry private prompts, duplicated settings and local
// paths. Build each public view only after filtering by the requested generation.
export function projectSnapshot(project: EngineProject, workspaces: string): Project {
  const {
    roles,
    custom,
    writerIdentity: _identity,
    providers: _providers,
    modelSettings: _settings,
    reportSpecs: _specs,
    unityRoot: _unity,
    ...p
  } = project;
  return {
    ...p,
    roles: [...roles, ...custom].map(({ instructions: _hidden, ...r }): Role => {
      check(validLook(r.look), '직원 외형을 확인하세요.');
      return {
        ...r,
        ...agentConfig(r),
        look: r.look,
        reportSpec: r.reportSpec ?? '',
        folder: deskFolder(workspaces, project, r, false),
        developmentArea: p.git && !p.writerSourceId ? developerArea(project, r) : '',
      };
    }),
  };
}

function publicHandoff({
  identity: _identity,
  ...review
}: NonNullable<EngineTask['handoff']>): Handoff {
  return review;
}

export function taskSnapshot({
  runs,
  handoff,
  workPath: _path,
  area: _area,
  origin: _origin,
  ...task
}: EngineTask): Task {
  return {
    ...task,
    ...(handoff ? { handoff: publicHandoff(handoff) } : {}),
    runs: runs.map(({ role, ...run }) => ({ ...run, ...agentConfig(role ?? {}) })),
  };
}

// Keep the user-facing approval token. Git indexes, verification tokens and
// filesystem identity data belong only to the local merge operation.
export function missionSnapshot({
  trees,
  changes,
  candidateIds: _candidates,
  controlId: _control,
  ended: _ended,
  ...mission
}: EngineMission): Mission {
  const view: Mission = mission;
  if (trees) {
    const { root, workers, candidate, base, branch, dirty } = trees;
    view.trees = { root, workers, candidate, base, branch, dirty };
  }
  if (changes) {
    const { files, diff, truncated } = changes;
    view.changes = { files, diff, truncated };
  }
  return view;
}
