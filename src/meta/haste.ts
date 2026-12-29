// Meta's sites (Facebook, Instagram) ship every module through a global `__d(name, deps, factory)`.
// Intercepting it lets us swap a module's export right after it is built, before anyone imports it.

export interface ModuleExport {
  get(): unknown;
  set(value: unknown): void;
}

/** Returns false when the export is not what it expected and was left alone. */
export type ModulePatch = (exported: ModuleExport) => boolean;

function has<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return (typeof value === 'object' || typeof value === 'function') && value !== null && key in value;
}

const property = (target: Record<string, unknown>, key: string): ModuleExport => ({
  get: () => target[key],
  set: (value) => {
    target[key] = value;
  },
});

/** Locates the default export among the arguments a factory has just run with. */
export function defaultExport(args: readonly unknown[]): ModuleExport | undefined {
  // ES-style factories receive `module` 5th and `exports` 7th; CommonJS ones assign `module.exports`.
  const module = args[4];
  const exports = args[6];
  if (has(exports, 'default')) return property(exports, 'default');
  if (!has(module, 'exports')) return undefined;
  return has(module.exports, 'default') ? property(module.exports, 'default') : property(module, 'exports');
}

/** Applies `patches` (by module name) to modules defined from now on, and reports how each went. */
export function hookModules(
  host: { __d?: unknown },
  patches: ReadonlyMap<string, ModulePatch>,
  onResult: (name: string, patched: boolean) => void,
): void {
  // Our own proxies. The loader can replay a definition through a second `__d`; it must not be patched twice.
  const ours = new WeakSet<Function>();

  function proxy<F extends Function>(fn: F, apply: NonNullable<ProxyHandler<F>['apply']>): F {
    const wrapped = new Proxy(fn, { apply });
    ours.add(wrapped);
    return wrapped;
  }

  const patchFactory = (name: string, factory: Function, patch: ModulePatch) =>
    proxy(factory, (target, self, args) => {
      const result = Reflect.apply(target, self, args);
      let patched = false;
      try {
        const exported = defaultExport(args);
        patched = exported !== undefined && patch(exported);
      } catch (error) {
        console.warn(`[adblocker] could not patch ${name}`, error);
      }
      onResult(name, patched);
      return result;
    });

  function adopt(define: unknown): unknown {
    if (typeof define !== 'function' || ours.has(define)) return define;
    return proxy(define, (target, self, args) => {
      const [name, , factory] = args;
      const patch = typeof name === 'string' ? patches.get(name) : undefined;
      if (patch && typeof factory === 'function' && !ours.has(factory)) {
        args[2] = patchFactory(name, factory, patch);
      }
      return Reflect.apply(target, self, args);
    });
  }

  let current = adopt(host.__d);
  Object.defineProperty(host, '__d', {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (define: unknown) => {
      current = adopt(define);
    },
  });
}
