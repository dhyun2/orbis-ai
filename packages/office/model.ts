import type { Floor, Interior, Look, Provider } from '@studio/contracts';
import type { ComponentType } from 'react';

// Views accept only the data they render. No dependency on the engine's task
// storage, prompts, or mutations; all actions go back to the host by ID.
export interface OfficeRole {
  id: string;
  name: string;
  description?: string;
  provider?: Provider;
  model?: string;
  parentId?: string;
  look?: Look;
}
export interface OfficeTask {
  id: string;
  roleId: string;
  status: string;
  title: string;
  request?: string;
  runs?: readonly { report?: string; error?: string; events?: readonly { text: string }[] }[];
}
export interface Tenant {
  projectId: string;
  name: string;
  writer: boolean;
  floor: Floor;
  roles: (OfficeRole | null)[];
}
export interface Activity {
  current?: OfficeTask;
  record?: OfficeTask;
  label?: string;
  excerpt?: string;
  chat?: boolean;
  active?: boolean;
  review?: boolean;
}
export interface Station extends Activity {
  role: OfficeRole | null;
  index: number;
  seatNo: number;
}
export type Occupant = OfficeRole | null;
export interface FocusSeat {
  index: number;
  nonce: number;
  floorId?: string;
  id?: string;
}

export interface StaffActions {
  onRole: (id: string) => void;
  onTask: (id: string) => void;
  onChat: (id: string) => void;
  onAssign: (id: string) => void;
  onResearch: (id: string) => void;
  onSeat: (index: number) => void;
}
export interface LiveTable {
  id: string;
  title: string;
  roleIds: string[];
  speaker: string;
  participants: OfficeRole[];
}
export interface PlazaProps {
  onNavigate: () => void;
  tenants: Tenant[];
  projectId: string;
  otherActivity: ReadonlyMap<
    string,
    { tasks: OfficeTask[]; mission?: { id: string }; meeting?: LiveTable }
  >;
  onOfficeAction: OfficeAction;
  onSelectCompany: (suite: Suite) => void;
  onMeeting: () => void;
  onLift: () => void;
  quiet: boolean;
  directRoleId?: string;
  onLeaveDesk?: () => void;
  questions?: ReadonlyMap<string, string>;
  watchingMeeting?: boolean;
  focusSeat: FocusSeat | null;
  viewRoom: { index: number } | null;
}
export interface OfficeProps extends StaffActions, PlazaProps {
  floorIndex: number;
  roles: Occupant[];
  tasks: OfficeTask[];
  onFallback: () => void;
  onDecorate: (index: number) => void;
  occupants: OfficeRole[];
  speaker?: string;
  interiors: Interior[];
  wings: readonly string[];
}
export type OfficeAction = (
  suite: Suite,
  ...command:
    | ['seat' | 'decorate', number]
    | ['mission' | 'room' | 'profile' | 'chat' | 'research' | 'task', string]
) => void;
export interface Point {
  x: number;
  y: number;
}
export interface Slot extends Point {
  index: number;
}
export interface Desk extends Slot {
  lead?: boolean;
  key: string;
  projectId: string;
  role: Occupant;
  occupied: boolean;
  approach: Point;
}
export interface SuiteRoom extends Slot {
  width?: number;
  hidden?: boolean;
  reflected?: boolean;
  style: Interior;
  desks: Desk[];
}
export interface Suite extends Tenant {
  x: number;
  width: number;
  rooms: SuiteRoom[];
}
export interface DeskActivity extends Desk, Activity {
  suite: Suite;
  company: string;
  away: boolean;
}

export interface NearbyProps extends StaffActions {
  station?: Station | null;
  nearMeeting: boolean;
  onMeeting: () => void;
  in3D?: boolean;
}
export interface LegacyProps extends OfficeProps {
  nearby: ComponentType<NearbyProps>;
  capacity: number;
  seatOffset: number;
  available: boolean[];
}
export type BoxPainter = (
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  color: string,
  angle?: number,
) => void;
export interface WorldPoint {
  x: number;
  z: number;
}
export type LocationId = number | 'room' | 'lift';
export type Rect = [number, number, number, number];
export type PaintSurface = Pick<CanvasRenderingContext2D, 'fillRect' | 'fillStyle'>;
