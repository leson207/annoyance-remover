import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from '../src/core/page.ts';
import { gate, type Rule } from '../src/meta/gate.ts';

type Element = { type: unknown; props: Record<string, unknown> | null; children: unknown[] };

/** Just enough React to call a gated component once, with effects run straight away. */
const react = {
  createElement: (type: unknown, props: Element['props'], ...children: unknown[]): Element => ({ type, props, children }),
  useState: <T>(initial: T | (() => T)) => [initial instanceof Function ? initial() : initial, () => {}],
  useEffect: (effect: () => void) => effect(),
  useSyncExternalStore: <T>(_subscribe: unknown, getSnapshot: () => T) => getSnapshot(),
};
Object.assign(globalThis, { window: { require: () => react }, location: { pathname: '/' } });

const Original = () => null;

function render(rule: Rule<'placeholders'>, placeholders = false) {
  const removed: unknown[][] = [];
  const problems: string[] = [];
  const settings = { placeholders };
  const page: Page<'placeholders'> = {
    settings: { get: () => settings, subscribe: () => () => {} },
    removed: (...item) => void removed.push(item),
    hooked: () => {},
    problem: (description) => void problems.push(description),
  };
  let component: unknown = Original;
  gate(page, rule)({ get: () => component, set: (value) => (component = value) });
  const output = (component as (props: object) => Element | null)({ some: 'prop' });
  return { output, removed, problems };
}

test('renders the original when no rule matches', () => {
  const { output, removed } = render(() => null);
  assert.equal(output?.type, Original);
  assert.deepEqual(output?.props, { some: 'prop' });
  assert.deepEqual(removed, []);
});

test('removes and counts a match, leaving a node or a notice only when asked', () => {
  const verdict = { label: 'Ad removed', category: 'sponsored', id: 'a' } as const;
  const { output, removed } = render(() => verdict);
  assert.equal(output, null);
  assert.deepEqual(removed, [['sponsored', 'a']]);

  assert.deepEqual(render(() => ({ ...verdict, keepNode: true })).output?.props, { 'data-adblocker': 'sponsored' });
  const notice = { 'data-adblocker-notice': '' };
  assert.deepEqual(render(() => verdict, true).output?.props, notice);
  assert.deepEqual(render(() => ({ ...verdict, notice: 'always' })).output?.props, notice);
  assert.equal(render(() => ({ ...verdict, notice: 'never' }), true).output, null);
});

test('a rule that throws shows the content and says so in the popup', (t) => {
  t.mock.method(console, 'warn', () => {});
  const { output, problems } = render(() => {
    throw new Error('unexpected data');
  });
  assert.equal(output?.type, Original);
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /unexpected data/);
});
