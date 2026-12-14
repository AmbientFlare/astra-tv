import React from 'react';
import {Linking, ScrollView, View} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

import {useKeplerBackHandler} from '@amazon-devices/react-native-kepler';
import {MovieScreen} from '../src/screens/MovieScreen';
import {getItemDetails, getSimilarItems} from '../src/services/jellyfin';
import {setPlayed} from '../src/services/jellyfin/reporting';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {
  readVersionPick,
  ServerProfile,
  writeVersionPick,
} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemDetails: jest.fn(),
  getSimilarItems: jest.fn(),
}));

// resetAllMocks wipes the AsyncStorage stand-in, so the picks live in a map
// (plain functions, which it leaves alone).
const mockPicks = new Map<string, string>();

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  readVersionPick: async (id: string) => mockPicks.get(id),
  writeVersionPick: async (id: string, source: string) => {
    mockPicks.set(id, source);
  },
  clearVersionPick: async (id: string) => {
    mockPicks.delete(id);
  },
}));

jest.mock('../src/services/jellyfin/reporting', () => ({
  setFavorite: jest.fn(async () => undefined),
  setPlayed: jest.fn(async () => undefined),
}));

const mockRequestFocus = jest.fn();

jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const MockReact = require('react');
  const {View: MockView} = require('react-native');
  return {
    __esModule: true,
    default: MockReact.forwardRef((props: any, ref: any) => {
      MockReact.useImperativeHandle(ref, () => ({
        requestTVFocus: mockRequestFocus,
      }));
      return MockReact.createElement(
        MockView,
        {...props, accessible: true},
        props.children,
      );
    }),
  };
});

const profile: ServerProfile = {
  accessToken: 'token-123',
  id: 'server:user',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
};

const source = (id: string, MediaStreams: any[] = []) => ({
  Id: id,
  Name: `Cut ${id}`,
  MediaStreams,
});

const audio = (Index: number, extra: Record<string, unknown> = {}) => ({
  Type: 'Audio',
  Index,
  Codec: 'aac',
  Channels: 2,
  Language: 'eng',
  DisplayTitle: `Audio ${Index}`,
  ...extra,
});

const subtitle = (Index: number, extra: Record<string, unknown> = {}) => ({
  Type: 'Subtitle',
  Index,
  Codec: 'subrip',
  Language: 'eng',
  DisplayTitle: `Subs ${Index}`,
  ...extra,
});

const movie = (extra: Partial<JellyfinMediaItem> = {}) =>
  ({
    id: 'm1',
    name: 'Sample Film',
    type: 'Movie',
    mediaSources: [source('v1')],
    ...extra,
  } as JellyfinMediaItem);

const layoutOf = (y: number, height: number) => ({
  nativeEvent: {layout: {x: 0, y, width: 900, height}},
});

const pageScroll = (screen: ReturnType<typeof render>, testID: string) =>
  screen
    .UNSAFE_getAllByType(ScrollView)
    .find((node) => node.props.testID === testID)!.instance as {
    scrollTo: jest.Mock;
  };

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) {
      await Promise.resolve();
    }
  });
};

const open = async (
  item: JellyfinMediaItem,
  props: Partial<React.ComponentProps<typeof MovieScreen>> = {},
) => {
  (getItemDetails as jest.Mock).mockResolvedValue(item);
  const onPlay = jest.fn();
  const screen = render(
    <MovieScreen
      item={item}
      onPlay={onPlay}
      onSelectItem={jest.fn()}
      onSelectPerson={jest.fn()}
      serverProfile={profile}
      {...props}
    />,
  );
  await settle();
  return {screen, onPlay};
};

beforeEach(async () => {
  jest.resetAllMocks();
  mockRequestFocus.mockClear();
  (useKeplerBackHandler as jest.Mock).mockReturnValue({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
  });
  (getSimilarItems as jest.Mock).mockResolvedValue([]);
  (setPlayed as jest.Mock).mockResolvedValue(undefined);
  mockPicks.clear();
});

