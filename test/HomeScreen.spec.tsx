import React, {useEffect, useRef} from 'react';
import {Animated, AppState, Dimensions, View} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import type {ReactTestInstance} from 'react-test-renderer';
import {
  useKeplerBackHandler,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {HomeScreen} from '../src/screens/HomeScreen';
import {ROW_PAD_BOTTOM} from '../src/screens/HomeScreen/HomeRow';
import {getRandomTitles} from '../src/services/jellyfin/itemCollections';
import {
  getLatestItems,
  getNextUp,
  getResumeItems,
  getSeriesNextUp,
} from '../src/services/jellyfin';
import type {JellyfinLibrary} from '../src/services/jellyfin';
import {setPlayed} from '../src/services/jellyfin/reporting';
import {
  defaultUserPreferences,
  ServerProfile,
  writeVersionPick,
} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  getItems: jest.fn(async () => []),
  getLatestItems: jest.fn(async () => []),
  getNextUp: jest.fn(async () => []),
  getResumeItems: jest.fn(async () => []),
  getSeriesNextUp: jest.fn(async () => null),
}));

jest.mock('../src/services/jellyfin/reporting', () => ({
  setFavorite: jest.fn(async () => undefined),
  setPlayed: jest.fn(async () => undefined),
}));

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  writeVersionPick: jest.fn(async () => undefined),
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

