import type { RemovedMessage } from '../core/messages.ts';
import { addStats } from '../core/storage.ts';

// storage has no atomic increment and several tabs report at once, so writes are chained.
let writes: Promise<unknown> = Promise.resolve();

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

void chrome.action.setBadgeBackgroundColor({ color: '#475569' });

chrome.runtime.onMessage.addListener((message: RemovedMessage, sender) => {
  if (message.type !== 'removed') return;
  writes = writes.then(() => addStats(message.site, message.delta)).catch(console.error);
  const tabId = sender.tab?.id;
  if (tabId === undefined) return;
  // Rejects when the tab was closed in the meantime.
  chrome.action.setBadgeText({ tabId, text: compact.format(message.tabTotal) }).catch(() => {});
});
