export interface CliLookup {
  workspace?: string;
  platform?: string;
  arch?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  node?: string;
  electron?: string;
  lookup?: (path: string, executable: boolean) => string | undefined;
}
export interface LocalCli {
  command: string;
  prefix: string[];
  env: NodeJS.ProcessEnv;
}
export interface CliStatus {
  connected: boolean;
  pending?: boolean;
  error?: string;
  auth?: string;
  version?: string;
}
export interface AgentEvent {
  kind: string;
  text: string;
}
export interface AgentRequest {
  cwd: string;
  prompt: string;
  imagePaths?: string[];
  write?: boolean;
  model?: string;
  effort?: string;
  signal?: AbortSignal;
  onEvent?: (event: AgentEvent) => void;
}
export interface AgentResult {
  report: string;
  usage?: Record<string, number> | null;
  threadId?: string;
}
export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  canWrite: boolean;
  instructions: string;
}
export interface PromptInput {
  project: { name: string; path: string };
  role: Pick<RoleDefinition, 'name' | 'id' | 'instructions' | 'canWrite'>;
  title: string;
  request: string;
  feedback?: string;
  previousReport?: string;
  write?: boolean;
}
export interface AgentGateway {
  readRoster: (root: string) => Promise<RoleDefinition[]>;
  runClaude: (options: AgentRequest) => Promise<AgentResult>;
  runCodex: (options: AgentRequest) => Promise<AgentResult>;
  claudeStatus: () => Promise<CliStatus>;
  codexStatus: () => Promise<CliStatus>;
}
export type AbortStream = (error: Error) => void;
export interface CodexEvent {
  type: string;
  thread_id?: string;
  message?: string;
  usage?: Record<string, number>;
  item?: { type: string; status?: string; phase?: string; text?: string };
}
export interface ClaudeEvent {
  type: string;
  subtype?: string;
  mcp_servers?: unknown[];
  tools?: string[];
  message?: { content?: { type: string; name: string }[] };
  is_error?: boolean;
  session_id?: string;
  result?: string;
  usage?: Record<string, number>;
}
export interface StreamOptions<Event> {
  cli: LocalCli;
  args: string[];
  cwd: string;
  prompt: string;
  signal?: AbortSignal;
  label: string;
  handle: (event: Event, stop: AbortStream) => void;
}
