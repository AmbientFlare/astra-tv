import React, {useEffect, useRef} from 'react';
import {Animated, Dimensions, FlatList, View} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {HomeScreen} from '../src/screens/HomeScreen';
import {getRandomTitles} from '../src/services/jellyfin/itemCollections';
import {
  getLatestItems,
  getNextUp,
  getResumeItems,
} from '../src/services/jellyfin';
import type {JellyfinLibrary} from '../src/services/jellyfin';
import {defaultUserPreferences, ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  getItems: jest.fn(async () => []),
  getLatestItems: jest.fn(async () => []),
  getNextUp: jest.fn(async () => []),
  getResumeItems: jest.fn(async () => []),
}));

jest.mock('../src/services/jellyfin/itemCollections', () => ({
  getRandomTitles: jest.fn(async () => []),
}));

const profile: ServerProfile = {
  id: 'sample-profile',
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'https://example.test',
  userId: 'sample-user',
  accessToken: 'sample-token',
  lastUsed: 0,
};

it('merges the first row, plays on Select and opens details on long Select', async () => {
  const resume = {
    id: 'resume',
    name: 'Sample Film',
    type: 'Movie',
    resumePositionTicks: 2,
    runTimeTicks: 10,
  };
  const next = {
    id: 'next',
    name: 'Sample Episode',
    type: 'Episode',
    seriesName: 'Sample Series',
  };
  const latest = {id: 'latest', name: 'New Film', type: 'Movie'};
  jest.mocked(getResumeItems).mockResolvedValueOnce([resume]);
  jest.mocked(getNextUp).mockResolvedValueOnce([next]);
  jest.mocked(getLatestItems).mockResolvedValueOnce([latest]);
  const onPlayItem = jest.fn();
  const onOpenItem = jest.fn();
  const screen = render(
    <HomeScreen
      serverProfile={profile}
      preferences={{
        ...defaultUserPreferences,
        homeRows: [
          {id: 'continue', visible: true},
          {id: 'latestMovies', visible: true},
        ],
      }}
      onPlayItem={onPlayItem}
      onOpenItem={onOpenItem}
    />,
  );
  // Each row's wide spot holds its first item; the strip holds the rest.
  const resumeCard = await screen.findByTestId('row-wide-continue');
  const latestCard = await screen.findByTestId('row-wide-latestMovies');
  expect(
    React.Children.toArray(
      screen.getByTestId('row-track-continue').props.children,
    ),
  ).toHaveLength(2);
  fireEvent.press(resumeCard);
  fireEvent(resumeCard, 'longPress');
  fireEvent.press(latestCard);
  expect(onPlayItem.mock.calls).toEqual([[resume]]);
  expect(onOpenItem.mock.calls).toEqual([[resume], [latest]]);
});

