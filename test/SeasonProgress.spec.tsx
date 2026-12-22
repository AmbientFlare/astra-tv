/**
 * Issue #28: after an episode, show how much of the season is left, so the
 * viewer can decide whether to watch another. Next Up cards carry the
 * season's unwatched count, and the episode page lists the rest of the season.
 */
jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => 'test-installation'),
  getDeviceId: () => 'test-installation',
}));

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');

  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
  };
});

jest.mock('../src/components/FocusableItem', () => {
  const MockReact = require('react');
  const {View} = require('react-native');

  return {
    FocusableItem: ({
      children,
      focusedStyle: _focusedStyle,
      hasTVPreferredFocus: _hasTVPreferredFocus,
      ...props
    }: Record<string, unknown>) =>
      MockReact.createElement(View, props, children),
  };
});

import 'react-native';

import {getNextUp} from '../src/services/jellyfin';
import {ServerProfile} from '../src/services/storage';

const profile: ServerProfile = {
  accessToken: 'token-123',
  id: 'server:user',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
};

const respond = (body: unknown) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify(body),
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('getNextUp', () => {
  it("adds each season's unwatched count from one season request", async () => {
    const calls: string[] = [];

    global.fetch = jest.fn(async (url: string) => {
      calls.push(url);

      if (url.includes('/Shows/NextUp')) {
        return respond({
          Items: [
            {Id: 'e1', Name: 'One', Type: 'Episode', SeasonId: 's1'},
            {Id: 'e2', Name: 'Two', Type: 'Episode', SeasonId: 's2'},
            {Id: 'e3', Name: 'Three', Type: 'Episode', SeasonId: 's1'},
          ],
        });
      }

      return respond({
        Items: [
          {Id: 's1', Type: 'Season', UserData: {UnplayedItemCount: 9}},
          {Id: 's2', Type: 'Season', UserData: {UnplayedItemCount: 1}},
        ],
      });
    }) as unknown as typeof fetch;

    const items = await getNextUp(profile.serverUrl, 'token-123', 'user-1');

    expect(calls).toHaveLength(2);
    expect(decodeURIComponent(calls[1])).toContain('Ids=s1,s2');
    expect(items.map((item) => item.seasonUnplayedCount)).toEqual([9, 1, 9]);
  });

  it('skips the season request when nothing is up next', async () => {
    // An empty Ids filter would return the user's root folders instead.
    const calls: string[] = [];

    global.fetch = jest.fn(async (url: string) => {
      calls.push(url);
      return respond({Items: []});
    }) as unknown as typeof fetch;

    await expect(
      getNextUp(profile.serverUrl, 'token-123', 'user-1'),
    ).resolves.toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('still returns the row when the season request fails', async () => {
    global.fetch = jest.fn(async (url: string) =>
      url.includes('/Shows/NextUp')
        ? respond({
            Items: [{Id: 'e1', Name: 'One', Type: 'Episode', SeasonId: 's1'}],
          })
        : {ok: false, status: 500, text: async () => 'boom'},
    ) as unknown as typeof fetch;

    const items = await getNextUp(profile.serverUrl, 'token-123', 'user-1');

    expect(items.map((item) => item.id)).toEqual(['e1']);
    expect(items[0].seasonUnplayedCount).toBeUndefined();
  });
});
