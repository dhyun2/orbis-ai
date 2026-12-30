import type { Studio } from '@studio/engine';
import type { AgentRequest, AgentResult } from '@studio/agents';
export type Fields = Record<string, unknown>;
export type Pending = AgentRequest & Pick<PromiseWithResolvers<AgentResult>, 'resolve' | 'reject'>;
// These tests exercise the engine below the wire parser, including malformed
// commands from older clients. Keep that deliberate escape at the test seam.
export async function dispatchFixture(studio: Studio, projectId: string, fields: Fields) {
  const input = { projectId, ...fields } as Parameters<Studio['action']>[0];
  const result = await studio.action(input);
  return result ?? '';
}
