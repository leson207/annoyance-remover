// Runs in the isolated world, the only place that sees both the page and the extension APIs:
// settings flow down to the page, statistics flow back up.
import { receive, send, type Health, type RemovedMessage, type StatusRequest, type TabStatus } from '../core/messages.ts';
import { resolveSettings, type Preferences, type Site } from '../core/site.ts';
import { siteForHost } from '../core/sites.ts';
import { addCounts, totalOf } from '../core/stats.ts';
import { loadPreferences, watchPreferences } from '../core/storage.ts';

function connect(site: Site): void {
  let removed = addCounts();
  let health: Health = { hooked: [], problems: [] };

  // False once the extension has been reloaded or removed and this script is orphaned.
  const alive = () => Boolean(chrome.runtime?.id);
  const apply = (prefs: Preferences) =>
    send('bridge', { type: 'settings', settings: resolveSettings(site, prefs) });
  const sync = () => {
    if (alive()) void loadPreferences(site.id).then(apply);
  };

  receive('page', (message) => {
    if (message.type === 'hello') return sync();
    if (message.type !== 'report' || !alive()) return;

    health = message.health;
    const delta = addCounts(message.removed);
    if (totalOf(delta) === 0) return;
    removed = addCounts(removed, delta);
    const update: RemovedMessage = { type: 'removed', site: site.id, delta, tabTotal: totalOf(removed) };
    void chrome.runtime.sendMessage(update).catch(() => {});
  });

  chrome.runtime.onMessage.addListener((request: StatusRequest, _sender, reply) => {
    if (request.type === 'status') reply({ site: site.id, removed, health } satisfies TabStatus);
  });

  watchPreferences(site.id, apply);
  sync();
}

const site = siteForHost(location.hostname);
if (site) connect(site);
