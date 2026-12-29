"use strict";
(() => {
  // src/core/stats.ts
  var CATEGORIES = { sponsored: "Ads", suggested: "Suggested", reels: "Reels" };
  var KEYS = Object.keys(CATEGORIES);
  function addCounts(base, delta) {
    return Object.fromEntries(KEYS.map((key) => [key, clean(base?.[key]) + clean(delta?.[key])]));
  }
  function clean(value) {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
  }

  // src/core/storage.ts
  var statsKey = (site) => `stats:${site}`;
  async function read(key) {
    return (await chrome.storage.local.get(key))[key];
  }
  var loadStats = async (site) => addCounts(await read(statsKey(site)));
  var addStats = async (site, delta) => chrome.storage.local.set({ [statsKey(site)]: addCounts(await loadStats(site), delta) });

  // src/extension/background.ts
  var writes = Promise.resolve();
  var compact = new Intl.NumberFormat("en", { notation: "compact" });
  void chrome.action.setBadgeBackgroundColor({ color: "#475569" });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message.type !== "removed") return;
    writes = writes.then(() => addStats(message.site, message.delta)).catch(console.error);
    const tabId = sender.tab?.id;
    if (tabId !== void 0) void chrome.action.setBadgeText({ tabId, text: compact.format(message.tabTotal) });
  });
})();
