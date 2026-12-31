// Data crossing the desktop boundary. Internal capabilities (process handles,
// private prompts, SQLite statements) must never be part of a UI projection.
export type Provider = 'codex' | 'claude';
export type Effort = '' | 'low' | 'medium' | 'high' | 'xhigh';
export interface AgentConfig {
  provider: Provider;
  model: string;
  effort: Effort;
}
export interface ModelChoice {
  id: string;
  name: string;
  efforts?: Effort[];
}
export interface Connection {
  connected: boolean;
  pending?: boolean;
  auth?: string;
  version?: string;
  error?: string;
  bin?: string;
}
export interface Look {
  animal: string;
  outfit: string;
  color: string;
}
export interface Interior {
  name: string;
  theme: 'forest' | 'sunset' | 'lilac' | 'ocean' | 'library' | 'midnight';
  floor: 'wood' | 'tile' | 'walnut' | 'birch';
  accent: string;
  rug: boolean;
  left: Furniture;
  right: Furniture;
  removed?: boolean;
}
export type Furniture = 'plant' | 'shelf' | 'arcade' | 'vending' | 'lamp' | 'cat' | 'empty';
export interface Floor {
  id: string;
  name: string;
  seats: (string | null)[];
  wings: ('left' | 'right')[];
  rooms: Interior[];
  revision?: number;
}
export interface Folder {
  root: string;
  scope: string;
}
export interface Role extends AgentConfig {
  persona?: string;
  id: string;
  name: string;
  description: string;
  canWrite: boolean;
  parentId?: string;
  look: Look;
  folder: Folder;
  reportSpec: string;
  developmentArea: string;
  custom?: boolean;
}
export interface Project {
  mapMasterId?: string;
  id: string;
  name: string;
  path: string;
  roles: Role[];
  floors: Floor[];
  guard: string;
  game: boolean;
  git: boolean;
  created: string;
  bindings?: { path: string; id: string }[];
  areas: { path: string; ids: string[] }[];
  writerSourceId?: string;
}
export interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  cached_input_tokens?: number;
}
export type Status =
  | 'waiting'
  | 'running'
  | 'queued'
  | 'submitted'
  | 'review'
  | 'accepted'
  | 'failed'
  | 'cancelled';
export interface ReportItem {
  type: 'file' | 'image' | 'link';
  title: string;
  caption?: string;
  url?: string;
  path?: string;
  size?: number;
  preview?: 'image' | 'text' | 'none';
  error?: string;
}
export interface Run extends AgentConfig {
  discussion?: { roomId: string; peerId: string; peerName: string };
  gameWork?: { cwd: string; area: string; base: string; dirty: boolean };
  recovery?: { verifiedAt: string; note: string };
  team?: { stage: 'planning' | 'question' | 'working' | 'summary'; taskIds: string[] };
  version: number;
  created: string;
  started?: string;
  ended?: string;
  acceptedAt?: string;
  status: Status;
  write: boolean;
  feedback: string;
  events: { kind: string; time: string; text: string }[];
  usage?: Usage | null;
  report?: string;
  error?: string;
  items?: ReportItem[];
  warnings?: string[];
  threadId?: string;
}
export interface Handoff {
  sourceId: string;
  sourceTitle: string;
  sourceName: string;
  version: number;
  index: number;
  filename: string;
  scope: string;
  status: 'pending' | 'agreed' | 'rejected' | 'declined' | 'merged';
  reason?: string;
  size: number;
  sha256: string;
  decidedAt?: string;
}
export interface Task {
  leadTaskId?: string;
  id: string;
  projectId: string;
  roleId: string;
  roleName: string;
  title: string;
  request: string;
  scope: string;
  desk?: boolean;
  created: string;
  updated: string;
  number: number;
  runs: Run[];
  status: Status;
  acceptedAt?: string;
  missionId?: string;
  development?: boolean;
  control?: boolean;
  audit?: boolean;
  summary?: boolean;
  handoff?: Handoff;
}
export type Mode = 'independent' | 'discussion';
export interface Message extends Partial<AgentConfig> {
  images?: { id: string; name: string }[];
  question?: boolean;
  assignedRoleId?: string;
  delivery?: { taskId: string; version: number; phase: 'assigned' | 'report' };
  id: string;
  roleId: string;
  name: string;
  mode: Mode | 'dispatch';
  time: string;
  text: string;
  usage?: Usage | null;
  moderator?: boolean;
}
export interface Room {
  discussionTaskId?: string;
  question?: { roleId: string; text: string; messageId: string; taskId?: string };
  id: string;
  projectId: string;
  title: string;
  roleIds: string[];
  messages: Message[];
  status: 'idle' | 'running' | 'queued' | 'failed' | 'cancelled';
  activeRoleId: string;
  pendingRoleIds: string[];
  progress: string;
  updated: string;
  mode?: Mode;
  models?: Record<string, AgentConfig>;
  managed?: boolean;
  missionId?: string;
  error?: string;
}
export interface Entry {
  id: string;
  projectId: string;
  taskId?: string;
  type: 'income' | 'expense' | 'pending' | 'opening';
  amount: number;
  date: string;
  note: string;
  settledAt?: string;
  dueDate?: string;
  void?: boolean;
}
export type Stage =
  | 'planning'
  | 'independent'
  | 'discussion'
  | 'assigning'
  | 'preparing'
  | 'working'
  | 'testing'
  | 'auditing'
  | 'summarizing'
  | 'merged';
export interface Mission {
  id: string;
  projectId: string;
  title: string;
  request: string;
  created: string;
  updated: string;
  status: Status;
  stage: Stage;
  roleIds: string[];
  taskIds: string[];
  roomId?: string;
  events: { time: string; stage: Stage; text: string }[];
  checks: {
    time: string;
    stage: Stage;
    kind: string;
    rows: { id: string; status: string; activity: string; stale?: boolean }[];
    text: string;
  }[];
  checkCount: number;
  interval: number;
  limit: number;
  reason?: string;
  decision?: string;
  reportId?: string;
  error?: string;
  partial?: number;
  usage: Usage[];
  develop: boolean;
  editorId: string;
  scope: string;
  staffFolders?: Record<string, string>;
  areas?: Record<string, string>;
  trees?: {
    root: string;
    workers: { roleId: string; path: string }[];
    candidate: string;
    base: string;
    branch: string;
    dirty: boolean;
  };
  changes?: {
    files: { roleId: string; path: string; status: 'A' | 'M' | 'D' }[];
    diff: string;
    truncated: boolean;
  };
  quality?: {
    passed: boolean;
    checks: { name: string; passed: boolean; durationMs: number; output: string }[];
  };
  auditId?: string;
  audit?: { passed: boolean; summary: string };
  release?: 'ready' | 'merging' | 'merged' | 'discarded' | 'blocked' | 'building' | 'reviewing';
  blocker?: string;
  approval?: string;
  approvedAt?: string;
  merged?: { kind: 'patch' | 'fast-forward'; commit?: string };
  cleaned?: boolean;
  cleanupKey?: string;
  cleanupError?: string;
}
export interface Snapshot {
  generation: number;
  delta: boolean;
  connection: Connection;
  claude: Connection;
  models: ModelChoice[];
  projects: Project[];
  tasks: Task[];
  rooms: Room[];
  entries: Entry[];
  missions: Mission[];
}
export type Origin = 'human' | 'ai' | 'unknown';
export interface Span {
  start: number;
  end: number;
  kind: Origin;
}