it('merges the first row, plays on Select and opens the actions on long Select', async () => {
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
  // Each row's spot holds its first item; every item rides the belt.
  const resumeCard = await screen.findByTestId('row-wide-continue');
  const latestCard = await screen.findByTestId('row-wide-latestMovies');
  expect(
    React.Children.toArray(
      screen.getByTestId('row-belt-continue').props.children,
    ),
  ).toHaveLength(2);
  fireEvent.press(resumeCard);
  fireEvent(resumeCard, 'longPress', {nativeEvent: {reason: 'hold'}});
  expect(await screen.findByTestId('poster-action-menu')).toBeTruthy();
  fireEvent.press(latestCard);
  expect(onPlayItem.mock.calls).toEqual([[resume]]);
  expect(onOpenItem.mock.calls).toEqual([[latest]]);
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
        useEffect(() => () => {
          handlers.delete(id);
        }, [id]);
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

  it('reveals the hero and ordered rows together after the last request', async () => {
    let finishHero!: (items: ReturnType<typeof film>[]) => void;
    let finishLatest!: (items: ReturnType<typeof film>[]) => void;
    jest.mocked(getRandomTitles).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishHero = resolve;
        }),
    );
    jest.mocked(getLatestItems).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishLatest = resolve;
        }),
    );
    const onReady = jest.fn();
    const {screen} = renderHome([], {onReady});
    await waitFor(() => expect(finishHero).toBeDefined());
    expect(screen.getByTestId('home-initial-loading')).toBeTruthy();
    expect(screen.queryByTestId('home-rows')).toBeNull();
    await act(async () => finishHero([film('hero')]));
    expect(screen.queryByTestId('home-hero')).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
    expect(focusRequests).toEqual([]);
    await act(async () => finishLatest([film('latest')]));
    expect(screen.getByTestId('home-hero')).toBeTruthy();
    expect(screen.getByTestId('row-wide-continue')).toBeTruthy();
    expect(screen.queryByTestId('home-initial-loading')).toBeNull();
    await waitFor(() => expect(lastFocus()).toBe('home-hero-more-info'));
  });

  it('reveals available rows when the hero stalls', async () => {
    jest.useFakeTimers();
    try {
      jest
        .mocked(getRandomTitles)
        .mockImplementationOnce(() => new Promise(() => {}));
      const {screen} = renderHome([]);
      await act(async () => {});
      expect(screen.getByTestId('home-initial-loading')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(8000);
      });
      expect(screen.getByTestId('row-wide-continue')).toBeTruthy();
      expect(screen.queryByTestId('home-initial-loading')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers retry if no content arrives before the deadline', async () => {
    jest.useFakeTimers();
    try {
      jest
        .mocked(getResumeItems)
        .mockImplementationOnce(() => new Promise(() => {}));
      const {screen} = renderHome([], {}, []);
      await act(async () => {
        jest.advanceTimersByTime(8000);
      });
      fireEvent.press(screen.getByTestId('home-libraries-retry'));
      await act(async () => {});
      expect(screen.getByTestId('row-wide-continue')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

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

  // Down from the hero to Row 1, then on to each row after it in turn.
  const walkDown = async (screen: ReturnType<typeof render>, ids: string[]) => {
    const pill = await screen.findByTestId('home-hero-more-info');
    fireEvent(pill, 'focus');
    let from = pill;
    for (const id of ids) {
      press('down');
      fireEvent(from, 'blur');
      const card = await screen.findByTestId(`row-wide-${id}`);
      fireEvent(card, 'focus');
      from = card;
    }
  };
  const threeRows = {
    libraries: [
      ...films,
      {id: 'L2', name: 'Shows', type: 'tvshows'},
    ] as JellyfinLibrary[],
    preferences: {
      ...defaultUserPreferences,
      homeRows: [...homeRows, {id: 'latestShows' as const, visible: true}],
    },
  };
  // The rows the screen lays out, top to bottom, and which sit above it.
  const slots = (screen: ReturnType<typeof render>) =>
    screen.UNSAFE_root.findAll(
      (node) =>
        typeof node.type === 'string' &&
        /^home-row-slot-/.test(node.props.testID ?? ''),
    ).map((node) => {
      const style = Object.assign({}, ...[node.props.style].flat());
      const id = node.props.testID.replace('home-row-slot-', '');
      if (style.bottom === '100%') {
        return `above:${id}`;
      }
      // The row below hangs its empty bottom padding past the screen's
      // edge, so its cards end on the edge itself.
      return style.position === 'absolute' && style.bottom === -ROW_PAD_BOTTOM
        ? `bottom:${id}`
        : id;
    });

  it('puts the focused row at the top with only the next row below it', async () => {
    const {screen} = renderHome([film('h1')], threeRows);
    await screen.findByTestId('row-wide-latestMovies');
    // Under the hero: Row 1 and the row below it, nothing more.
    expect(slots(screen)).toEqual(['continue', 'bottom:latestMovies']);
    await walkDown(screen, ['continue', 'latestMovies']);
    // Row 2 takes Row 1's place; Row 1 waits just above, off screen. The
    // next row sits on the screen's bottom edge, leaving the middle to the
    // details.
    await waitFor(() =>
      expect(slots(screen)).toEqual([
        'above:continue',
        'latestMovies',
        'bottom:latestShows',
      ]),
    );
  });

  it('runs the rows down to the bottom edge of the screen', async () => {
    const {screen} = renderHome([film('h1')], threeRows);
    await screen.findByTestId('row-wide-latestMovies');
    const style = Object.assign(
      {},
      ...[screen.getByTestId('home-rows').props.style].flat(),
    );
    // The rows start SAFE_Y + ROW_TOP_GAP (32 dp) from the top once the
    // hero lifts away, and end at the screen's edge rather than its margin.
    expect(style.height).toBe(Dimensions.get('window').height - 32);
  });

  it('keeps the last row at the top with empty space below it', async () => {
    const {screen} = renderHome([film('h1')], threeRows);
    await walkDown(screen, ['continue', 'latestMovies', 'latestShows']);
    await waitFor(() =>
      expect(slots(screen)).toEqual(['above:latestMovies', 'latestShows']),
    );
    // Down from the last row goes nowhere.
    focusRequests.length = 0;
    press('down');
    expect(focusRequests).toEqual([]);
    expect(slots(screen)).toEqual(['above:latestMovies', 'latestShows']);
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

  it('a row starts from its first title again after the app comes back', async () => {
    const appState = jest.mocked(AppState.addEventListener);
    appState.mockClear();
    const onOpenItem = jest.fn();
    const {screen} = renderHome([film('h1')], {onOpenItem}, [
      film('a'),
      film('b'),
      film('c'),
    ]);
    const pill = await screen.findByTestId('home-hero-more-info');
    fireEvent(pill, 'focus');
    press('down');
    fireEvent(pill, 'blur');
    const row2 = await screen.findByTestId('row-wide-latestMovies');
    fireEvent(row2, 'focus');
    press('right');
    fireEvent.press(row2);
    expect(onOpenItem).toHaveBeenLastCalledWith(
      expect.objectContaining({id: 'b'}),
    );

    // Exiting only sends the app to the background; a relaunch resumes it.
    const listeners = appState.mock.calls.map(
      ([, listener]) => listener as (state: string) => void,
    );
    act(() => {
      listeners.forEach((listener) => listener('background'));
      listeners.forEach((listener) => listener('active'));
    });
    fireEvent.press(row2);
    expect(onOpenItem).toHaveBeenLastCalledWith(
      expect.objectContaining({id: 'a'}),
    );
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
    expect(focusRequests).not.toContain('row-wide-latestMovies');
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

describe('quick actions on a card', () => {
  const focusRequests: string[] = [];
  const backListeners: Array<() => boolean> = [];
  type Holder = {prototype: {requestTVFocus?: () => void}};
  const keyHandlers = new Set<(event: never) => void>();
  beforeAll(() => {
    jest
      .mocked(useTVEventHandler)
      .mockImplementation((handler: (event: never) => void) => {
        keyHandlers.add(handler);
      });
    jest.mocked(useKeplerBackHandler).mockImplementation(
      () =>
        ({
          addEventListener: (_event: string, listener: () => boolean) => {
            backListeners.push(listener);
            return {remove: jest.fn()};
          },
          exitApp: jest.fn(),
        } as never),
    );
    (View as unknown as Holder).prototype.requestTVFocus = function (this: {
      props: {testID?: string};
    }) {
      focusRequests.push(this.props.testID ?? '');
    };
  });
  afterAll(() => {
    jest.mocked(useKeplerBackHandler).mockReset();
    delete (View as unknown as Holder).prototype.requestTVFocus;
  });
  beforeEach(() => {
    focusRequests.length = 0;
    backListeners.length = 0;
    keyHandlers.clear();
    jest.mocked(setPlayed).mockClear();
  });

  const albums: JellyfinLibrary[] = [{id: 'M1', name: 'Albums', type: 'music'}];
  const renderMusicRow = async (
    item: Record<string, unknown>,
    extra: Partial<React.ComponentProps<typeof HomeScreen>> = {},
  ) => {
    jest.mocked(getRandomTitles).mockResolvedValue([]);
    jest.mocked(getLatestItems).mockResolvedValue([item as never]);
    const screen = render(
      <HomeScreen
        serverProfile={{...profile}}
        libraries={albums}
        preferences={{
          ...defaultUserPreferences,
          homeRows: [{id: 'latestMusic', visible: true}],
        }}
        {...extra}
      />,
    );
    return {screen, card: await screen.findByTestId(`home-card-${item.id}`)};
  };
  const hold = (card: ReactTestInstance, reason = 'hold') =>
    fireEvent(card, 'longPress', {nativeEvent: {reason}});
  // The menu takes a row press only after a fresh Select key-down.
  const pressRow = async (
    screen: ReturnType<typeof render>,
    testID: string,
  ) => {
    const row = await screen.findByTestId(testID);
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    act(() =>
      keyHandlers.forEach((handler) =>
        handler({eventType: 'select', eventKeyAction: 0} as never),
      ),
    );
    now.mockRestore();
    fireEvent.press(row);
  };

  const film = {id: 'f1', name: 'Sample Film', type: 'Movie'};

  it('holding a card opens its actions and does not open the item', async () => {
    const onOpenItem = jest.fn();
    const {screen, card} = await renderMusicRow(film, {onOpenItem});
    hold(card);
    expect(await screen.findByTestId('poster-action-menu')).toBeTruthy();
    expect(screen.getByTestId('poster-action-play')).toBeTruthy();
    expect(onOpenItem).not.toHaveBeenCalled();
  });

  it('Menu on a card opens its actions', async () => {
    const {screen, card} = await renderMusicRow(film);
    hold(card, 'menu');
    expect(await screen.findByTestId('poster-action-menu')).toBeTruthy();
  });

  it("mark watched updates the card's check mark without reloading", async () => {
    const {screen, card} = await renderMusicRow(film);
    const loads = jest.mocked(getLatestItems).mock.calls.length;
    expect(screen.UNSAFE_queryAllByProps({countPill: '✓'})).toHaveLength(0);
    hold(card);
    await pressRow(screen, 'poster-action-markWatched');
    await waitFor(() =>
      expect(
        screen.UNSAFE_queryAllByProps({countPill: '✓'}).length,
      ).toBeGreaterThan(0),
    );
    expect(setPlayed).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'f1',
      true,
    );
    expect(jest.mocked(getLatestItems).mock.calls).toHaveLength(loads);
    expect(screen.queryByTestId('poster-action-menu')).toBeNull();
  });

  it('keeps the menu open and says so when the server refuses', async () => {
    jest.mocked(setPlayed).mockRejectedValueOnce(new Error('refused'));
    const {screen, card} = await renderMusicRow(film);
    hold(card);
    await pressRow(screen, 'poster-action-markWatched');
    expect(await screen.findByText("Couldn't update. Try again.")).toBeTruthy();
    expect(screen.getByTestId('poster-action-menu')).toBeTruthy();
    expect(screen.UNSAFE_queryAllByProps({countPill: '✓'})).toHaveLength(0);
  });

  it('Back closes the menu and focus returns to the same card', async () => {
    const {screen, card} = await renderMusicRow(film);
    hold(card);
    await screen.findByTestId('poster-action-menu');
    focusRequests.length = 0;
    act(() => {
      backListeners.at(-1)?.();
    });
    expect(screen.queryByTestId('poster-action-menu')).toBeNull();
    await waitFor(() => expect(focusRequests).toContain('home-card-f1'));
  });

  it("a show's menu offers its next episode", async () => {
    jest.mocked(getSeriesNextUp).mockResolvedValueOnce({
      id: 'e1',
      name: 'Sample Episode',
      type: 'Episode',
      parentIndexNumber: 2,
      indexNumber: 4,
    } as never);
    const onPlayItem = jest.fn();
    const {screen, card} = await renderMusicRow(
      {id: 's1', name: 'Sample Series', type: 'Series'},
      {onPlayItem},
    );
    hold(card);
    await pressRow(screen, 'poster-action-resumeNext');
    expect(onPlayItem).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e1'}),
      undefined,
    );
  });

  it('plays the picked version after remembering it', async () => {
    const onPlayItem = jest.fn();
    const {screen, card} = await renderMusicRow(
      {
        ...film,
        mediaSources: [
          {Id: 'src-a', Name: 'First'},
          {Id: 'src-b', Name: 'Second'},
        ],
      },
      {onPlayItem},
    );
    hold(card);
    await pressRow(screen, 'poster-action-version');
    fireEvent.press(await screen.findByTestId('version-option-src-b'));
    await waitFor(() => expect(onPlayItem).toHaveBeenCalled());
    expect(writeVersionPick).toHaveBeenCalledWith('f1', 'src-b');
    expect(onPlayItem).toHaveBeenCalledWith(
      expect.objectContaining({id: 'f1'}),
      {mediaSourceId: 'src-b'},
    );
  });

  const renderRows = async (
    rowId: 'latestMovies' | 'continue',
    items: Record<string, unknown>[],
    extra: Partial<React.ComponentProps<typeof HomeScreen>> = {},
  ) => {
    jest.mocked(getRandomTitles).mockResolvedValue([]);
    jest.mocked(getLatestItems).mockResolvedValue(items as never);
    jest.mocked(getResumeItems).mockResolvedValue(items as never);
    jest.mocked(getNextUp).mockResolvedValue([]);
    const screen = render(
      <HomeScreen
        serverProfile={{...profile}}
        libraries={[{id: 'L1', name: 'Films', type: 'movies'}]}
        preferences={{
          ...defaultUserPreferences,
          homeRows: [{id: rowId, visible: true}],
        }}
        {...extra}
      />,
    );
    return {screen, spot: await screen.findByTestId(`row-wide-${rowId}`)};
  };

  it('holding a poster-row item opens its actions, not the item', async () => {
    const onOpenItem = jest.fn();
    const {screen, spot} = await renderRows('latestMovies', [film], {
      onOpenItem,
    });
    hold(spot);
    expect(await screen.findByTestId('poster-action-menu')).toBeTruthy();
    expect(onOpenItem).not.toHaveBeenCalled();
  });

  it('Menu on a landscape row opens its actions', async () => {
    const {screen, spot} = await renderRows('continue', [film]);
    hold(spot, 'menu');
    expect(await screen.findByTestId('poster-action-menu')).toBeTruthy();
  });

  it('See all column ignores a hold', async () => {
    const many = Array.from({length: 22}, (_, i) => ({
      ...film,
      id: `m${i}`,
      name: `Sample ${i}`,
    }));
    const {screen, spot} = await renderRows('latestMovies', many);
    fireEvent(spot, 'focusChange', {nativeEvent: {focused: true}});
    for (let i = 0; i < 20; i++) {
      act(() =>
        keyHandlers.forEach((h) =>
          h({eventType: 'right', eventKeyAction: 0} as never),
        ),
      );
    }
    await waitFor(() => expect(spot.props.accessibilityLabel).toBe('See all'));
    hold(spot);
    hold(spot, 'menu');
    expect(screen.queryByTestId('poster-action-menu')).toBeNull();
  });
});
