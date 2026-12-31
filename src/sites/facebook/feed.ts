// Decides what a feed unit is. Pure, so it can be tested without a browser.
import type { Settings } from '../../core/site.ts';
import type { Category } from '../../core/stats.ts';
import type { Props, Verdict } from '../../meta/gate.ts';
import type { FacebookOption } from './site.ts';

export interface FeedUnit {
  typename: unknown;
  /** Reads a field of the unit's Relay record, following links. */
  read(...path: string[]): unknown;
}

export type Surface = 'home' | 'groups' | 'other';

export function surfaceOf(path: string): Surface {
  if (path === '/' || path === '/home.php') return 'home';
  return /^\/groups\/feed\/?$/.test(path) ? 'groups' : 'other';
}

/** A removed unit keeps an empty node, so infinite scrolling still has elements to observe. */
const unit = (label: string, category: Category): Verdict => ({ label, category, keepNode: true });

const SPONSORED = unit('Sponsored post removed', 'sponsored');
const REELS = unit('Reels removed', 'reels');
const SUGGESTED = unit('Suggested post removed', 'suggested');
const SUGGESTED_GROUPS = unit('Suggested groups removed', 'suggested');

/** Relay keys a field with arguments as `name(arg:"value")`. These exist only on recommended posts. */
const SUGGESTION_HEADERS = ['homepage_stream', 'groups_tab'].map((location) => `story_header(location:"${location}")`);

export function classify(feedUnit: FeedUnit, settings: Settings<FacebookOption>, surface: Surface): Verdict | null {
  // Ads first and everywhere: most come from pages the user doesn't follow and would also look "suggested".
  if (settings.sponsored && feedUnit.read('sponsored_data', 'ad_id')) return SPONSORED;

  // Anywhere else (a profile, a page, a group) the user chose to look at this content.
  if (surface === 'other') return null;

  if (settings.reels && feedUnit.read('showcase_story_type') === 'SHOWCASE_SHORT_VIDEO') return REELS;

  if (surface === 'home') {
    if (settings.suggestedGroups && feedUnit.typename === 'GroupsYouShouldJoinFeedUnit') return SUGGESTED_GROUPS;
    if (
      settings.suggested &&
      (feedUnit.read('actors', 'subscribe_status') === 'CAN_SUBSCRIBE' ||
        feedUnit.read('to', 'viewer_forum_join_state') === 'CAN_JOIN')
    ) {
      return SUGGESTED;
    }
  }

  if (settings.suggested && SUGGESTION_HEADERS.some((header) => feedUnit.read(header, 'title', 'text'))) return SUGGESTED;

  return null;
}

/** The boundary around a feed unit receives the unit either directly or a few elements further down. */
export function findUnitId(props: Props | undefined, depth = 4): string | undefined {
  if (!props) return undefined;
  const unit = props.feedUnit as { __id?: unknown; id?: unknown } | null | undefined;
  const id = unit?.__id ?? unit?.id;
  if (typeof id === 'string') return id;
  if (depth === 0) return undefined;
  for (const child of [props.children].flat()) {
    const found = findUnitId((child as { props?: Props } | null | undefined)?.props, depth - 1);
    if (found !== undefined) return found;
  }
  return undefined;
}
