import {t} from '../src/i18n';
import React from 'react';
import {act, render} from '@testing-library/react-native';
import {
  PlayerOverlay,
  POSITION_INTERVAL_MS,
} from '../src/screens/PlayerScreen/overlay/PlayerOverlay';
import type {PlayerOverlayProps} from '../src/screens/PlayerScreen/overlay/PlayerOverlay';
import {
  CONTROLS_HIDE_MS,
  PEEK_FADE_MS,
} from '../src/screens/PlayerScreen/overlay/useOverlayTimers';
import {initialOverlay} from '../src/screens/PlayerScreen/overlay/contract';
import type {OverlayState} from '../src/screens/PlayerScreen/overlay/contract';
import {
  liveChannel,
  movieNoChapters,
  pausedEpisode,
  pendingSeek,
  upNextCountdown,
  withState,
} from '../src/screens/PlayerScreen/overlay/fixtures/fakeUiState';
import {createPositionStore} from '../src/screens/PlayerScreen/positionStore';
import {getTrickplayInfo} from '../src/services/jellyfin/trickplay';
import * as traceModule from '../src/services/logging/trace';

jest.mock('../src/services/jellyfin/trickplay', () => ({
  getTrickplayInfo: jest.fn(async () => null),
}));

const media = {
  serverUrl: 'https://server.example',
  accessToken: 'token-1',
  itemId: 'item-1',
  mediaSourceId: 'source-1',
};

const playing = withState(pausedEpisode, {paused: false});
const chaptered = withState(playing, {
  chapters: playing.chapters.map((chapter, index) => ({
    ...chapter,
    imageTag: `tag-${index}`,
  })),
});

const layerOf = (layer: OverlayState['layer'], patch = {}): OverlayState => ({
  ...initialOverlay(),
  layer,
  ...patch,
});

const setup = (patch: Partial<PlayerOverlayProps> = {}) => {
  const props: PlayerOverlayProps = {
    state: playing,
    overlay: layerOf('controls'),
    activity: 0,
    holdRing: null,
    noticeVisible: false,
    startingSpinner: false,
    positionStore: createPositionStore(1500),
    media,
    releaseImages: false,
    onHide: jest.fn(),
    onPeek: jest.fn(),
    ...patch,
  };
  const view = render(<PlayerOverlay {...props} />);
  const rerender = (next: Partial<PlayerOverlayProps>) => {
    Object.assign(props, next);
    view.rerender(<PlayerOverlay {...props} />);
  };
  return {props, view, rerender};
};

type View = ReturnType<typeof render>;
const host = (view: View, prop: string) =>
  view.queryAllByTestId('native-host').find((h) => prop in h.props);
const chrome = (view: View) => host(view, 'showBottom');
const bar = (view: View) => host(view, 'targetLabel');
const buttons = (view: View) => host(view, 'buttons');
const chapters = (view: View) => host(view, 'chapters');

const advance = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

