"use strict";
(() => {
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
  var prefsKey = (site) => `prefs:${site}`;
  var statsKey = (site) => `stats:${site}`;
  async function read(key) {
    return (await chrome.storage.local.get(key))[key];
  }
  function watch(key, listener) {
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = area === "local" ? changes[key] : void 0;
      if (change) listener(change.newValue);
    });
  }
  var loadPreferences = async (site) => await read(prefsKey(site)) ?? {};
  var savePreferences = (site, prefs) => chrome.storage.local.set({ [prefsKey(site)]: prefs });
  var loadStats = async (site) => addCounts(await read(statsKey(site)));
  var resetStats = (site) => chrome.storage.local.remove(statsKey(site));
  var watchStats = (site, listener) => watch(statsKey(site), (counts) => listener(addCounts(counts)));

  // src/extension/popup.ts
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((child) => Boolean(child)));
    return node;
  }
  var format = (value) => value.toLocaleString();
  function toggle(checked, onChange) {
    const input = el("input", { type: "checkbox", role: "switch", checked });
    input.addEventListener("change", () => onChange(input.checked));
    return input;
  }
  async function activeTabStatus() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === void 0) return void 0;
    return chrome.tabs.sendMessage(tab.id, { type: "status" }).catch(() => void 0);
  }
  function statistics(site, initial) {
    const tiles = el("div", { className: "tiles" });
    const show = (counts) => tiles.replaceChildren(
      ...Object.keys(CATEGORIES).map(
        (key) => el("div", {}, el("strong", { textContent: format(counts[key]) }), el("span", { textContent: CATEGORIES[key] }))
      )
    );
    show(initial);
    watchStats(site.id, show);
    const reset = el("button", { type: "button", textContent: "Reset totals" });
    reset.addEventListener("click", () => void resetStats(site.id));
    return el("div", {}, tiles, reset);
  }
  function switches(site, prefs) {
    const inputs = /* @__PURE__ */ new Map();
    const chosen = (key) => prefs.options?.[key] ?? site.options.find((o) => o.key === key)?.default ?? false;
    const save = () => void savePreferences(site.id, prefs);
    const refresh = () => {
      for (const [option, input] of inputs) {
        input.disabled = prefs.enabled === false || option.requires !== void 0 && !chosen(option.requires);
      }
    };
    const master = toggle(prefs.enabled ?? true, (checked) => {
      prefs.enabled = checked;
      save();
      refresh();
    });
    const elements = [el("label", { className: "row title" }, el("span", { textContent: site.name }), master)];
    let group = "";
    for (const option of site.options) {
      if (option.group !== group) {
        group = option.group;
        elements.push(el("h2", { textContent: group }));
      }
      const input = toggle(chosen(option.key), (checked) => {
        (prefs.options ??= {})[option.key] = checked;
        save();
        refresh();
      });
      inputs.set(option, input);
      const text = el("span", {}, option.label, option.hint !== void 0 && el("small", { textContent: option.hint }));
      elements.push(el("label", { className: option.requires ? "row nested" : "row" }, text, input));
    }
    refresh();
    return elements;
  }
  function tabReport(status) {
    const { hooked, problems } = status.health;
    return el(
      "div",
      {},
      ...problems.map((problem) => el("p", { className: "problem", textContent: problem })),
      el("p", { textContent: `Removed on this tab: ${format(totalOf(status.removed))}` }),
      el(
        "details",
        {},
        el("summary", { textContent: "Diagnostics" }),
        el("p", { textContent: hooked.length ? hooked.join("\n") : "Nothing hooked yet. Reload the tab." })
      )
    );
  }
  async function render(root2) {
    const status = await activeTabStatus();
    const sections = await Promise.all(
      SITES.map(async (site) => {
        const [prefs, counts] = await Promise.all([loadPreferences(site.id), loadStats(site.id)]);
        return el(
          "section",
          {},
          ...switches(site, prefs),
          statistics(site, counts),
          status?.site === site.id ? tabReport(status) : el("p", { textContent: `Open or reload a ${site.name} tab to see its status.` })
        );
      })
    );
    root2.replaceChildren(...sections);
  }
  var root = document.getElementById("app");
  if (root) void render(root);
})();
