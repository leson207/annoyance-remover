/** What gets counted, and the label each counter has in the popup. */
export const CATEGORIES = { sponsored: 'Ads', suggested: 'Suggested', reels: 'Reels' } as const;

export type Category = keyof typeof CATEGORIES;
export type Counts = Record<Category, number>;

const KEYS = Object.keys(CATEGORIES) as Category[];

/** Sum of two tallies. Input may come from the web page, so anything odd in it counts as zero. */
export function addCounts(base?: Partial<Counts>, delta?: Partial<Counts>): Counts {
  return Object.fromEntries(KEYS.map((key) => [key, clean(base?.[key]) + clean(delta?.[key])])) as Counts;
}

export const totalOf = (counts: Counts): number => KEYS.reduce((sum, key) => sum + counts[key], 0);

function clean(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}
