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
  function resolveSettings(site, prefs = {}) {
    const enabled = prefs.enabled ?? true;
    return Object.fromEntries(
      site.options.map((option) => [option.key, enabled && (prefs.options?.[option.key] ?? option.default)])
    );
  }

  // src/core/stats.ts
  var CATEGORIES = { sponsored: "Ads", suggested: "Suggested", reels: "Reels" };
  var KEYS = Object.keys(CATEGORIES);
  function addCounts(base, delta) {
    return Object.fromEntries(KEYS.map((key) => [key, clean(base?.[key]) + clean(delta?.[key])]));
  }
  function clean(value) {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
  }

  // src/core/page.ts
  var REPORT_DELAY_MS = 500;
  function connectPage(site) {
    let settings = resolveSettings(site);
    const listeners = /* @__PURE__ */ new Set();
    const counted = /* @__PURE__ */ new Set();
    const hooked = /* @__PURE__ */ new Set();
    const problems = /* @__PURE__ */ new Set();
    let removed = addCounts();
    let scheduled = false;
    function report() {
      scheduled = false;
      send("page", { type: "report", removed, health: { hooked: [...hooked], problems: [...problems] } });
      removed = addCounts();
    }
    function schedule() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(report, REPORT_DELAY_MS);
    }
    function note(set, value) {
      if (set.has(value)) return;
      set.add(value);
      schedule();
    }
    receive("bridge", (message) => {
      if (message.type !== "settings") return;
      settings = message.settings;
      for (const listener of listeners) listener();
    });
    send("page", { type: "hello" });
    return {
      settings: {
        get: () => settings,
        subscribe(listener) {
          listeners.add(listener);
          return () => void listeners.delete(listener);
        }
      },
      /** Counts a removal. With an `id`, the same item is only ever counted once. */
      removed(category, id) {
        if (id !== void 0) {
          if (counted.has(id)) return;
          counted.add(id);
        }
        removed[category] += 1;
        schedule();
      },
      hooked: (name) => note(hooked, name),
      problem: (description) => note(problems, description)
    };
  }

  // src/meta/react.ts
  var pageReact = () => window.require("react");

  // src/meta/gate.ts
  function isComponent(value) {
    return typeof value === "function" || typeof value?.$$typeof === "symbol";
  }
  function gate(page2, rule) {
    return (exported) => {
      const Original = exported.get();
      if (!isComponent(Original)) return false;
      function Gate(props) {
        const React = pageReact();
        const h = React.createElement;
        const settings = React.useSyncExternalStore(page2.settings.subscribe, page2.settings.get);
        const [path] = React.useState(() => location.pathname);
        const [revealed, setRevealed] = React.useState(false);
        let verdict = null;
        try {
          if (!revealed) verdict = rule({ props, settings, path });
        } catch (error) {
          console.warn("[adblocker] rule failed, showing the content", error);
        }
        const { category, id } = verdict ?? {};
        React.useEffect(() => {
          if (category) page2.removed(category, id);
        }, [category, id]);
        if (!verdict) return h(Original, props);
        if (verdict.notice === "always" || verdict.notice !== "never" && settings.placeholders) {
          return h(
            "div",
            { "data-adblocker-notice": "" },
            h("span", null, verdict.label),
            h("button", { type: "button", onClick: () => setRevealed(true) }, "Show")
          );
        }
        return verdict.keepNode ? h("div", { "data-adblocker": verdict.category }) : null;
      }
      exported.set(Gate);
      return true;
    };
  }

  // src/meta/haste.ts
  function has(value, key) {
    return (typeof value === "object" || typeof value === "function") && value !== null && key in value;
  }
  var property = (target, key) => ({
    get: () => target[key],
    set: (value) => {
      target[key] = value;
    }
  });
  function defaultExport(args) {
    const module = args[4];
    const exports = args[6];
    if (has(exports, "default")) return property(exports, "default");
    if (!has(module, "exports")) return void 0;
    return has(module.exports, "default") ? property(module.exports, "default") : property(module, "exports");
  }
  function hookModules(host, patches2, onResult) {
    const ours = /* @__PURE__ */ new WeakSet();
    function proxy(fn, apply) {
      const wrapped = new Proxy(fn, { apply });
      ours.add(wrapped);
      return wrapped;
    }
    const patchFactory = (name, factory, patch) => proxy(factory, (target, self, args) => {
      const result = Reflect.apply(target, self, args);
      let patched = false;
      try {
        const exported = defaultExport(args);
        patched = exported !== void 0 && patch(exported);
      } catch (error) {
        console.warn(`[adblocker] could not patch ${name}`, error);
      }
      onResult(name, patched);
      return result;
    });
    function adopt(define) {
      if (typeof define !== "function" || ours.has(define)) return define;
      return proxy(define, (target, self, args) => {
        const [name, , factory] = args;
        const patch = typeof name === "string" ? patches2.get(name) : void 0;
        if (patch && typeof factory === "function" && !ours.has(factory)) {
          args[2] = patchFactory(name, factory, patch);
        }
        return Reflect.apply(target, self, args);
      });
    }
    let current = adopt(host.__d);
    Object.defineProperty(host, "__d", {
      configurable: true,
      enumerable: true,
      get: () => current,
      set: (define) => {
        current = adopt(define);
      }
    });
  }

  // src/meta/relay.ts
  function linkedId(value) {
    const link = value;
    return link?.__ref ?? link?.__refs?.[0];
  }
  var RelayReader = class {
    #stores = /* @__PURE__ */ new Set();
    get connected() {
      return this.#stores.size > 0;
    }
    /** Patch for Relay's publish queue, which is always constructed with the store it writes to. */
    capture = (exported) => {
      const Queue = exported.get();
      if (typeof Queue !== "function") return false;
      exported.set(
        new Proxy(Queue, {
          construct: (target, args, newTarget) => {
            if (typeof args[0]?.getSource === "function") this.#stores.add(args[0]);
            return Reflect.construct(target, args, newTarget);
          }
        })
      );
      return true;
    };
    /** Follows a path from a record, e.g. `read(id, 'actors', 'name')`. Undefined when anything is missing. */
    read(id, ...path) {
      for (const store of this.#stores) {
        const source = store.getSource();
        let value = source.get(id);
        if (!value) continue;
        for (const key of path) {
          value = value[key];
          const next = linkedId(value);
          if (next !== void 0) value = source.get(next);
          if (value === null || value === void 0) return void 0;
        }
        return value;
      }
      return void 0;
    }
  };

  // src/sites/facebook/feed.ts
  function surfaceOf(path) {
    if (path === "/" || path === "/home.php") return "home";
    return /^\/groups\/feed\/?$/.test(path) ? "groups" : "other";
  }
  var unit = (label, category) => ({ label, category, keepNode: true });
  var SPONSORED = unit("Sponsored post removed", "sponsored");
  var REELS = unit("Reels removed", "reels");
  var SUGGESTED = unit("Suggested post removed", "suggested");
  var SUGGESTED_GROUPS = unit("Suggested groups removed", "suggested");
  var SUGGESTION_HEADERS = ["homepage_stream", "groups_tab"].map((location2) => `story_header(location:"${location2}")`);
  function classify(feedUnit2, settings, surface) {
    if (settings.sponsored && feedUnit2.read("sponsored_data", "ad_id")) return SPONSORED;
    if (surface === "other") return null;
    if (settings.reels && feedUnit2.read("showcase_story_type") === "SHOWCASE_SHORT_VIDEO") return REELS;
    if (surface === "home") {
      if (settings.suggestedGroups && feedUnit2.typename === "GroupsYouShouldJoinFeedUnit") return SUGGESTED_GROUPS;
      if (settings.suggested && (feedUnit2.read("actors", "subscribe_status") === "CAN_SUBSCRIBE" || feedUnit2.read("to", "viewer_forum_join_state") === "CAN_JOIN")) {
        return SUGGESTED;
      }
    }
    if (settings.suggested && SUGGESTION_HEADERS.some((header) => feedUnit2.read(header, "title", "text"))) return SUGGESTED;
    return null;
  }
  function findUnitId(props, depth = 4) {
    if (!props) return void 0;
    const id = props.feedUnit?.__id ?? props.feedUnit?.id;
    if (typeof id === "string") return id;
    if (depth === 0) return void 0;
    for (const child of [props.children].flat()) {
      const found = findUnitId(child?.props, depth - 1);
      if (found !== void 0) return found;
    }
    return void 0;
  }

  // src/sites/facebook/rules.ts
  var when = (option, verdict) => ({ settings }) => settings[option] ? verdict : null;
  var UNREADABLE_LIMIT = 10;
  function feedUnit(relay2, page2) {
    let unreadable = 0;
    let everRead = false;
    return ({ props, settings, path }) => {
      const id = findUnitId(props);
      const typename = id === void 0 ? void 0 : relay2.read(id, "__typename");
      if (!relay2.connected) page2.problem("Facebook's data store was not found, so the feed is not filtered.");
      else if (typename !== void 0) everRead = true;
      else if (!everRead && ++unreadable === UNREADABLE_LIMIT) {
        page2.problem("Feed posts could not be read, so the feed is not filtered.");
      }
      if (id === void 0) return null;
      const unit2 = {
        typename: props.unitTypename ?? typename,
        read: (...fields) => relay2.read(id, ...fields)
      };
      const verdict = classify(unit2, settings, surfaceOf(path));
      return verdict && { ...verdict, id };
    };
  }
  function facebookRules(relay2, page2) {
    const ad = { label: "Ad removed", category: "sponsored" };
    const people = { label: "People you may know removed", category: "suggested" };
    const peoplePage = { ...people, notice: "always" };
    return {
      "CometFeedUnitErrorBoundary.react": feedUnit(relay2, page2),
      // Right column: the node left behind lets page.css hide the section's heading too.
      "CometAdsSideFeedUnitItem.react": when("sponsored", { ...ad, keepNode: true }),
      "CometMarketplaceAdCard.react": when("marketplaceAds", ad),
      "SearchCometResultsAd.react": when("searchAds", ad),
      "FBReelsRootWrapper.react": when("reels", { label: "Reels are blocked", category: "reels", notice: "always" }),
      "FBReelsTopOfFeedTrayTile.react": when("reels", { label: "Reels removed", category: "reels" }),
      "CometFeedStoryFBReelsAttachmentStyle.react": ({ settings }) => settings.reels && !settings.keepFriendsReels ? { label: "Reel removed", category: "reels" } : null,
      "FriendingCometPYMKGrid.react": when("peopleYouMayKnow", peoplePage),
      "FriendingCometPYMKPanel.react": when("peopleYouMayKnow", peoplePage),
      "FriendingCometFeedPYMKHScroll.react": when("peopleYouMayKnow", people),
      "StoriesTrayRectangularRoot.react": when("stories", { label: "Stories removed" }),
      "CometHomeRightSideBirthdayReminders.react": when("birthdays", { label: "Birthday reminders removed" }),
      "CometToasterRoot.react": when("toasts", { label: "Pop-up notifications removed", notice: "never" })
    };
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

  // src/sites/facebook/page.ts
  var markRailUnit = (exported) => {
    const unit2 = exported.get();
    const render = unit2?.render;
    if (!unit2 || !render) return false;
    unit2.render = (...args) => pageReact().createElement("div", { "data-adblocker-rail": "" }, render(...args));
    return true;
  };
  var page = connectPage(facebook);
  var relay = new RelayReader();
  var patches = new Map(
    Object.entries(facebookRules(relay, page)).map(([name, rule]) => [name, gate(page, rule)])
  );
  patches.set("relay-runtime/store/RelayPublishQueue", relay.capture);
  patches.set("CometHomeRightRailUnit.react", markRailUnit);
  hookModules(window, patches, (name, patched) => {
    if (patched) page.hooked(name);
    else page.problem(`Facebook changed ${name}, so it is not filtered.`);
  });
})();
