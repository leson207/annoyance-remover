import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSettings } from '../src/core/site.ts';
import { classify, findUnitId, surfaceOf, type FeedUnit } from '../src/sites/facebook/feed.ts';
import { facebook } from '../src/sites/facebook/site.ts';

const defaults = resolveSettings(facebook);
const all = { ...defaults, suggested: true, suggestedGroups: true };

const unit = (fields: Record<string, unknown>, typename = 'Story'): FeedUnit => ({
  typename,
  read: (...path) => fields[path.join('.')],
});

const adFromUnfollowedPage = unit({ 'sponsored_data.ad_id': '1', 'actors.subscribe_status': 'CAN_SUBSCRIBE' });

test('an ad from a page you do not follow is an ad, whether or not suggestions are filtered', () => {
  assert.equal(classify(adFromUnfollowedPage, defaults, 'home')?.category, 'sponsored');
  assert.equal(classify(adFromUnfollowedPage, all, 'home')?.category, 'sponsored');
});

test('ads are removed everywhere, suggestions only in feeds', () => {
  const follow = unit({ 'actors.subscribe_status': 'CAN_SUBSCRIBE' });
  assert.equal(classify(adFromUnfollowedPage, all, 'other')?.category, 'sponsored');
  assert.equal(classify(follow, all, 'home')?.category, 'suggested');
  assert.equal(classify(follow, all, 'groups'), null);
  assert.equal(classify(follow, all, 'other'), null);
  assert.equal(classify(follow, defaults, 'home'), null);
});

test('recognises every other kind of unit', () => {
  const join = unit({ 'to.viewer_forum_join_state': 'CAN_JOIN' });
  const header = unit({ 'story_header(location:"groups_tab").title.text': 'Suggested for you' });
  const reels = unit({ showcase_story_type: 'SHOWCASE_SHORT_VIDEO' });
  const groups = unit({}, 'GroupsYouShouldJoinFeedUnit');

  assert.equal(classify(join, all, 'home')?.category, 'suggested');
  assert.equal(classify(header, all, 'groups')?.category, 'suggested');
  assert.equal(classify(reels, defaults, 'groups')?.category, 'reels');
  assert.equal(classify(groups, all, 'home')?.category, 'suggested');
  assert.equal(classify(unit({}), all, 'home'), null);
});

test('a paused site removes nothing', () => {
  assert.equal(classify(adFromUnfollowedPage, resolveSettings(facebook, { enabled: false }), 'home'), null);
});

test('surfaces', () => {
  assert.equal(surfaceOf('/'), 'home');
  assert.equal(surfaceOf('/groups/feed/'), 'groups');
  assert.equal(surfaceOf('/groups/123'), 'other');
});

test('finds the unit id directly or nested, and gives up quietly', () => {
  assert.equal(findUnitId({ feedUnit: { __id: 'a' } }), 'a');
  const nested = { children: [null, { props: { children: { props: { feedUnit: { __id: 'b' } } } } }] };
  assert.equal(findUnitId(nested), 'b');
  assert.equal(findUnitId({ children: 'text' }), undefined);
  assert.equal(findUnitId(undefined), undefined);
});
