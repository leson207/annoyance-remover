// Entry point in Facebook's own JavaScript world. Must run before any of the page's scripts.
import { connectPage } from '../../core/page.ts';
import { gate } from '../../meta/gate.ts';
import { hookModules, type ModulePatch } from '../../meta/haste.ts';
import { pageReact } from '../../meta/react.ts';
import { RelayReader } from '../../meta/relay.ts';
import { facebookRules } from './rules.ts';
import { facebook } from './site.ts';

/**
 * Wraps a right-column section so page.css can hide it, heading included, once its ad is removed.
 * The export is a forwardRef, so its `render` is what gets replaced.
 */
const markRailUnit: ModulePatch = (exported) => {
  const unit = exported.get() as { render?: Function } | undefined;
  const render = unit?.render;
  if (!unit || !render) return false;
  unit.render = (...args: unknown[]) =>
    pageReact().createElement('div', { 'data-adblocker-rail': '' }, render(...args));
  return true;
};

const page = connectPage(facebook);
const relay = new RelayReader();

const patches = new Map<string, ModulePatch>(
  Object.entries(facebookRules(relay, page)).map(([name, rule]) => [name, gate(page, rule)]),
);
patches.set('relay-runtime/store/RelayPublishQueue', relay.capture);
patches.set('CometHomeRightRailUnit.react', markRailUnit);

hookModules(window as { __d?: unknown }, patches, (name, patched) => {
  if (patched) page.hooked(name);
  else page.problem(`Facebook changed ${name}, so it is not filtered.`);
});
