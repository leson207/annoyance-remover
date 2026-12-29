import type { Settings } from './site.ts';
import type { Counts } from './stats.ts';

/** How the page script is doing, shown in the popup. */
export interface Health {
  hooked: string[];
  problems: string[];
}

// Page world <-> bridge, over window.postMessage.
export type PageMessage = { type: 'hello' } | { type: 'report'; removed: Counts; health: Health };
export type BridgeMessage = { type: 'settings'; settings: Settings };

// Inside the extension, over chrome.runtime.
export interface RemovedMessage {
  type: 'removed';
  site: string;
  delta: Counts;
  tabTotal: number;
}
export interface StatusRequest {
  type: 'status';
}
export interface TabStatus {
  site: string;
  removed: Counts;
  health: Health;
}

interface Senders {
  page: PageMessage;
  bridge: BridgeMessage;
}

const TAG = '__adblocker';

export function send<S extends keyof Senders>(from: S, message: Senders[S]): void {
  window.postMessage({ [TAG]: from, message }, location.origin);
}

export function receive<S extends keyof Senders>(from: S, handle: (message: Senders[S]) => void): void {
  window.addEventListener('message', ({ source, data }) => {
    if (source === window && data?.[TAG] === from && data.message) handle(data.message);
  });
}
