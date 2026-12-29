import type { TabStatus } from '../core/messages.ts';
import type { Option, Preferences, Site } from '../core/site.ts';
import { SITES } from '../core/sites.ts';
import { CATEGORIES, totalOf, type Category, type Counts } from '../core/stats.ts';
import { loadPreferences, loadStats, resetStats, savePreferences, watchStats } from '../core/storage.ts';

type Child = Node | string | false | undefined;

function el<T extends keyof HTMLElementTagNameMap>(
  tag: T,
  props: Partial<HTMLElementTagNameMap[T]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[T] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child): child is Node | string => Boolean(child)));
  return node;
}

const format = (value: number) => value.toLocaleString();

function toggle(checked: boolean, onChange: (checked: boolean) => void): HTMLInputElement {
  const input = el('input', { type: 'checkbox', role: 'switch', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return input;
}

async function activeTabStatus(): Promise<TabStatus | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return undefined;
  // Rejects when the tab has no content script, i.e. it is not a supported site.
  return chrome.tabs.sendMessage(tab.id, { type: 'status' }).catch(() => undefined);
}

function statistics(site: Site, initial: Counts): HTMLElement {
  const tiles = el('div', { className: 'tiles' });
  const show = (counts: Counts) =>
    tiles.replaceChildren(
      ...(Object.keys(CATEGORIES) as Category[]).map((key) =>
        el('div', {}, el('strong', { textContent: format(counts[key]) }), el('span', { textContent: CATEGORIES[key] })),
      ),
    );
  show(initial);
  watchStats(site.id, show);

  const reset = el('button', { type: 'button', textContent: 'Reset totals' });
  reset.addEventListener('click', () => void resetStats(site.id));
  return el('div', {}, tiles, reset);
}

function switches(site: Site, prefs: Preferences): HTMLElement[] {
  const inputs = new Map<Option, HTMLInputElement>();
  const chosen = (key: string) => prefs.options?.[key] ?? site.options.find((o) => o.key === key)?.default ?? false;
  const save = () => void savePreferences(site.id, prefs);

  // Grey out what has no effect right now.
  const refresh = () => {
    for (const [option, input] of inputs) {
      input.disabled = prefs.enabled === false || (option.requires !== undefined && !chosen(option.requires));
    }
  };

  const master = toggle(prefs.enabled ?? true, (checked) => {
    prefs.enabled = checked;
    save();
    refresh();
  });
  const elements: HTMLElement[] = [el('label', { className: 'row title' }, el('span', { textContent: site.name }), master)];

  let group = '';
  for (const option of site.options) {
    if (option.group !== group) {
      group = option.group;
      elements.push(el('h2', { textContent: group }));
    }
    const input = toggle(chosen(option.key), (checked) => {
      (prefs.options ??= {})[option.key] = checked;
      save();
      refresh();
    });
    inputs.set(option, input);
    const text = el('span', {}, option.label, option.hint !== undefined && el('small', { textContent: option.hint }));
    elements.push(el('label', { className: option.requires ? 'row nested' : 'row' }, text, input));
  }
  refresh();
  return elements;
}

function tabReport(status: TabStatus): HTMLElement {
  const { hooked, problems } = status.health;
  return el(
    'div',
    {},
    ...problems.map((problem) => el('p', { className: 'problem', textContent: problem })),
    el('p', { textContent: `Removed on this tab: ${format(totalOf(status.removed))}` }),
    el(
      'details',
      {},
      el('summary', { textContent: 'Diagnostics' }),
      el('p', { textContent: hooked.length ? hooked.join('\n') : 'Nothing hooked yet. Reload the tab.' }),
    ),
  );
}

async function render(root: HTMLElement): Promise<void> {
  const status = await activeTabStatus();
  const sections = await Promise.all(
    SITES.map(async (site) => {
      const [prefs, counts] = await Promise.all([loadPreferences(site.id), loadStats(site.id)]);
      return el(
        'section',
        {},
        ...switches(site, prefs),
        statistics(site, counts),
        status?.site === site.id
          ? tabReport(status)
          : el('p', { textContent: `Open or reload a ${site.name} tab to see its status.` }),
      );
    }),
  );
  root.replaceChildren(...sections);
}

const root = document.getElementById('app');
if (root) void render(root);
