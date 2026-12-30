type Level = 'low' | 'medium' | 'high' | 'xhigh';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { lstatSync, readFileSync } from 'node:fs';

// Only expose the displayable parts of the CLI's local list. Never send
// model instructions, configuration files or account data to the renderer.
export function modelChoices(home = process.env.CODEX_HOME || join(homedir(), '.codex')) {
  const result = new Map<string, { id: string; name: string; efforts: Level[] }>();
  for (const name of ['models_cache.json', 'models_cache.codex_work_desktop.json']) {
    try {
      const path = join(home, name),
        st = lstatSync(path);
      if (!st.isFile() || st.size > 16 * 1024 * 1024) continue;
      const {
        models,
      }: {
        models?: Array<{
          slug?: string;
          visibility?: string;
          display_name?: string;
          supported_reasoning_levels?: Array<{ effort: string }>;
        }>;
      } = JSON.parse(readFileSync(path, 'utf8'));
      if (!Array.isArray(models)) continue;
      for (const m of models) {
        const id = m?.slug;
        if (
          m?.visibility !== 'list' ||
          typeof id !== 'string' ||
          !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(id) ||
          result.has(id) ||
          result.size >= 100
        )
          continue;
        const efforts = (
          Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : []
        )
          .map((l) => l?.effort)
          .filter((e): e is Level => ['low', 'medium', 'high', 'xhigh'].includes(e));
        result.set(id, {
          id,
          name: typeof m.display_name === 'string' ? m.display_name.slice(0, 100) : id,
          efforts,
        });
      }
    } catch {
      /* An absent or refreshing cache still permits a CLI default or explicit ID. */
    }
  }
  return [...result.values()];
}
