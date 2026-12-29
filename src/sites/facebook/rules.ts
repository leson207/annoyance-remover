// What to remove, keyed by Facebook module name. When Facebook renames a component, fix it here.
import type { Page } from '../../core/page.ts';
import type { Rule, Verdict } from '../../meta/gate.ts';
import type { RelayReader } from '../../meta/relay.ts';
import { classify, findUnitId, surfaceOf } from './feed.ts';
import type { FacebookOption } from './site.ts';

type FacebookRule = Rule<FacebookOption>;

/** The common case: the component goes whenever the option is on. */
const when =
  (option: FacebookOption, verdict: Verdict): FacebookRule =>
  ({ settings }) =>
    settings[option] ? verdict : null;

/** After this many feed units without one readable record, assume Facebook's data changed shape. */
const UNREADABLE_LIMIT = 10;

function feedUnit(relay: RelayReader, page: Page<FacebookOption>): FacebookRule {
  let unreadable = 0;
  let everRead = false;

  return ({ props, settings, path }) => {
    const id = findUnitId(props);
    const typename = id === undefined ? undefined : relay.read(id, '__typename');
    if (!relay.connected) page.problem("Facebook's data store was not found, so the feed is not filtered.");
    else if (typename !== undefined) everRead = true;
    else if (!everRead && ++unreadable === UNREADABLE_LIMIT) {
      page.problem('Feed posts could not be read, so the feed is not filtered.');
    }
    if (id === undefined) return null;

    const unit = {
      typename: props.unitTypename ?? typename,
      read: (...fields: string[]) => relay.read(id, ...fields),
    };
    const verdict = classify(unit, settings, surfaceOf(path));
    return verdict && { ...verdict, id };
  };
}

export function facebookRules(relay: RelayReader, page: Page<FacebookOption>): Record<string, FacebookRule> {
  const ad: Verdict = { label: 'Ad removed', category: 'sponsored' };
  const people: Verdict = { label: 'People you may know removed', category: 'suggested' };
  // These two fill whole pages, so say why the page is empty.
  const peoplePage: Verdict = { ...people, notice: 'always' };

  return {
    'CometFeedUnitErrorBoundary.react': feedUnit(relay, page),

    // Right column: the node left behind lets page.css hide the section's heading too.
    'CometAdsSideFeedUnitItem.react': when('sponsored', { ...ad, keepNode: true }),
    'CometMarketplaceAdCard.react': when('marketplaceAds', ad),
    'SearchCometResultsAd.react': when('searchAds', ad),

    'FBReelsRootWrapper.react': when('reels', { label: 'Reels are blocked', category: 'reels', notice: 'always' }),
    'FBReelsTopOfFeedTrayTile.react': when('reels', { label: 'Reels removed', category: 'reels' }),
    'CometFeedStoryFBReelsAttachmentStyle.react': ({ settings }) =>
      settings.reels && !settings.keepFriendsReels ? { label: 'Reel removed', category: 'reels' } : null,

    'FriendingCometPYMKGrid.react': when('peopleYouMayKnow', peoplePage),
    'FriendingCometPYMKPanel.react': when('peopleYouMayKnow', peoplePage),
    'FriendingCometFeedPYMKHScroll.react': when('peopleYouMayKnow', people),

    'StoriesTrayRectangularRoot.react': when('stories', { label: 'Stories removed' }),
    'CometHomeRightSideBirthdayReminders.react': when('birthdays', { label: 'Birthday reminders removed' }),
    'CometToasterRoot.react': when('toasts', { label: 'Pop-up notifications removed', notice: 'never' }),
  };
}
