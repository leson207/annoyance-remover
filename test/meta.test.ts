import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCounts } from '../src/core/stats.ts';
import { hookModules, type ModulePatch } from '../src/meta/haste.ts';
import { RelayReader } from '../src/meta/relay.ts';

/** Runs a factory the way the page's loader does: `module` is the 5th argument, `exports` the 7th. */
function run(factory: Function) {
  const module = { exports: {} as any };
  factory(null, null, null, null, module, module.exports, module.exports);
  return module.exports;
}

const addExclamation: ModulePatch = (exported) => {
  if (typeof exported.get() !== 'string') return false;
  exported.set(`${exported.get()}!`);
  return true;
};

function hooked(host: { __d?: any } = {}) {
  const names: string[] = [];
  hookModules(host, new Map([['target', addExclamation]]), (name, ok) => names.push(ok ? name : `failed:${name}`));
  return { host, names };
}

test('patches ES and CommonJS exports, and only the named modules', () => {
  const { host, names } = hooked();
  const results: any[] = [];
  host.__d = (_name: string, _deps: string[], factory: Function) => results.push(run(factory));

  host.__d('target', [], (...args: any[]) => (args[6].default = 'es'));
  host.__d('target', [], (...args: any[]) => (args[4].exports = 'cjs'));
  host.__d('other', [], (...args: any[]) => (args[6].default = 'other'));

  host.__d('target', [], (...args: any[]) => (args[6].default = 7));

  assert.equal(results[0].default, 'es!');
  assert.equal(results[2].default, 'other');
  assert.equal(results[3].default, 7);
  assert.deepEqual(names, ['target', 'target', 'failed:target']);
});

test('a definition replayed from the early stub to the real loader is patched once', () => {
  const { host } = hooked();
  const queue: any[][] = [];
  host.__d = (...definition: any[]) => queue.push(definition);
  host.__d('target', [], (...args: any[]) => (args[6].default = 'x'));

  let result: any;
  host.__d = (_name: string, _deps: string[], factory: Function) => (result = run(factory));
  host.__d(...queue[0]!);

  assert.equal(result.default, 'x!');
});

test('wraps a loader that already exists, and re-assigning it does not stack wrappers', () => {
  const host: { __d?: any } = { __d: (_n: string, _d: string[], f: Function) => run(f) };
  hooked(host);
  const wrapped = host.__d;
  host.__d = wrapped;
  assert.equal(host.__d, wrapped);
});

test('reads linked records from the store Relay is built with', () => {
  const records: Record<string, any> = {
    post: { actors: { __refs: ['page'] }, sponsored_data: { __ref: 'ad' }, gone: { __ref: 'nothing' } },
    page: { subscribe_status: 'CAN_SUBSCRIBE' },
    ad: { ad_id: '42' },
  };
  const relay = new RelayReader();
  let Queue: any = class {
    store: unknown;
    constructor(store: unknown) {
      this.store = store;
    }
  };
  relay.capture({ get: () => Queue, set: (value) => (Queue = value) });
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
