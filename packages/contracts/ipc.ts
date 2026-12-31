// This entry is imported at runtime only by Electron main. Importing types in the
// renderer is free. Putting Zod behind this subpath keeps it out of UI chunks.
import * as z from 'zod/mini';
const text = z.string();
const bounded = (max: number) => text.check(z.maxLength(max));
const nonempty = (max: number) => text.check(z.minLength(1), z.maxLength(max));
const id = nonempty(160);
const flag = z.optional(z.boolean());
const num = z.int().check(z.gte(0));
const scope = { projectId: id };
const target = { ...scope, id };
const versioned = { ...target, version: num };
const employee = { ...scope, roleId: id };
const settings = {
  provider: z.optional(z.enum(['codex', 'claude'])),
  model: z.optional(bounded(96)),
  effort: z.optional(z.enum(['', 'low', 'medium', 'high', 'xhigh'])),
};
const look = z.object({ animal: id, outfit: id, color: id });
const location = { floorId: id, index: num };
const roleIds = z.array(id).check(z.maxLength(6));
const message = {
  images: z.optional(
    z.array(z.strictObject({ name: nonempty(256), dataUrl: nonempty(7000000) })).check(z.maxLength(4)),
  ),
  text: bounded(16000),
  mode: z.optional(z.enum(['discussion', 'independent'])),
  roleIds: z.optional(roleIds),
  models: z.optional(z.record(id, z.nullable(z.strictObject(settings)))),
};
const desk = { write: flag, desk: flag };
const job = { title: bounded(120), request: bounded(16000), scope: z.optional(text) };
const decoration = {
  ...scope,
  floorId: id,
  revision: num,
  rooms: z
    .array(
      z.object({
        name: id,
        theme: id,
        floor: id,
        accent: z.optional(text),
        left: id,
        right: id,
        rug: z.boolean(),
        removed: flag,
      }),
    )
    .check(z.maxLength(16)),
  add: z.optional(z.array(z.enum(['left', 'right'])).check(z.maxLength(6))),
};
const kind = z.enum(['human', 'ai', 'unknown']);
const span = z.object({ start: num, end: num, kind });
const common = { since: z.optional(z.int().check(z.gte(-1))) };
function command<const A extends string, T extends z.core.$ZodShape>(action: A, fields: T) {
  return z.object({ ...common, ...fields, action: z.literal(action) });
}
// Parse before any privileged operation. Unknown properties are stripped. All
// authorization and checks depending on current state remain in the engine.
export const requestSchema = z.discriminatedUnion('action', [
  command('state', {}),
  command('choose', {}),
  command('refresh', {}),
  command('register', {
    importRoles: flag,
    path: nonempty(4096),
    name: z.optional(bounded(80)),
  }),
  command('reload', scope),
  command('writersRoom', scope),
  command('role', {
    ...scope,
    ...settings,
    name: id,
    description: text,
    instructions: z.optional(text),
    parentId: z.optional(text),
    canWrite: flag,
    look: z.optional(look),
    seat: z.optional(z.object(location)),
  }),
  command('provider', { ...employee, ...settings }),
  command('look', { ...employee, look }),
  command('bind', { ...scope, roleId: text, path: text }),
  command('openDesk', employee),
  command('floor', { ...scope, name: id }),
  command('renameFloor', { ...scope, floorId: id, name: id }),
  command('seat', { ...employee, ...location, occupant: z.nullable(id) }),
  command('decorate', decoration),
  command('extend', decoration),
  command('editRoom', {
    ...scope,
    ...location,
    revision: num,
    op: z.enum(['remove', 'restore', 'shrink']),
    fresh: flag,
    moves: z.optional(
      z.array(z.object({ id, floorId: z.nullable(id), index: num })).check(z.maxLength(3)),
    ),
  }),
  command('room', { ...scope, ...message, title: id, roleIds }),
  command('say', { ...target, ...message }),
  command('stopRoom', target),
  command('invite', { ...target, roleIds }),
  command('task', { ...employee, ...job, ...desk }),
  command('cancel', versioned),
  command('accept', versioned),
  command('revise', { ...versioned, ...desk, feedback: bounded(8000) }),
  command('mission', {
    ...scope,
    ...job,
    limit: z.optional(num),
    interval: z.optional(num),
    editorId: z.optional(text),
    develop: flag,
    staffFolders: flag,
  }),
  command('stopMission', target),
  command('checkMission', target),
  command('approveMerge', { ...target, token: id, confirm: z.literal(true) }),
  command('discardTrees', { ...target, token: id, confirm: z.literal(true) }),
  command('entry', {
    ...scope,
    type: z.enum(['income', 'expense', 'opening', 'pending']),
    amount: z.union([text, num]),
    note: text,
    date: text,
    taskId: z.optional(text),
  }),
  command('void', target),
  command('settle', target),
  command('reportSpec', { ...employee, spec: bounded(2000) }),
  command('handoff', { ...versioned, index: num, roleId: id, filename: bounded(240) }),
  command('mergeFile', target),
  command('declineFile', target),
  command('tree', { ...scope, path: text, offset: z.optional(num) }),
  command('preview', { ...scope, path: text }),
  command('chatImage', { roomId: id, messageId: id, id }),
  command('artifact', { ...versioned, index: num, op: z.enum(['preview', 'export', 'open']) }),
  command('manuscript', {
    ...scope,
    op: z.enum(['list', 'read', 'save', 'attribute', 'restore', 'export']),
    path: z.optional(text),
    version: z.optional(num),
    text: z.optional(text),
    author: z.optional(text),
    note: z.optional(text),
    kind: z.optional(kind),
    start: z.optional(num),
    end: z.optional(num),
    restoreVersion: z.optional(num),
    spans: z.optional(z.array(span)),
    includePrompts: flag,
  }),
]);
export type StudioRequest = z.infer<typeof requestSchema>;
export type StudioAction = StudioRequest['action'];
export function parseRequest(raw: unknown): StudioRequest | null {
  if (!raw || typeof raw !== 'object' || !('action' in raw)) return null;
  try {
    const photos =
      (raw.action === 'room' || raw.action === 'say') && 'images' in raw && Array.isArray(raw.images);
    if (photos && JSON.stringify({ ...raw, images: undefined }).length > 88000) return null;
    const limit = raw.action === 'manuscript' ? 14000000 : photos ? 16900000 : 88000;
    if (JSON.stringify(raw).length > limit) return null;
    const parsed = requestSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

type Fields<R extends StudioRequest> = R extends StudioRequest
  ? Omit<R, 'action' | 'projectId' | 'since'>
  : never;
export type CommandPayload<A extends StudioAction> = Fields<Extract<StudioRequest, { action: A }>>;
