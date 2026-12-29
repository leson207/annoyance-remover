import type { Site } from '../../core/site.ts';

export const facebook = {
  id: 'facebook',
  name: 'Facebook',
  hosts: ['www.facebook.com', 'web.facebook.com'],
  options: [
    { key: 'sponsored', group: 'Ads', label: 'Sponsored posts and ads', default: true },
    { key: 'marketplaceAds', group: 'Ads', label: 'Marketplace ads', default: true },
    { key: 'searchAds', group: 'Ads', label: 'Search result ads', default: true },
    { key: 'reels', group: 'Reels', label: 'Block Reels', default: true },
    { key: 'keepFriendsReels', group: 'Reels', label: "Except friends' reels", default: false, requires: 'reels' },
    {
      key: 'suggested',
      group: 'Feed',
      label: 'Suggested posts',
      hint: 'May leave your feed sparse',
      default: false,
    },
    { key: 'suggestedGroups', group: 'Feed', label: 'Suggested groups', default: false },
    { key: 'peopleYouMayKnow', group: 'Feed', label: 'People you may know', default: false },
    { key: 'stories', group: 'Feed', label: 'Stories', default: false },
    { key: 'birthdays', group: 'Other', label: 'Birthday reminders', default: false },
    { key: 'toasts', group: 'Other', label: 'Pop-up notifications', default: false },
    { key: 'placeholders', group: 'Other', label: 'Show what was removed', default: false },
  ],
} as const satisfies Site;

export type FacebookOption = (typeof facebook.options)[number]['key'];