describe('MovieScreen', () => {
  it('More Like This leaves out copies of this movie and of each other', async () => {
    const tmdb = (id: string, value: string, extra = {}) =>
      movie({id, name: `Film ${value}`, providerIds: {Tmdb: value}, ...extra});
    (getSimilarItems as jest.Mock).mockResolvedValue([
      tmdb('copy-of-this', 'self'),
      tmdb('s1', '1', {locationType: 'Remote'}),
      tmdb('s1-local', '1'),
      tmdb('s2', '2'),
    ]);
    const {screen} = await open(movie({providerIds: {Tmdb: 'self'}}));
    expect(screen.queryByTestId('similar-card-copy-of-this')).toBeNull();
    expect(screen.queryByTestId('similar-card-s1')).toBeNull();
    expect(screen.getByTestId('similar-card-s1-local')).toBeTruthy();
    expect(screen.getByTestId('similar-card-s2')).toBeTruthy();
  });

  it('Resume plays with the remembered version', async () => {
    await writeVersionPick('m1', 'v2');
    const item = movie({
      resumePositionTicks: 600000000,
      runTimeTicks: 36000000000,
      mediaSources: [source('v1'), source('v2')],
    });
    const {screen, onPlay} = await open(item);

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });

    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      mediaSourceId: 'v2',
    });
  });

  it('a remembered version the movie no longer has plays the default and clears the pick', async () => {
    await writeVersionPick('m1', 'gone');
    const item = movie({mediaSources: [source('v1'), source('v2')]});
    const {screen, onPlay} = await open(item);

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });

    expect(onPlay).toHaveBeenCalledWith(
      expect.objectContaining({id: 'm1'}),
      {},
    );
    expect(await readVersionPick('m1')).toBeUndefined();
  });

  it('Play from beginning only with progress and plays fromStart', async () => {
    const fresh = await open(movie());
    expect(fresh.screen.queryByLabelText('Play from beginning')).toBeNull();
    fresh.screen.unmount();

    const {screen, onPlay} = await open(
      movie({resumePositionTicks: 600000000, runTimeTicks: 36000000000}),
    );
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Play from beginning'));
    });

    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      fromStart: true,
    });
  });

  it('source button shows with a single source', async () => {
    const {screen} = await open(movie());
    expect(screen.getByTestId('movie-source-button')).toBeTruthy();
    expect(screen.getByLabelText('Source')).toBeTruthy();
  });

  it('picking a source saves it, closes the picker and does not play', async () => {
    const {screen, onPlay} = await open(
      movie({mediaSources: [source('v1'), source('v2')]}),
    );
    fireEvent.press(screen.getByTestId('movie-source-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('version-option-v2'));
    });

    expect(await readVersionPick('m1')).toBe('v2');
    expect(screen.queryByTestId('version-picker')).toBeNull();
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      mediaSourceId: 'v2',
    });
  });

  it('audio button hidden with one audio track, shown with two', async () => {
    const one = await open(movie({mediaSources: [source('v1', [audio(1)])]}));
    expect(one.screen.queryByTestId('movie-audio-button')).toBeNull();
    one.screen.unmount();

    const two = await open(
      movie({mediaSources: [source('v1', [audio(1), audio(2)])]}),
    );
    expect(two.screen.getByTestId('movie-audio-button')).toBeTruthy();
    expect(two.screen.getByLabelText('Audio')).toBeTruthy();
  });

  it('subtitles button hidden with none, shown with one', async () => {
    const none = await open(movie({mediaSources: [source('v1', [audio(1)])]}));
    expect(none.screen.queryByTestId('movie-subtitles-button')).toBeNull();
    none.screen.unmount();

    const one = await open(
      movie({mediaSources: [source('v1', [audio(1), subtitle(3)])]}),
    );
    expect(one.screen.getByTestId('movie-subtitles-button')).toBeTruthy();
    expect(one.screen.getByLabelText('Subtitles')).toBeTruthy();
  });

  it('the buttons follow the remembered source', async () => {
    await writeVersionPick('m1', 'v2');
    const {screen} = await open(
      movie({
        mediaSources: [
          source('v1', [audio(1)]),
          source('v2', [audio(1), audio(2), subtitle(3)]),
        ],
      }),
    );
    expect(screen.getByTestId('movie-audio-button')).toBeTruthy();
    expect(screen.getByTestId('movie-subtitles-button')).toBeTruthy();
  });

  it('picking an audio track then Play passes audioStreamIndex', async () => {
    const {screen, onPlay} = await open(
      movie({mediaSources: [source('v1', [audio(1), audio(2)])]}),
    );
    fireEvent.press(screen.getByTestId('movie-audio-button'));
    // The default track is the one marked.
    expect(screen.getByText('✓ Audio 1')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('audio-option-2'));
    });

    expect(screen.queryByTestId('version-picker')).toBeNull();
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    // Track numbers belong to one source, so the play names that source too.
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      mediaSourceId: 'v1',
      audioStreamIndex: 2,
    });

    fireEvent.press(screen.getByTestId('movie-audio-button'));
    expect(screen.getByText('✓ Audio 2')).toBeTruthy();
  });

  it('the default audio track is the one marked IsDefault', async () => {
    const {screen} = await open(
      movie({
        mediaSources: [source('v1', [audio(1), audio(2, {IsDefault: true})])],
      }),
    );
    fireEvent.press(screen.getByTestId('movie-audio-button'));
    expect(screen.getByText('✓ Audio 2')).toBeTruthy();
  });

  it('picking subtitles Off then Play passes subtitleStreamIndex -1', async () => {
    const {screen, onPlay} = await open(
      movie({
        mediaSources: [source('v1', [audio(1), subtitle(3), subtitle(4)])],
      }),
    );
    fireEvent.press(screen.getByTestId('movie-subtitles-button'));
    expect(screen.getByTestId('subtitle-option--1')).toBeTruthy();
    expect(screen.getByText('Off')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('subtitle-option--1'));
    });
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      mediaSourceId: 'v1',
      subtitleStreamIndex: -1,
    });
  });

  it('picking another source clears the audio and subtitle choices', async () => {
    const streams = [audio(1), audio(2), subtitle(3)];
    const {screen, onPlay} = await open(
      movie({mediaSources: [source('v1', streams), source('v2', streams)]}),
    );
    fireEvent.press(screen.getByTestId('movie-audio-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('audio-option-2'));
    });
    fireEvent.press(screen.getByTestId('movie-subtitles-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('subtitle-option-3'));
    });
    fireEvent.press(screen.getByTestId('movie-source-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('version-option-v2'));
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      mediaSourceId: 'v2',
    });
  });

  it('Restart plays from the start with the track choices', async () => {
    const {screen, onPlay} = await open(
      movie({
        resumePositionTicks: 600000000,
        runTimeTicks: 36000000000,
        mediaSources: [source('v1', [audio(1), audio(2)])],
      }),
    );
    fireEvent.press(screen.getByTestId('movie-audio-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('audio-option-2'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('movie-restart-button'));
    });
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'm1'}), {
      mediaSourceId: 'v1',
      audioStreamIndex: 2,
      fromStart: true,
    });
  });

  it('focus returns to the Source button after the picker, chosen or cancelled', async () => {
    jest.useFakeTimers();
    type Holder = {prototype: {requestTVFocus?: () => void}};
    const requests: string[] = [];
    (View as unknown as Holder).prototype.requestTVFocus = function (this: {
      props: {testID?: string};
    }) {
      requests.push(this.props.testID ?? '');
    };
    try {
      const {screen} = await open(
        movie({
          mediaSources: [
            source('v1', [audio(1), audio(2), subtitle(3)]),
            source('v2'),
          ],
        }),
      );
      act(() => {
        jest.advanceTimersByTime(130);
      });
      mockRequestFocus.mockClear();

      const closeWithBack = () => {
        const handler = (
          useKeplerBackHandler as jest.Mock
        ).mock.results[0].value.addEventListener.mock.calls.slice(-1)[0][1];
        act(() => {
          handler();
          jest.advanceTimersByTime(130);
        });
      };

      fireEvent.press(screen.getByTestId('movie-source-button'));
      closeWithBack();
      expect(requests).toContain('movie-source-button');
      expect(mockRequestFocus).not.toHaveBeenCalled();

      requests.length = 0;
      fireEvent.press(screen.getByTestId('movie-source-button'));
      await act(async () => {
        fireEvent.press(screen.getByTestId('version-option-v2'));
      });
      act(() => {
        jest.advanceTimersByTime(130);
      });
      expect(requests).toContain('movie-source-button');
      expect(mockRequestFocus).not.toHaveBeenCalled();
    } finally {
      delete (View as unknown as Holder).prototype.requestTVFocus;
      jest.useRealTimers();
    }
  });

  it('focus returns to the Audio and Subtitles buttons after their pickers', async () => {
    jest.useFakeTimers();
    type Holder = {prototype: {requestTVFocus?: () => void}};
    const requests: string[] = [];
    (View as unknown as Holder).prototype.requestTVFocus = function (this: {
      props: {testID?: string};
    }) {
      requests.push(this.props.testID ?? '');
    };
    try {
      const {screen} = await open(
        movie({
          mediaSources: [source('v1', [audio(1), audio(2), subtitle(3)])],
        }),
      );
      act(() => {
        jest.advanceTimersByTime(130);
      });

      fireEvent.press(screen.getByTestId('movie-audio-button'));
      await act(async () => {
        fireEvent.press(screen.getByTestId('audio-option-2'));
      });
      act(() => {
        jest.advanceTimersByTime(130);
      });
      expect(requests).toContain('movie-audio-button');

      fireEvent.press(screen.getByTestId('movie-subtitles-button'));
      await act(async () => {
        fireEvent.press(screen.getByTestId('subtitle-option-3'));
      });
      act(() => {
        jest.advanceTimersByTime(130);
      });
      expect(requests).toContain('movie-subtitles-button');
    } finally {
      delete (View as unknown as Holder).prototype.requestTVFocus;
      jest.useRealTimers();
    }
  });

  it('failed Mark watched reverts the button', async () => {
    (setPlayed as jest.Mock).mockRejectedValue(new Error('offline'));
    const {screen} = await open(movie());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Mark as watched'));
    });
    await settle();

    expect(screen.getByLabelText('Mark as watched')).toBeTruthy();
    expect(screen.queryByLabelText('Mark as unwatched')).toBeNull();
  });

  it('Mark watched flips the button at once', async () => {
    const {screen} = await open(movie());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Mark as watched'));
    });

    expect(screen.getByLabelText('Mark as unwatched')).toBeTruthy();
  });

  it('bare movie (no logo, overview, people, similar) shows the title, Play, and no empty rows', async () => {
    const {screen} = await open(movie());

    expect(screen.getByTestId('detail-title').props.children).toBe(
      'Sample Film',
    );
    expect(screen.getByText('Play')).toBeTruthy();
    expect(screen.queryByTestId('detail-overview')).toBeNull();
    expect(screen.queryByTestId('cast-row')).toBeNull();
    expect(screen.queryByTestId('similar-row')).toBeNull();
    expect(screen.queryByText(/Directed by/)).toBeNull();
  });

  it('no Back button on screen', async () => {
    const {screen} = await open(movie());

    expect(screen.queryByText('Back')).toBeNull();
    expect(screen.queryByTestId('detail-back-button')).toBeNull();
  });

  it('Trailer button only with a remote trailer', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const without = await open(movie());
    expect(without.screen.queryByLabelText('Trailer')).toBeNull();
    without.screen.unmount();

    const {screen} = await open(
      movie({remoteTrailers: [{url: 'https://video.example.com/t'}]}),
    );
    fireEvent.press(screen.getByLabelText('Trailer'));

    expect(openURL).toHaveBeenCalledWith('https://video.example.com/t');
  });

  it('names the director and takes first focus on the Resume pill', async () => {
    jest.useFakeTimers();
    try {
      const {screen} = await open(
        movie({
          people: [{id: 'p1', name: 'Invented Person', type: 'Director'}],
        }),
      );
      expect(screen.getByText('Directed by Invented Person')).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(130);
      });
      expect(mockRequestFocus).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('scrolls the cast row into view when a cast card takes focus', async () => {
    const {screen} = await open(
      movie({people: [{id: 'p1', name: 'Invented Person', type: 'Actor'}]}),
    );
    const scroll = pageScroll(screen, 'movie-scroll');
    scroll.scrollTo = jest.fn();
    fireEvent(screen.getByTestId('movie-scroll'), 'onLayout', layoutOf(0, 540));
    fireEvent(screen.getByTestId('cast-row'), 'onLayout', layoutOf(600, 180));

    fireEvent(screen.getByTestId('cast-card-p1'), 'onFocusChange', {
      nativeEvent: {focused: true},
    });

    expect(scroll.scrollTo).toHaveBeenCalledWith({y: 256, animated: true});
  });

  it('says so when the movie is gone from the server', async () => {
    (getItemDetails as jest.Mock).mockRejectedValue(new Error('boom'));
    const screen = render(
      <MovieScreen item={movie()} serverProfile={profile} />,
    );
    await settle();

    expect(screen.getByText('boom')).toBeTruthy();
  });

  it('hides Watched for a live plugin stream, keeps it for a clip', async () => {
    const live = await open(
      movie({id: 'live-1', type: 'Video', tags: ['LiveStream']}),
    );
    expect(live.screen.queryByTestId('movie-watched-button')).toBeNull();
    live.screen.unmount();

    const clip = await open(movie({id: 'clip-1', type: 'Video'}));
    expect(clip.screen.getByTestId('movie-watched-button')).toBeTruthy();
  });
});