describe('PlayerOverlay layers', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('draws nothing while hidden', () => {
    const {view} = setup({overlay: layerOf('hidden')});
    expect(chrome(view)).toBeUndefined();
    expect(bar(view)).toBeUndefined();
    expect(buttons(view)).toBeUndefined();
    expect(chapters(view)).toBeUndefined();
  });

  it('shows chrome, seek bar and buttons in controls', () => {
    const {view} = setup();
    expect(chrome(view)?.props.showTop).toBe(true);
    expect(chrome(view)?.props.showBottom).toBe(true);
    expect(bar(view)?.props.variant).toBe('full');
    expect(buttons(view)).toBeTruthy();
    expect(chapters(view)).toBeUndefined();
  });

  it('shows only the seek bar strip while peeking', () => {
    const {view} = setup({overlay: layerOf('peek'), state: pendingSeek});
    expect(chrome(view)?.props.showTop).toBe(false);
    expect(bar(view)?.props.variant).toBe('peek');
    expect(buttons(view)).toBeUndefined();
    expect(chapters(view)).toBeUndefined();
  });

  it('shows the chapters row instead of the buttons', () => {
    const {view} = setup({
      state: chaptered,
      overlay: layerOf('chapters', {chapterIndex: 2}),
    });
    expect(buttons(view)).toBeUndefined();
    expect(chapters(view)?.props.focusIndex).toBe(2);
    expect(chrome(view)?.props.showTop).toBe(true);
  });

  it('keeps the buttons under the options layer with no focus', () => {
    const {view} = setup({overlay: layerOf('options')});
    expect(buttons(view)?.props.focusIndex).toBe(-1);
    expect(chrome(view)?.props.showTop).toBe(false);
  });

  it('passes a picture source for every chapter', () => {
    const {view} = setup({
      state: chaptered,
      overlay: layerOf('chapters', {chapterIndex: 3}),
    });
    const lines = (chapters(view)?.props.pictures as string).split('\n');
    expect(lines[0]).toBe('CP1');
    expect(lines).toHaveLength(chaptered.chapters.length + 1);
    expect(lines[4]).toContain('Items/item-1/Images/Chapter/3');
    expect(lines[4]).toContain('tag=tag-3');
    expect(lines[3]).toContain('Images/Chapter/2');
  });

  it('sends no pictures without a tag, trickplay or media', () => {
    const noTag = setup({
      overlay: layerOf('chapters'),
    });
    const lines = (chapters(noTag.view)?.props.pictures as string).split('\n');
    expect(lines.slice(1).every((line) => line === '-')).toBe(true);
    const noMedia = setup({
      state: chaptered,
      overlay: layerOf('chapters'),
      media: null,
    });
    expect(chapters(noMedia.view)?.props.pictures).toBe('');
  });

  it('cuts chapter pictures from trickplay when chapters have no tag', async () => {
    (getTrickplayInfo as jest.Mock).mockResolvedValueOnce({
      Width: 320,
      Height: 180,
      TileWidth: 10,
      TileHeight: 10,
      ThumbnailCount: 300,
      Interval: 10000,
    });
    const {view} = setup({overlay: layerOf('chapters')});
    await act(async () => {
      await Promise.resolve();
    });
    const lines = (chapters(view)?.props.pictures as string).split('\n');
    expect(lines.slice(1).every((line) => line.startsWith('T|'))).toBe(true);
    expect(lines[1]).toContain('Trickplay/320/0.jpg');
  });

  it('traces the chapter pictures once per item', () => {
    const spy = jest.spyOn(traceModule, 'trace');
    const {rerender} = setup({
      state: chaptered,
      overlay: layerOf('chapters', {chapterIndex: 0}),
    });
    rerender({overlay: layerOf('chapters', {chapterIndex: 1})});
    rerender({overlay: layerOf('controls')});
    rerender({overlay: layerOf('chapters', {chapterIndex: 2})});
    const calls = spy.mock.calls.filter(
      ([label]) => label === 'chapters.images',
    );
    spy.mockRestore();
    expect(calls).toEqual([
      [
        'chapters.images',
        `count=${chaptered.chapters.length} tagged=${chaptered.chapters.length} trickplay=no`,
      ],
    ]);
  });

  it('draws no chrome, bar or buttons for live', () => {
    const {view} = setup({
      state: liveChannel,
      overlay: layerOf('controls'),
    });
    expect(chrome(view)).toBeUndefined();
    expect(bar(view)).toBeUndefined();
    expect(buttons(view)).toBeUndefined();
  });

  it('labels the next button for an episode and for a movie without one', () => {
    const {view} = setup();
    expect(buttons(view)?.props.buttons).toContain('next:');
    const movie = setup({state: movieNoChapters});
    expect(buttons(movie.view)?.props.buttons).not.toContain('next:');
  });

  it('shows the starting line and the notice on the chrome', () => {
    const {view} = setup({
      startingSpinner: true,
      noticeVisible: true,
    });
    expect(chrome(view)?.props.statusText).toBe('Starting playback...');
    expect(chrome(view)?.props.notice).toBe('No next episode');
  });

  it('shows the hold ring while the controls are hidden', () => {
    const {view} = setup({
      overlay: layerOf('hidden'),
      holdRing: {kind: 'next', fillMs: 3000},
    });
    expect(chrome(view)?.props.showBottom).toBe(false);
    expect(chrome(view)?.props.holdKind).toBe('next');
  });

  it('labels the Fast forward ring honestly when nothing is next', () => {
    const film = setup({
      state: withState(playing, {nextTitle: null, nextIsEpisode: false}),
      overlay: layerOf('hidden'),
      holdRing: {kind: 'next', fillMs: 3000},
    });
    expect(chrome(film.view)?.props.holdLabel).toBe('No next episode');
    const show = setup({
      state: withState(playing, {
        nextTitle: 'Sample Show S1 E6',
        nextIsEpisode: true,
      }),
      overlay: layerOf('hidden'),
      holdRing: {kind: 'next', fillMs: 3000},
    });
    expect(chrome(show.view)?.props.holdLabel).toBe(t('detail.nextEpisode'));
  });

  it('mounts the Menu pop-up only on the options layer', () => {
    const optionsHost = (v: ReturnType<typeof setup>['view']) =>
      v.queryAllByTestId('native-host').find((h) => 'focusColumn' in h.props);
    expect(optionsHost(setup().view)).toBeUndefined();
    const open = setup({overlay: layerOf('options')});
    const popup = optionsHost(open.view);
    expect(popup?.props.model.startsWith('AO1\n')).toBe(true);
    expect(typeof popup?.props.palette).toBe('string');
  });

  it('mounts the prompt view while a prompt shows', () => {
    const promptHost = (v: ReturnType<typeof setup>['view']) =>
      v.queryAllByTestId('native-host').find((h) => 'progressMs' in h.props);
    expect(promptHost(setup().view)).toBeUndefined();
    const up = setup({state: upNextCountdown});
    expect(promptHost(up.view)?.props.model.split('\u001f')[0]).toBe(
      'upNext',
    );
    expect(promptHost(up.view)?.props.progressMs).toBeGreaterThan(0);
  });

  it('shows the starting line with the top chrome while hidden', () => {
    const {view} = setup({overlay: layerOf('hidden'), startingSpinner: true});
    expect(chrome(view)?.props.showTop).toBe(true);
    expect(chrome(view)?.props.showBottom).toBe(false);
  });

  it('builds the palette once', () => {
    const {view, rerender} = setup();
    const first = bar(view)?.props.palette;
    rerender({activity: 1});
    expect(bar(view)?.props.palette).toBe(first);
    expect(typeof first).toBe('string');
  });
});

