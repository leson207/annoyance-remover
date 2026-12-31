import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCounts } from '../src/core/stats.ts';
import { hookModules, type ModulePatch } from '../src/meta/haste.ts';
import { RelayReader } from '../src/meta/relay.ts';

interface Exports {
  default?: unknown;
}
type Factory = (
  global: null,
  require: null,
  importDefault: null,
  importNamespace: null,
  module: { exports: unknown },
  requireLazy: null,
  exports: Exports,
) => unknown;
type Define = (name: string, deps: string[], factory: Factory) => unknown;
interface Host {
  __d?: Define;
}

/** Factory bodies for the two export styles. */
const esModule =
  (value: unknown): Factory =>
  (...args) =>
    (args[6].default = value);
const commonJs =
  (value: unknown): Factory =>
  (...args) =>
    (args[4].exports = value);

/** Runs a factory the way the page's loader does: `module` is the 5th argument, `exports` the 7th. */
function run(factory: Factory): unknown {
  const exports: Exports = {};
  const module: { exports: unknown } = { exports };
  factory(null, null, null, null, module, null, exports);
  return module.exports;
}

const addExclamation: ModulePatch = (exported) => {
  if (typeof exported.get() !== 'string') return false;
  exported.set(`${exported.get()}!`);
  return true;
};

function hooked(host: Host = {}) {
  const names: string[] = [];
  hookModules(host, new Map([['target', addExclamation]]), (name, ok) => names.push(ok ? name : `failed:${name}`));
  return { host, names };
}

test('patches ES and CommonJS exports, and only the named modules', () => {
  const { host, names } = hooked();
  const results: unknown[] = [];
  host.__d = (_name, _deps, factory) => results.push(run(factory));

  host.__d('target', [], esModule('es'));
  host.__d('target', [], commonJs('cjs'));
  host.__d('other', [], esModule('other'));
  host.__d('target', [], esModule(7));

  assert.deepEqual(results, [{ default: 'es!' }, 'cjs!', { default: 'other' }, { default: 7 }]);
  assert.deepEqual(names, ['target', 'target', 'failed:target']);
});

test('a definition replayed from the early stub to the real loader is patched once', () => {
  const { host } = hooked();
  const queue: Parameters<Define>[] = [];
  host.__d = (...definition) => queue.push(definition);
  host.__d('target', [], esModule('x'));

  let result: unknown;
  host.__d = (_name, _deps, factory) => (result = run(factory));
  host.__d(...queue[0]!);

  assert.deepEqual(result, { default: 'x!' });
});

test('wraps a loader that already exists, and re-assigning it does not stack wrappers', () => {
  const host: Host = { __d: (_name, _deps, factory) => run(factory) };
  hooked(host);
  const wrapped = host.__d;
  host.__d = wrapped;
  assert.equal(host.__d, wrapped);
});

test('reads linked records from the store Relay is built with', () => {
  const records: Record<string, Record<string, unknown>> = {
    post: { actors: { __refs: ['page'] }, sponsored_data: { __ref: 'ad' }, gone: { __ref: 'nothing' } },
    page: { subscribe_status: 'CAN_SUBSCRIBE' },
    ad: { ad_id: '42' },
  };
  type QueueClass = new (store: unknown) => { store: unknown };
  let Queue: QueueClass = class {
    store: unknown;
    constructor(store: unknown) {
      this.store = store;
    }
  };
  const relay = new RelayReader();
  relay.capture({ get: () => Queue, set: (value) => (Queue = value as QueueClass) });
  assert.equal(relay.connected, false);

  const queue = new Queue({ getSource: () => ({ get: (id: string) => records[id] }) });

  assert.ok(queue instanceof Queue && queue.store);
  assert.equal(relay.connected, true);
  assert.equal(relay.read('post', 'actors', 'subscribe_status'), 'CAN_SUBSCRIBE');
  assert.equal(relay.read('post', 'sponsored_data', 'ad_id'), '42');
  assert.equal(relay.read('post', 'gone', 'ad_id'), undefined);
  assert.equal(relay.read('unknown', 'ad_id'), undefined);
});

test('ignores junk in reported counts', () => {
  const sum = addCounts({ sponsored: 2 }, { sponsored: -5, reels: Number.NaN, suggested: '3' as never });
  assert.deepEqual(sum, { sponsored: 2, suggested: 0, reels: 0 });
});
