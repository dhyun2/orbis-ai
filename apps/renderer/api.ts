import type { Snapshot } from '@studio/contracts';
import type { StudioAction } from '@studio/contracts/ipc';
import { session } from './store.ts';

export async function api<T>(message: { action: StudioAction } & Record<string, unknown>): Promise<T> {
  const result = await window.studio.request(message);
  if (
    result &&
    typeof result === 'object' &&
    'error' in result &&
    typeof result.error === 'string' &&
    result.error
  )
    throw Error(result.error);
  return result as T;
}
export function subscribe() {
  return session.connect({
    read: (since) => api<Snapshot | null>({ action: 'state', since }),
    listen: (notify) => window.studio.onChange(notify),
  });
}

export const onDraftFlush = (handler: () => Promise<void> | void) =>
  window.studio.onDraftFlush(handler);

export const readChatImage = (roomId: string, messageId: string, id: string) =>
  api<string>({ action: 'chatImage', roomId, messageId, id });