describe('PlayerOverlay seek bar', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('follows the playhead at most four times a second', async () => {
    const store = createPositionStore(1500);
    const {view} = setup({positionStore: store});
    expect(bar(view)?.props.positionSec).toBe(1500);
    await act(async () => {
      store.set(1500.1);
      store.set(1500.2);
      store.set(1500.3);
    });
    expect(bar(view)?.props.positionSec).toBe(1500);
    await advance(POSITION_INTERVAL_MS);
    expect(bar(view)?.props.positionSec).toBe(1500.3);
    await advance(POSITION_INTERVAL_MS * 4);
    expect(bar(view)?.props.positionSec).toBe(1500.3);
  });

  it('does not follow the playhead while hidden', async () => {
    const store = createPositionStore(1500);
    const {view} = setup({overlay: layerOf('hidden'), positionStore: store});
    await act(async () => {
      store.set(1600);
    });
    await advance(POSITION_INTERVAL_MS * 2);
    expect(bar(view)).toBeUndefined();
  });

  it('labels a preview with its target and step', () => {
    const {view} = setup({state: pendingSeek});
    expect(bar(view)?.props.previewSec).toBe(1590);
    expect(bar(view)?.props.targetLabel).toBe('26:30');
    expect(bar(view)?.props.stepLabel).toBe('+30 s');
  });

  it('asks for a trickplay thumbnail through the token URL', async () => {
    (getTrickplayInfo as jest.Mock).mockResolvedValueOnce({
      Width: 320,
      Height: 180,
      TileWidth: 10,
      TileHeight: 10,
      ThumbnailCount: 300,
      Interval: 10000,
    });
    const {view} = setup({state: pendingSeek});
    await act(async () => {
      await Promise.resolve();
    });
    const url = bar(view)?.props.thumbUrl as string;
    expect(url).toContain('Trickplay/320/');
    expect(url).toContain('item-1');
    expect(url).toContain('token-1');
  });

  it('drops the thumbnail info when images are released', async () => {
    (getTrickplayInfo as jest.Mock).mockResolvedValueOnce({
      Width: 320,
      Height: 180,
      TileWidth: 10,
      TileHeight: 10,
      ThumbnailCount: 300,
      Interval: 10000,
    });
    const {view, rerender} = setup({state: pendingSeek});
    await act(async () => {
      await Promise.resolve();
    });
    expect(bar(view)?.props.thumbUrl).not.toBe('');
    rerender({releaseImages: true});
    expect(bar(view)?.props.thumbUrl).toBe('');
    expect(bar(view)?.props.releaseImages).toBe(true);
  });
});

