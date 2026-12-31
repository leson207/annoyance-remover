# Adblocker

Removes the ads and feed clutter that general-purpose blockers miss. First supported site: Facebook.
No network requests, no analytics, one permission (`storage`), no runtime dependencies.

## Install

1. Build the extension (Node 22.6+): `npm install && npm run build`. This creates `dist/`.
2. Remove or disable any other Facebook feed cleaner. Two of them hooking the same page will conflict.
3. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, pick `dist/`.
4. Reload any open Facebook tab. After that, popup changes apply instantly.

## Develop

Everything is TypeScript. `dist/` is the compiled output, since Chrome cannot run TypeScript.
Needs Node 22.6+.

    npm install
    npm run build    # or: npm run watch
    npm run check    # type check
    npm test

## Layout

    src/core/        settings, storage, messages: shared by every site
    src/extension/   background (totals, badge), bridge (page <-> extension), popup
    src/meta/        hooks for Meta's module loader, Relay store and React
    src/sites/       one folder per site: options, rules, page entry
    static/          manifest, popup and page styles, icons

## How it works

A script runs in the page before Facebook's own code and intercepts its module loader (`__d`).
Selected React components are put behind a rule. When a rule matches, the component is never
mounted, so nothing inside the ad runs. Feed posts are identified from the data in
Facebook's Relay store, not from visible text.

## Extend

- **New Facebook rule:** add an option in `sites/facebook/site.ts` (the popup picks it up), then map a
  module name to it in `sites/facebook/rules.ts`.
- **New site:** add `sites/<name>/`, list it in `core/sites.ts`, add its entry to `build.ts` and its
  matches to `static/manifest.json`. `src/meta/` is Facebook-stack specific; other sites bring their own hooks.

## When something stops working

Facebook renames internals from time to time. Open the popup on the affected tab: warnings show what
could not be hooked or read, and **Diagnostics** lists what was. Module names are in `rules.ts`, data
fields in `feed.ts`.
