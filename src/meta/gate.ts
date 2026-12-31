import type { Page } from '../core/page.ts';
import type { Settings } from '../core/site.ts';
import type { Category } from '../core/stats.ts';
import type { ModulePatch } from './haste.ts';
import { pageReact } from './react.ts';

/** A decision to keep a component off the screen. */
export interface Verdict {
  /** Shown in its place. */
  label: string;
  /** Counted in the statistics under this category. */
  category?: Category;
  /** Stable identity of the item, so re-mounts are not counted again. */
  id?: string;
  /** `always`: tell the user even with placeholders off (the page would be blank). `never`: stay silent. */
  notice?: 'always' | 'never';
  /** Leave an empty element behind, for scroll observers or CSS that need something to hold on to. */
  keepNode?: boolean;
}

export type Props = Readonly<Record<string, unknown>>;

export interface RuleInput<K extends string> {
  props: Props;
  settings: Settings<K>;
  /** Pathname at mount time: a unit keeps its context while dialogs change the address. */
  path: string;
}

export type Rule<K extends string> = (input: RuleInput<K>) => Verdict | null;

/** Plain functions and classes, or React's wrapper objects (memo, forwardRef, lazy). */
function isComponent(value: unknown): boolean {
  return typeof value === 'function' || typeof (value as { $$typeof?: unknown } | null)?.$$typeof === 'symbol';
}

/**
 * Puts a rule in front of a component. While the rule returns a verdict the component is never mounted,
 * so nothing inside it runs. Settings changes apply immediately.
 */
export function gate<K extends string>(
  page: Page<K | 'placeholders'>,
  rule: Rule<K | 'placeholders'>,
): ModulePatch {
  return (exported) => {
    const Original = exported.get();
    if (!isComponent(Original)) return false;
    let failed = false;

    function Gate(props: Props): unknown {
      const React = pageReact();
      const h = React.createElement;
      const settings = React.useSyncExternalStore(page.settings.subscribe, page.settings.get);
      const [path] = React.useState(() => location.pathname);
      const [revealed, setRevealed] = React.useState(false);

      let verdict: Verdict | null = null;
      try {
        if (!revealed) verdict = rule({ props, settings, path });
      } catch (error) {
        // Once is enough: a broken rule tends to fail for every item, on every render.
        if (!failed) {
          failed = true;
          console.warn('[adblocker] rule failed, showing the content', error);
          page.problem(`A filter failed, so some content is not removed (${error}).`);
        }
      }

      const { category, id } = verdict ?? {};
      React.useEffect(() => {
        if (category) page.removed(category, id);
      }, [category, id]);

      if (!verdict) return h(Original, props);

      if (verdict.notice === 'always' || (verdict.notice !== 'never' && settings.placeholders)) {
        return h(
          'div',
          { 'data-adblocker-notice': '' },
          h('span', null, verdict.label),
          h('button', { type: 'button', onClick: () => setRevealed(true) }, 'Show'),
        );
      }
      return verdict.keepNode ? h('div', { 'data-adblocker': verdict.category }) : null;
    }

    exported.set(Gate);
    return true;
  };
}
