import { receive, send } from './messages.ts';
import { resolveSettings, type Settings, type Site } from './site.ts';
import { addCounts, type Category } from './stats.ts';

const REPORT_DELAY_MS = 500;

/**
 * The page-world end of the bridge: live settings coming in, batched statistics going out.
 * Settings start at their defaults so filtering works before storage has answered.
 */
export function connectPage<K extends string>(site: Site<K>) {
  let settings = resolveSettings(site);
  const listeners = new Set<() => void>();

  const counted = new Set<string>();
  const hooked = new Set<string>();
  const problems = new Set<string>();
  let removed = addCounts();
  let scheduled = false;

  function report(): void {
    scheduled = false;
    send('page', { type: 'report', removed, health: { hooked: [...hooked], problems: [...problems] } });
    removed = addCounts();
  }

  function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    setTimeout(report, REPORT_DELAY_MS);
  }

  function note(set: Set<string>, value: string): void {
    if (set.has(value)) return;
    set.add(value);
    schedule();
  }

  receive('bridge', (message) => {
    if (message.type !== 'settings') return;
    settings = message.settings as Settings<K>;
    for (const listener of listeners) listener();
  });
  send('page', { type: 'hello' });

  return {
    settings: {
      get: (): Settings<K> => settings,
      subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    /** Counts a removal. With an `id`, the same item is only ever counted once. */
    removed(category: Category, id?: string): void {
      if (id !== undefined) {
        if (counted.has(id)) return;
        counted.add(id);
      }
      removed[category] += 1;
      schedule();
    },
    hooked: (name: string) => note(hooked, name),
    problem: (description: string) => note(problems, description),
  };
}

export type Page<K extends string> = ReturnType<typeof connectPage<K>>;
