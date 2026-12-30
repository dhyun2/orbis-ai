// Only the capabilities needed for file operations cross this boundary.
// The workspace never receives credentials, prompts from other jobs, or UI state.
export interface WorkspaceRole {
  id: string;
  name?: string;
  canWrite?: boolean;
  provider?: string;
}
export interface ProjectScope {
  path: string;
  game?: boolean;
  guard?: string;
  unityRoot?: string;
  writerSourceId?: string;
  bindings?: { id: string; path: string }[];
}
export interface Workspace extends ProjectScope {
  roles: WorkspaceRole[];
  custom: WorkspaceRole[];
}
export interface ScopedWrite {
  verify(): void;
  publish(path: string, bytes: Buffer, originalHash?: string): void;
}
export interface ScopedInput {
  prompt: string;
  deskLabel?: string;
  signal?: AbortSignal;
}
export interface ChangeFile {
  path: string;
  roleId: string;
  status: 'A' | 'M' | 'D';
}
export interface WorktreePlan {
  root: string;
  missionId: string;
  folder: string;
  base: string;
  branch: string;
  dirty: boolean;
  snapshot: string;
  original: string;
  nonce: string;
  links: Record<string, string>;
  workers: { roleId: string; path: string }[];
  candidate: string;
  baselineIndex?: string;
}
export interface Changes {
  tree: string;
  files: ChangeFile[];
  diff: string;
  truncated: boolean;
  index: string;
  token: string;
}
export interface QualityCheck {
  name: string;
  passed: boolean;
  output: string;
  durationMs: number;
}
export interface Quality {
  passed: boolean;
  checks: QualityCheck[];
}
