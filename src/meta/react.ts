/** The slice of the page's own React that we use. We never bundle a second copy. */
export interface React {
  createElement(type: unknown, props?: object | null, ...children: unknown[]): unknown;
  useState<T>(initial: T | (() => T)): [T, (value: T) => void];
  useEffect(effect: () => void, deps: readonly unknown[]): void;
  useSyncExternalStore<T>(subscribe: (onChange: () => void) => () => void, getSnapshot: () => T): T;
}

export const pageReact = (): React =>
  (window as unknown as { require(name: 'react'): React }).require('react');
