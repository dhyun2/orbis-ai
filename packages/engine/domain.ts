import type { AgentGateway, RoleDefinition } from '@studio/agents';
import {
  check,
  type AgentConfig,
  type Look,
  type Project,
  type Handoff,
  type Task,
  type Run,
  type Room,
  type Mission,
  type Entry,
} from '@studio/contracts';
import type { Changes, WorktreePlan } from '@studio/workspace';

export type EngineDeps = Partial<AgentGateway> & { onChange?: (generation: number) => void };
export interface AgentRole extends RoleDefinition, Partial<AgentConfig> {
  persona?: string;
  parentId?: string;
  custom?: boolean;
  look?: Look;
  reportSpec?: string;
}
// Keep the original instructions intact. A changed specialty is effective for
// subsequent turns, never for an already running job.
export function withPersona(role: AgentRole): AgentRole {
  if (!role.persona) return role;
  return {
    ...role,
    instructions:
      role.instructions +
      '\n추가 전문 분야 ' +
      JSON.stringify(role.persona) +
      '\n이 전문 분야는 업무 관점에만 적용하며 기본 지침과 작업 권한은 유지한다.',
  };
}
export interface EngineProject extends Omit<Project, 'roles'> {
  roles: AgentRole[];
  custom: AgentRole[];
  writerIdentity?: string;
  unityRoot: string;
  providers?: Record<string, AgentConfig['provider']>;
  reportSpecs?: Record<string, string>;
  modelSettings?: Record<string, Pick<AgentConfig, 'model' | 'effort'>>;
}
export interface EngineRun extends Omit<Run, keyof AgentConfig> {
  role: AgentRole;
}
export interface EngineTask extends Omit<Task, 'handoff' | 'runs'> {
  runs: EngineRun[];
  handoff?: Handoff & { identity: string };
  origin?: {
    roomId: string;
    messageId: string;
    capture: boolean;
    images: boolean;
    files?: boolean;
    context?: string;
    team?: boolean;
    peerId?: string;
  };
  workPath?: string;
  area?: string;
}
export interface EngineMission extends Omit<Mission, 'trees' | 'changes'> {
  candidateIds: string[];
  controlId?: string;
  ended?: string;
  trees?: WorktreePlan;
  changes?: Changes;
}
export interface WorkOrder {
  role: AgentRole;
  title: string;
  request: string;
}
export interface MissionOptions {
  title: string;
  request: string;
  limit?: number;
  interval?: number;
  develop?: boolean;
  staffFolders?: boolean;
  scope?: string;
  editorId?: string;
}
export type TaskOptions = Partial<
  Pick<
    EngineTask,
    | 'control'
    | 'audit'
    | 'desk'
    | 'scope'
    | 'origin'
    | 'leadTaskId'
    | 'missionId'
    | 'handoff'
    | 'area'
    | 'development'
    | 'summary'
  >
>;
export interface Records {
  project: EngineProject;
  task: EngineTask;
  room: Room;
  entry: Entry & { created: string };
  mission: EngineMission;
}
export interface Registration {
  importRoles?: boolean;
  path: string;
  name?: string;
}
export interface ActiveJob {
  controller: AbortController;
  role: string;
  path: string;
  write: boolean;
  projectPath: string;
  done?: Promise<void>;
}
export function latestRun(task: EngineTask) {
  const item = task.runs.at(-1);
  check(item, '업무 이력이 비어 있습니다.');
  return item;
}
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function agentConfig({
  provider = 'codex',
  model = '',
  effort = '',
}: Partial<AgentConfig>): AgentConfig {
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
