import type { StudioRequest, StudioAction, CommandPayload } from '@studio/contracts/ipc';
import type {
  Project,
  Role,
  Snapshot,
  Connection,
  Room,
  Task,
  Mission,
  Entry,
} from '@studio/contracts';

export type Page =
  | 'home'
  | 'production'
  | 'chat'
  | 'tasks'
  | 'reports'
  | 'workspace'
  | 'manuscripts'
  | 'research'
  | 'people'
  | 'money'
  | 'settings';
export type ModalType =
  | 'more'
  | 'person'
  | 'floor'
  | 'lift'
  | 'interior'
  | 'writerStart'
  | 'seat'
  | 'look'
  | 'detail'
  | 'task'
  | 'role'
  | 'project'
  | 'switch'
  | 'entry';
export type Preset = { title?: string; request?: string; scope?: string; develop?: boolean };
export interface ModalDetails {
  id?: string;
  version?: number;
  roleId?: string;
  floorId?: string;
  parentId?: string;
  index?: number;
  seat?: { floorId: string; index: number };
  start?: number;
  onDone?: (index: number) => void;
  preset?: Preset;
}
export type Api = <T>(request: StudioRequest) => Promise<T>;
type Mutation = Exclude<
  StudioAction,
  'chatImage' | 'state' | 'artifact' | 'openDesk' | 'manuscript' | 'preview' | 'tree'
>;
export type ActionResult<A extends Mutation = Mutation> = A extends 'choose'
  ? { path: string; state?: never }
  : A extends 'refresh' | 'reportSpec' | 'provider' | 'bind' | 'reload'
    ? { state: Snapshot; id?: never }
    : { state: Snapshot; id: string };
export type Act = <A extends Mutation>(
  action: A,
  values: CommandPayload<A>,
  after?: (r: ActionResult<A>) => void,
) => Promise<ActionResult<A> | undefined>;
export type Select = (id: string) => void;
export type ActiveProject = Project & { claude: Connection; models: Snapshot['models'] };
export type Meeting = Pick<Task, 'roleId' | 'title' | 'id'> & {
  status: string;
  request?: string;
  runs?: never;
};
export interface AppContext {
  p: ActiveProject;
  conn: Connection;
  claude: Connection;
  entries: Entry[];
  rooms: Room[];
  tasks: Task[];
  running: Task[];
  review: Task[];
  meetings: Meeting[];
  missions: Mission[];
  missionId: string;
  direct: string;
  closeDirect: () => void;
  floorId: string;
  onMeeting: () => void;
  onRoom: Select;
  onMission: Select;
  visit: Select;
  editManuscript: Select;
  chat: Select;
  research: Select;
  api: Api;
  act: Act;
  open: (type: ModalType | null, details?: ModalDetails) => void;
  go: (page: Page) => void;
  show: (message: string) => void;
  busy: boolean;
  assign: (id?: string, preset?: Preset) => void;
  person: Select;
  detail: (id: string, version?: number) => void;
}
export type Props<K extends keyof AppContext> = Pick<AppContext, K>;
export type TeamMember = { role: Role };
