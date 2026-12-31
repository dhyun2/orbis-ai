import type { StudioRequest } from '@studio/contracts/ipc';

export type EngineAction = Exclude<
  StudioRequest,
  { action: 'chatImage' | 'state' | 'choose' | 'tree' | 'preview' | 'openDesk' | 'artifact' | 'manuscript' }
>;
export type Command<A extends EngineAction['action']> = Extract<EngineAction, { action: A }>;
export type BuildingChange = Command<
  'look' | 'seat' | 'floor' | 'renameFloor' | 'decorate' | 'extend' | 'editRoom'
>;
export type RoomChange = Command<'say' | 'room' | 'invite' | 'stopRoom'>;
export type LedgerChange = Command<'entry' | 'settle' | 'void'>;
export type HandoffChange = Command<'handoff' | 'mergeFile' | 'declineFile'>;
export type UpdateOnly = Command<'refresh' | 'reportSpec' | 'provider' | 'bind' | 'reload'>;
export type IdAction = Exclude<EngineAction, UpdateOnly>;