describe('the hero and the rows', () => {
  // Every mounted key handler hears a press, as on the device.
  const handlers = new Map<object, (event: never) => void>();
  // The test renderer has no focus engine: record what Home asks to focus.
  const focusRequests: string[] = [];
  beforeAll(() => {
    jest
      .mocked(useTVEventHandler)
      .mockImplementation((handler: (event: never) => void) => {
        const id = useRef({}).current;
        handlers.set(id, handler);
        useEffect(() => () => void handlers.delete(id), [id]);
      });
    (
      View as unknown as {prototype: {requestTVFocus?: () => void}}
    ).prototype.requestTVFocus = function (this: {props: {testID?: string}}) {
      focusRequests.push(this.props.testID ?? '');
    };
  });
  afterAll(() => {
    jest.mocked(useTVEventHandler).mockReset();
    delete (View as unknown as {prototype: {requestTVFocus?: () => void}})
      .prototype.requestTVFocus;
  });
  beforeEach(() => {
    focusRequests.length = 0;
  });

  const press = (eventType: string) =>
    act(() => {
      [...handlers.values()].forEach((handler) =>
        handler({eventType, eventKeyAction: 0} as never),
      );
    });
  const lastFocus = () => focusRequests.at(-1);

  const film = (id: string) => ({
    id,
    name: `Sample ${id}`,
    type: 'Movie',
    backdropUrl: `https://example.test/${id}.jpg`,
  });
  const films: JellyfinLibrary[] = [{id: 'L1', name: 'Films', type: 'movies'}];
  const homeRows = [
    {id: 'continue' as const, visible: true},
    {id: 'latestMovies' as const, visible: true},
  ];

  const renderHome = (
    heroTitles: ReturnType<typeof film>[],
    extra: Partial<React.ComponentProps<typeof HomeScreen>> = {},
    latest = [film('latest')],
  ) => {
    jest.mocked(getRandomTitles).mockResolvedValue(heroTitles);
    jest.mocked(getResumeItems).mockResolvedValue([film('resume')]);
    jest.mocked(getNextUp).mockResolvedValue([]);
    jest.mocked(getLatestItems).mockResolvedValue(latest);
    let back: (() => boolean) | undefined;
    const screen = render(
      <HomeScreen
        // A fresh profile per test: the hero picks its titles once per profile.
        serverProfile={{...profile}}
        libraries={films}
        preferences={{...defaultUserPreferences, homeRows}}
        registerBack={(handler) => {
          back = handler;
          return () => undefined;
        }}
        {...extra}
      />,
    );
    return {screen, back: () => back?.()};
  };

  it('launches on the More Info pill and opens the shown title on Select', async () => {
    const onOpenItem = jest.fn();
    const {screen} = renderHome([film('h1'), film('h2')], {onOpenItem});
    const pill = await screen.findByTestId('home-hero-more-info');
    await waitFor(() => expect(lastFocus()).toBe('home-hero-more-info'));
    fireEvent.press(pill);
    // The titles are shuffled, so check it opened the one the pill names.
    expect(onOpenItem).toHaveBeenCalledTimes(1);
    const opened = onOpenItem.mock.calls[0][0];
    expect(['h1', 'h2']).toContain(opened.id);
    expect(pill.props.accessibilityLabel).toContain(opened.name);
  });

  it('keeps Left and Right on the pill so the hero handles them itself', async () => {
    const {screen} = renderHome([film('h1'), film('h2')]);
    const pill = await screen.findByTestId('home-hero-more-info');
    // Without a trap the TV's own focus search also moves focus sideways,
    // off the hero and into a row, while the hero turns its page.
    let guide = pill.parent;
    while (guide && guide.props.trapFocusRight === undefined) {
      guide = guide.parent;
    }
    expect(guide?.props).toMatchObject({
      trapFocusLeft: true,
      trapFocusRight: true,
    });
  });

  it('moves Down to Row 1 and Up from Row 1 back to the pill', async () => {
    const {screen} = renderHome([film('h1')]);
    const pill = await screen.findByTestId('home-hero-more-info');
    fireEvent(pill, 'focus');
    press('down');
    await waitFor(() => expect(lastFocus()).toBe('row-wide-continue'));
    fireEvent(pill, 'blur');
    fireEvent(screen.getByTestId('row-wide-continue'), 'focus');
    press('up');
    await waitFor(() => expect(lastFocus()).toBe('home-hero-more-info'));
  });

  it('fades the hero out in the rows, so none of it shows above Row 1', async () => {
    // Native-driven animations never report back under Jest: land each one.
    const timing = jest
      .spyOn(Animated, 'timing')
      .mockImplementation((value, config) => ({
        start: (done) => {
          (value as Animated.Value).setValue(config.toValue as number);
          done?.({finished: true});
        },
        stop: () => undefined,
        reset: () => undefined,
      }));
    const {screen} = renderHome([film('h1')]);
    const pill = await screen.findByTestId('home-hero-more-info');
    const opacity = () => {
      const style = [screen.getByTestId('home-hero-frame').props.style].flat();
      const value = Object.assign({}, ...style).opacity;
      return typeof value === 'number' ? value : value?.__getValue();
    };
    expect(opacity()).toBe(1);
    fireEvent(pill, 'focus');
    press('down');
    fireEvent(pill, 'blur');
    fireEvent(screen.getByTestId('row-wide-continue'), 'focus');
    // The hero only slides up until its bottom edge meets Row 1's gap.
    await waitFor(() => expect(opacity()).toBe(0));
    timing.mockRestore();
  });

  it('keeps the focused row at the top after the row above it shrinks', async () => {
    const scrolls = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    const {screen} = renderHome([film('h1')]);
    const pill = await screen.findByTestId('home-hero-more-info');
    fireEvent(pill, 'focus');
    press('down');
    fireEvent(pill, 'blur');
    const row1 = screen.getByTestId('row-wide-continue');
    fireEvent(row1, 'focus');
    press('down');
    fireEvent(row1, 'blur');
    fireEvent(await screen.findByTestId('row-wide-latestMovies'), 'focus');
    scrolls.mockClear();
    // Row 1 drops its details once focus leaves it, after the list has
    // already scrolled: Row 2 has to be put back at the top.
    fireEvent(screen.getByTestId('home-row-slot-continue'), 'layout', {
      nativeEvent: {layout: {x: 0, y: 0, width: 800, height: 180}},
    });
    expect(scrolls).toHaveBeenCalledWith(
      expect.objectContaining({index: 1, viewPosition: 0}),
    );
    scrolls.mockRestore();
  });

  it('leaves room below the last row so it can sit at the top too', async () => {
    const {screen} = renderHome([film('h1')]);
    await screen.findByTestId('row-wide-latestMovies');
    const footer = screen.getByTestId('home-list-footer');
    // A full list height: whatever row is focused can scroll to the top.
    expect([footer.props.style].flat()).toContainEqual({
      height: Dimensions.get('window').height - 48,
    });
  });

  it('goes back to the hero from Row 2, and asks to exit from the hero', async () => {
    const {screen, back} = renderHome([film('h1')]);
    const pill = await screen.findByTestId('home-hero-more-info');
    fireEvent(pill, 'focus');
    press('down');
    fireEvent(pill, 'blur');
    const row2 = await screen.findByTestId('row-wide-latestMovies');
    fireEvent(row2, 'focus');
    focusRequests.length = 0;
    let handled: boolean | undefined;
    act(() => {
      handled = back();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(lastFocus()).toBe('home-hero-more-info'));
    fireEvent(row2, 'blur');
    fireEvent(pill, 'focus');
    expect(back()).toBe(false);
  });

  it('goes Down from the hero to Row 1 after leaving a See all tile', async () => {
    const latest = Array.from({length: 21}, (_, i) => film(`latest${i}`));
    const {screen, back} = renderHome(
      [film('h1')],
      {
        libraries: [...films, {id: 'L2', name: 'Shows', type: 'tvshows'}],
        preferences: {
          ...defaultUserPreferences,
          homeRows: [...homeRows, {id: 'latestShows', visible: true}],
        },
      },
      latest,
    );
    const pill = await screen.findByTestId('home-hero-more-info');
    const row2 = await screen.findByTestId('row-wide-latestMovies');
    const row3 = await screen.findByTestId('row-wide-latestShows');
    const row3Label = row3.props.accessibilityLabel;
    fireEvent(pill, 'blur');
    fireEvent(row2, 'focus');
    // Right across the 20 cards onto the See all tile.
    for (let i = 0; i < 20; i++) {
      press('right');
    }
    await waitFor(() => expect(row2.props.accessibilityLabel).toBe('See all'));
    act(() => {
      back();
    });
    fireEvent(row2, 'blur');
    fireEvent(pill, 'focus');
    focusRequests.length = 0;
    press('down');
    await waitFor(() => expect(lastFocus()).toBe('row-wide-continue'));
    // Key handlers run in no set order on the device: Home itself must not
    // also act on the Down, which would move Row 3 to the stale column.
    expect(focusRequests).not.toContain('row-wide-latestShows');
    // The wide spot's label trails a column change by DETAILS_DELAY_MS.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(
      screen.getByTestId('row-wide-latestShows').props.accessibilityLabel,
    ).toBe(row3Label);
  });

  it('starts on Row 1 card 1 and reports no hero when there are no titles', async () => {
    const onReady = jest.fn();
    const {screen} = renderHome([], {onReady});
    await waitFor(() => expect(lastFocus()).toBe('row-wide-continue'));
    expect(screen.queryByTestId('home-hero-more-info')).toBeNull();
    await waitFor(() =>
      expect(onReady).toHaveBeenCalledWith({
        heroReady: 'none',
        rowsReady: true,
      }),
    );
  });
});
