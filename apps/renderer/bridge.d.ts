import type { Snapshot } from '@studio/contracts';
declare global {
  interface Window {
    studio: {
      request(message: { action: 'state'; since?: never }): Promise<Snapshot>;
      request(message: { action: string } & Record<string, unknown>): Promise<unknown>;
      onChange(onGeneration: (generation: number) => void): () => void;
      onDraftFlush(handler: () => Promise<void> | void): () => void;
    };
  }
}
