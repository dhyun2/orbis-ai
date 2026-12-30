import { createStore } from 'zustand/vanilla';
import { mergeState, type Snapshot } from '@studio/contracts';

export interface Session {
  snapshot: Snapshot | null;
  offline: string;
}
export interface StatePort {
  read: (since: number) => Promise<Snapshot | null>;
  listen: (notify: (generation: number) => void) => () => void;
}

// SQLite is authoritative. The client only holds the last accepted projection;
// no component may patch its own copy or roll back a newer generation.
export function createSession() {
  const state = createStore<Session>(() => ({ snapshot: null, offline: '' }));
  const generation = () => state.getState().snapshot?.generation ?? -1;
  function accept(input?: Snapshot | null) {
    if (!input || input.generation <= generation()) return;
    state.setState(({ snapshot }) => ({ snapshot: mergeState(snapshot, input), offline: '' }));
  }
  function connect(port: StatePort) {
    let stopped = false;
    let wanted = -1;
    let reading = false;
    async function refresh(next: number) {
      wanted = Math.max(wanted, next);
      if (stopped || reading || wanted <= generation()) return;
      reading = true;
      try {
        while (!stopped && wanted > generation()) {
          const previous = generation();
          const delta = await port.read(previous);
          if (stopped) return;
          accept(delta);
          if (!delta || generation() === previous) break;
        }
      } catch (error) {
        if (!stopped)
          state.setState({
            offline:
              error instanceof Error && error.message.includes('세션')
                ? error.message
                : '로컬 실행기 연결이 끊겼습니다. 앱을 다시 열어 주세요.',
          });
      } finally {
        reading = false;
      }
    }
    const off = port.listen(refresh);
    void refresh(0);
    return () => {
      stopped = true;
      off();
    };
  }
  return { state, accept, generation, connect };
}
export const session = createSession();

// Cache independently per collection. Changes in a different project should
// not replace a list or invalidate a memoized map, thread or report viewer.
export function projectRows<T extends { projectId: string }>() {
  let previous: T[] = [];
  let input: readonly T[] | undefined,
    project = '';
  return (rows: readonly T[], id: string) => {
    if (input === rows && id === project) return previous;
    input = rows;
    project = id;
    const filtered = rows.filter((row) => row.projectId === id);
    if (filtered.length !== previous.length || filtered.some((item, i) => item !== previous[i]))
      previous = filtered;
    return previous;
  };
}
