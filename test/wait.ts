import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

// A scoped editor scans, copies and removes a work directory asynchronously.
// A single event-loop turn cannot guarantee that the runner entered or exited.
export async function waitUntil(condition: () => unknown, message: string) {
  const deadline = performance.now() + 5000;
  while (!condition()) {
    if (performance.now() >= deadline) assert.fail(message);
    await pause(2);
  }
}
