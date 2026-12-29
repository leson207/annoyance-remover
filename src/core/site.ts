/** A user-facing switch. A site's option list drives both its popup section and its page rules. */
export interface Option<K extends string = string> {
  readonly key: K;
  readonly group: string;
  readonly label: string;
  readonly default: boolean;
  readonly hint?: string;
  /** Only meaningful while this other option is on. */
  readonly requires?: K;
}

export interface Site<K extends string = string> {
  readonly id: string;
  readonly name: string;
  readonly hosts: readonly string[];
  readonly options: readonly Option<K>[];
}

export type Settings<K extends string = string> = Readonly<Record<K, boolean>>;

/** What is stored: only the choices the user changed, so new options pick up their defaults. */
export interface Preferences {
  /** Master switch for the site; on when absent. */
  enabled?: boolean;
  options?: Record<string, boolean>;
}

/** The flags page code acts on. A paused site has every flag off. */
export function resolveSettings<K extends string>(site: Site<K>, prefs: Preferences = {}): Settings<K> {
  const enabled = prefs.enabled ?? true;
  return Object.fromEntries(
    site.options.map((option) => [option.key, enabled && (prefs.options?.[option.key] ?? option.default)]),
  ) as Settings<K>;
}
