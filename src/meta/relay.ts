// Feed components only receive record ids; the data behind them lives in Relay's store.
import type { ModulePatch } from './haste.ts';

type Fields = Record<string, unknown>;

interface Store {
  getSource(): { get(id: string): Fields | null | undefined };
}

/** A linked field holds `{__ref}`, a linked list `{__refs}`. For lists the first item is followed. */
function linkedId(value: unknown): string | undefined {
  const link = value as { __ref?: string; __refs?: string[] } | null | undefined;
  return link?.__ref ?? link?.__refs?.[0];
}

export class RelayReader {
  readonly #stores = new Set<Store>();

  get connected(): boolean {
    return this.#stores.size > 0;
  }

  /** Patch for Relay's publish queue, which is always constructed with the store it writes to. */
  readonly capture: ModulePatch = (exported) => {
    const Queue = exported.get();
    if (typeof Queue !== 'function') return false;
    exported.set(
      new Proxy(Queue, {
        construct: (target, args, newTarget) => {
          if (typeof args[0]?.getSource === 'function') this.#stores.add(args[0]);
          return Reflect.construct(target, args, newTarget);
        },
      }),
    );
    return true;
  };

  /** Follows a path from a record, e.g. `read(id, 'actors', 'name')`. Undefined when anything is missing. */
  read(id: string, ...path: string[]): unknown {
    for (const store of this.#stores) {
      const source = store.getSource();
      let value: unknown = source.get(id);
      if (!value) continue;
      for (const key of path) {
        value = (value as Fields)[key];
        const next = linkedId(value);
        if (next !== undefined) value = source.get(next);
        if (value === null || value === undefined) return undefined;
      }
      return value;
    }
    return undefined;
  }
}
