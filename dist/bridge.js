"use strict";
(() => {
  // src/core/messages.ts
  var TAG = "__adblocker";
  function send(from, message) {
    window.postMessage({ [TAG]: from, message }, location.origin);
  }
  function receive(from, handle) {
    window.addEventListener("message", ({ source, data }) => {
      if (source === window && data?.[TAG] === from && data.message) handle(data.message);
    });
  }

  // src/core/site.ts
  function resolveSettings(site2, prefs = {}) {
    const enabled = prefs.enabled ?? true;
    return Object.fromEntries(
      site2.options.map((option) => [option.key, enabled && (prefs.options?.[option.key] ?? option.default)])
    );
  }

  // src/sites/facebook/site.ts
  var facebook = {
    id: "facebook",
    name: "Facebook",
    hosts: ["www.facebook.com", "web.facebook.com"],
    options: [
      { key: "sponsored", group: "Ads", label: "Sponsored posts and ads", default: true },
      { key: "marketplaceAds", group: "Ads", label: "Marketplace ads", default: true },
      { key: "searchAds", group: "Ads", label: "Search result ads", default: true },
      { key: "reels", group: "Reels", label: "Block Reels", default: true },
      { key: "keepFriendsReels", group: "Reels", label: "Except friends' reels", default: false, requires: "reels" },
      {
        key: "suggested",
        group: "Feed",
        label: "Suggested posts",
        hint: "May leave your feed sparse",
        default: false
      },
      { key: "suggestedGroups", group: "Feed", label: "Suggested groups", default: false },
      { key: "peopleYouMayKnow", group: "Feed", label: "People you may know", default: false },
      { key: "stories", group: "Feed", label: "Stories", default: false },
      { key: "birthdays", group: "Other", label: "Birthday reminders", default: false },
      { key: "toasts", group: "Other", label: "Pop-up notifications", default: false },
      { key: "placeholders", group: "Other", label: "Show what was removed", default: false }
    ]
  };

  // src/core/sites.ts
  var SITES = [facebook];
  var siteForHost = (host) => SITES.find((site2) => site2.hosts.includes(host));

  // src/core/stats.ts
  var CATEGORIES = { sponsored: "Ads", suggested: "Suggested", reels: "Reels" };
  var KEYS = Object.keys(CATEGORIES);
  function addCounts(base, delta) {
    return Object.fromEntries(KEYS.map((key) => [key, clean(base?.[key]) + clean(delta?.[key])]));
  }
  var totalOf = (counts) => KEYS.reduce((sum, key) => sum + counts[key], 0);
  function clean(value) {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
  }

  // src/core/storage.ts
  var prefsKey = (site2) => `prefs:${site2}`;
  async function read(key) {
    return (await chrome.storage.local.get(key))[key];
  }
  function watch(key, listener) {
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = area === "local" ? changes[key] : void 0;
      if (change) listener(change.newValue);
    });
  }
  var loadPreferences = async (site2) => await read(prefsKey(site2)) ?? {};
  var watchPreferences = (site2, listener) => watch(prefsKey(site2), (prefs) => listener(prefs ?? {}));

  // src/extension/bridge.ts
  function connect(site2) {
    let removed = addCounts();
    let health = { hooked: [], problems: [] };
    const alive = () => Boolean(chrome.runtime?.id);
    const apply = (prefs) => send("bridge", { type: "settings", settings: resolveSettings(site2, prefs) });
    const sync = () => {
      if (alive()) void loadPreferences(site2.id).then(apply);
    };
    receive("page", (message) => {
      if (message.type === "hello") return sync();
      if (message.type !== "report" || !alive()) return;
      health = message.health;
      const delta = addCounts(message.removed);
      if (totalOf(delta) === 0) return;
      removed = addCounts(removed, delta);
      const update = { type: "removed", site: site2.id, delta, tabTotal: totalOf(removed) };
      void chrome.runtime.sendMessage(update).catch(() => {
      });
    });
    chrome.runtime.onMessage.addListener((request, _sender, reply) => {
      if (request.type === "status") reply({ site: site2.id, removed, health });
    });
    watchPreferences(site2.id, apply);
    sync();
  }
  var site = siteForHost(location.hostname);
  if (site) connect(site);
})();
