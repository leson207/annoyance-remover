import type { Preferences } from './site.ts';
import { addCounts, type Counts } from './stats.ts';

const prefsKey = (site: string) => `prefs:${site}`;
const statsKey = (site: string) => `stats:${site}`;

async function read<T>(key: string): Promise<T | undefined> {
  return (await chrome.storage.local.get(key))[key] as T | undefined;
}

function watch<T>(key: string, listener: (value: T | undefined) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = area === 'local' ? changes[key] : undefined;
    if (change) listener(change.newValue as T | undefined);
  });
}

export const loadPreferences = async (site: string): Promise<Preferences> =>
  (await read<Preferences>(prefsKey(site))) ?? {};

export const savePreferences = (site: string, prefs: Preferences) =>
  chrome.storage.local.set({ [prefsKey(site)]: prefs });

export const watchPreferences = (site: string, listener: (prefs: Preferences) => void) =>
  watch<Preferences>(prefsKey(site), (prefs) => listener(prefs ?? {}));

export const loadStats = async (site: string): Promise<Counts> => addCounts(await read<Counts>(statsKey(site)));

export const addStats = async (site: string, delta: Counts) =>
  chrome.storage.local.set({ [statsKey(site)]: addCounts(await loadStats(site), delta) });

export const resetStats = (site: string) => chrome.storage.local.remove(statsKey(site));

export const watchStats = (site: string, listener: (counts: Counts) => void) =>
  watch<Counts>(statsKey(site), (counts) => listener(addCounts(counts)));
