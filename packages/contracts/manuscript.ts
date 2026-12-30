import type { Span, Origin, Provider } from './domain.ts';
export interface RevisionDetails {
  kind: Origin;
  note: string;
  author?: string;
  source?: { path: string; commit: string; sourceHash: string; note: string };
  attribution?: Span;
  restoreVersion?: number;
  external?: boolean;
  declared?: boolean;
  taskId?: string;
  taskNumber?: number;
  taskTitle?: string;
  request?: string;
  feedback?: string;
  runVersion?: number;
  roleId?: string;
  roleName?: string;
  provider?: Provider;
  model?: string;
  missionId?: string;
}
export interface HistoryItem extends RevisionDetails {
  version: number;
  at: string;
  hash: string;
}
export interface Revision extends HistoryItem {
  text: string;
  spans: Span[];
}
export interface RevisionView extends Revision {
  path: string;
  history: HistoryItem[];
}
export interface DiskEntry {
  path: string;
  bytes: number;
  modified: string;
}
export interface ManuscriptList {
  files: (DiskEntry & { version: number })[];
}
export interface ManuscriptArchive {
  path: string;
  versions: Revision[];
}