describe('PlayerOverlay sheets', () => {
  it('gives the seek bar no thumbnail and no sheets while the chapters row is open', async () => {
    (getTrickplayInfo as jest.Mock).mockResolvedValueOnce({
      Width: 320,
      Height: 180,
      TileWidth: 10,
      TileHeight: 10,
      ThumbnailCount: 300,
      Interval: 10000,
    });
    const {view, rerender} = setup({state: pendingSeek});
    await act(async () => {
      await Promise.resolve();
    });
    expect(bar(view)?.props.thumbUrl).not.toBe('');
    expect(bar(view)?.props.releaseImages).toBe(false);

    rerender({overlay: layerOf('chapters')});
    expect(bar(view)?.props.thumbUrl).toBe('');
    expect(bar(view)?.props.releaseImages).toBe(true);
    // The row itself still cuts its pictures from the sheets.
    expect(chapters(view)?.props.pictures).toContain('T|');

    rerender({overlay: layerOf('controls')});
    expect(bar(view)?.props.thumbUrl).not.toBe('');
    expect(bar(view)?.props.releaseImages).toBe(false);
  });
});

describe('PlayerOverlay timers', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('hides the controls after 5 s of rest', async () => {
    const {props} = setup();
    await advance(CONTROLS_HIDE_MS - 1);
    expect(props.onHide).not.toHaveBeenCalled();
    await advance(1);
    expect(props.onHide).toHaveBeenCalledTimes(1);
  });

  it('starts the 5 s again on activity', async () => {
    const {props, rerender} = setup();
    await advance(CONTROLS_HIDE_MS - 1000);
    rerender({activity: 1});
    await advance(CONTROLS_HIDE_MS - 1);
    expect(props.onHide).not.toHaveBeenCalled();
    await advance(1);
    expect(props.onHide).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['paused', {paused: true}],
    ['buffering', {buffering: true}],
    ['starting', {starting: true}],
    ['finished', {finished: true}],
  ])('keeps the controls while %s', async (_name, patch) => {
    const {props} = setup({state: withState(playing, patch)});
    await advance(CONTROLS_HIDE_MS * 3);
    expect(props.onHide).not.toHaveBeenCalled();
  });

  it('keeps the controls while a seek is pending or applying', async () => {
    const pending = setup({state: pendingSeek});
    await advance(CONTROLS_HIDE_MS * 2);
    expect(pending.props.onHide).not.toHaveBeenCalled();
    const applying = setup({
      state: withState(playing, {seekInProgress: true}),
    });
    await advance(CONTROLS_HIDE_MS * 2);
    expect(applying.props.onHide).not.toHaveBeenCalled();
  });

  it('keeps the controls while a prompt shows', async () => {
    const {props} = setup({state: upNextCountdown});
    await advance(CONTROLS_HIDE_MS * 2);
    expect(props.onHide).not.toHaveBeenCalled();
  });

  it('never hides the options layer or the chapters row on its own', async () => {
    const options = setup({overlay: layerOf('options')});
    const rows = setup({overlay: layerOf('chapters')});
    await advance(CONTROLS_HIDE_MS * 3);
    expect(options.props.onHide).not.toHaveBeenCalled();
    expect(rows.props.onHide).not.toHaveBeenCalled();
  });

  it('fades the peek strip 2 s after the preview clears', async () => {
    const {props, rerender} = setup({
      overlay: layerOf('peek'),
      state: pendingSeek,
    });
    await advance(PEEK_FADE_MS * 3);
    expect(props.onHide).not.toHaveBeenCalled();
    rerender({state: playing});
    await advance(PEEK_FADE_MS - 1);
    expect(props.onHide).not.toHaveBeenCalled();
    await advance(1);
    expect(props.onHide).toHaveBeenCalledTimes(1);
  });

  it('fades the peek strip on time even while paused', async () => {
    // The fade is not pinned by playback state: the peek is only a preview.
    const {props} = setup({
      overlay: layerOf('peek'),
      state: withState(playing, {paused: true}),
    });
    await advance(PEEK_FADE_MS);
    expect(props.onHide).toHaveBeenCalledTimes(1);
  });

  it('switches to peek when a preview appears while hidden', async () => {
    const {props, rerender} = setup({overlay: layerOf('hidden')});
    expect(props.onPeek).not.toHaveBeenCalled();
    rerender({state: pendingSeek});
    expect(props.onPeek).toHaveBeenCalledTimes(1);
  });

  it('does not peek when the controls are already up', () => {
    const {props} = setup({state: pendingSeek});
    expect(props.onPeek).not.toHaveBeenCalled();
  });
});
