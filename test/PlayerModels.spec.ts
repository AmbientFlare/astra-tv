import {t} from '../src/i18n';
import {SLEEP_TIMER_MINUTES} from '../src/services/sleepTimer';
import type {PromptState} from '../src/screens/PlayerScreen/overlay/contract';
import {
  optionsModel,
  promptModel,
} from '../src/screens/PlayerScreen/overlay/models';
import {
  movieNoChapters,
  pausedEpisode,
  upNextCountdown,
  withState,
} from '../src/screens/PlayerScreen/overlay/fixtures/fakeUiState';

const col = (s: Parameters<typeof optionsModel>[0], id: string) =>
  optionsModel(s).columns.find((c) => c.id === id)!;

describe('optionsModel panels', () => {
  it("'tracks' has Audio and Subtitles under the Audio & subtitles title", () => {
    const m = optionsModel(pausedEpisode, 'tracks');
    expect(m.title).toBe(t('player.audioSubtitles'));
    expect(m.columns.map((c) => c.id)).toEqual(['audio', 'subtitles']);
  });
  it("'settings' has Sleep timer and Diagnostics under Playback Options", () => {
    const m = optionsModel(pausedEpisode, 'settings');
    expect(m.title).toBe(t('player.options'));
    expect(m.columns.map((c) => c.id)).toEqual(['sleep', 'diagnostics']);
  });
  it("'all' (and the default) has all four columns", () => {
    for (const m of [
      optionsModel(pausedEpisode, 'all'),
      optionsModel(pausedEpisode),
    ]) {
      expect(m.title).toBe(t('player.options'));
      expect(m.columns.map((c) => c.id)).toEqual([
        'audio',
        'subtitles',
        'sleep',
        'diagnostics',
      ]);
    }
  });
  it('every panel is laid out on four column slots', () => {
    for (const panel of ['all', 'tracks', 'settings'] as const) {
      expect(optionsModel(pausedEpisode, panel).columnSlots).toBe(4);
    }
  });
  it('shows quality caps, reflects the saved default once, and sends Auto as undefined', () => {
    const m = optionsModel(
      withState(pausedEpisode, {preferredMaxBitrate: 8000000}),
      'bitrate',
    );
    const rows = m.columns[0].rows;
    expect(m.columns[0].id).toBe('bitrate');
    expect(rows.map((r) => r.selected).filter(Boolean)).toHaveLength(1);
    expect(rows[0].command).toEqual({type: 'setBitrate', bitrate: undefined});
    expect(rows[0].label).toContain('8.0 Mbps');
    expect(rows.find((r) => r.label === '8 Mbps')?.selected).toBe(false);
  });
  it('identifies the source independently of the requested transcode cap', () => {
    const streamInfoLine = '1920x1080  •  2.4 Mbps  •  Transcode';
    const state = withState(pausedEpisode, {
      selectedBitrate: 2000000,
      streamInfoLine,
    });
    const m = optionsModel(state, 'bitrate');
    expect(m.streamInfoLine).toBe(`${t('detail.source')} · ${streamInfoLine}`);
    expect(
      m.columns[0].rows.filter((r) => r.selected).map((r) => r.label),
    ).toEqual(['2 Mbps']);
    expect(
      optionsModel(withState(state, {streamInfoLine: ''}), 'bitrate')
        .streamInfoLine,
    ).toBe('');
  });
  it('track picks stay open; sleep rows close; diagnostics rows stay open', () => {
    const m = optionsModel(pausedEpisode, 'all');
    const closes = (id: string) =>
      m.columns.find((c) => c.id === id)!.rows.map((r) => r.closes);
    expect(closes('audio').every((c) => c === false)).toBe(true);
    expect(closes('subtitles').every((c) => c === false)).toBe(true);
    expect(closes('sleep').every((c) => c === true)).toBe(true);
    expect(closes('diagnostics').every((c) => c === false)).toBe(true);
  });
  it("'tracks' with no audio tracks still has two columns, the first empty", () => {
    const m = optionsModel(
      withState(pausedEpisode, {audioTracks: [], selectedAudioIndex: null}),
      'tracks',
    );
    expect(m.columns.map((c) => c.id)).toEqual(['audio', 'subtitles']);
    expect(m.columns[0].rows).toEqual([]);
    expect(m.columns[0].emptyText).toBe(t('player.defaultAudio'));
  });
});

describe('optionsModel', () => {
  it("has today's title, stream line and four columns in order", () => {
    const m = optionsModel(pausedEpisode);
    expect(m.title).toBe(t('player.options'));
    expect(m.streamInfoLine).toBe(pausedEpisode.streamInfoLine);
    expect(m.columns.map((c) => [c.id, c.heading])).toEqual([
      ['audio', t('media.audio')],
      ['subtitles', t('player.subtitles')],
      ['sleep', t('player.sleepTimer')],
      ['diagnostics', t('player.diagnostics')],
    ]);
  });

  describe('audio', () => {
    it('lists the tracks, marks the selected one and stays open on a pick', () => {
      const c = col(pausedEpisode, 'audio');
      expect(c.rows.map((r) => [r.label, r.selected, r.closes])).toEqual([
        ['English 5.1', true, false],
        ['Spanish 2.0', false, false],
      ]);
      expect(c.rows[1].command).toEqual({type: 'selectAudio', index: 2});
      expect(c.rows[0].badge).toBeUndefined();
      expect(c.emptyText).toBeUndefined();
    });
    it('shows Default audio when there are no tracks', () => {
      const c = col(withState(pausedEpisode, {audioTracks: []}), 'audio');
      expect(c.rows).toEqual([]);
      expect(c.emptyText).toBe(t('player.defaultAudio'));
    });
  });

  describe('subtitles', () => {
    it('puts Off first, selected when nothing is chosen', () => {
      const c = col(pausedEpisode, 'subtitles');
      expect(c.rows[0]).toEqual({
        label: t('player.off'),
        selected: true,
        command: {type: 'selectSubtitle', index: null},
        closes: false,
      });
      expect(c.rows.map((r) => r.selected)).toEqual([
        true,
        false,
        false,
        false,
      ]);
    });
    it('badges each track Instant or Reloads and sends its index', () => {
      const c = col(pausedEpisode, 'subtitles');
      expect(c.rows[1].badge).toEqual({
        label: t('player.instant'),
        tone: 'instant',
      });
      expect(c.rows[3].badge).toEqual({
        label: t('player.reloads'),
        tone: 'reload',
      });
      expect(c.rows[3].command).toEqual({type: 'selectSubtitle', index: 5});
      expect(c.rows[3].closes).toBe(false);
    });
    it('marks the chosen track and not Off', () => {
      const c = col(
        withState(pausedEpisode, {selectedSubtitleIndex: 4}),
        'subtitles',
      );
      expect(c.rows.map((r) => r.selected)).toEqual([
        false,
        false,
        true,
        false,
      ]);
    });
    it('carries the badge hint', () => {
      expect(col(pausedEpisode, 'subtitles').hint).toBe(
        t('player.subtitleBadgeHint'),
      );
    });
    it('still has Off when the video has no subtitle tracks', () => {
      const c = col(movieNoChapters, 'subtitles');
      expect(c.rows).toHaveLength(1);
    });
  });

  describe('sleep timer', () => {
    it('lists Off, the minute choices and end of episode', () => {
      const c = col(pausedEpisode, 'sleep');
      expect(c.rows.map((r) => r.label)).toEqual([
        t('player.off'),
        ...SLEEP_TIMER_MINUTES.map((minutes) =>
          t('player.sleepMinutes', {minutes}),
        ),
        t('player.sleepEndOfEpisode'),
      ]);
      expect(c.rows.map((r) => r.command)).toEqual([
        {type: 'setSleep', choice: null},
        ...SLEEP_TIMER_MINUTES.map((choice) => ({type: 'setSleep', choice})),
        {type: 'setSleep', choice: 'endOfItem'},
      ]);
      expect(c.rows.every((r) => r.closes)).toBe(true);
      expect(c.rows[0].selected).toBe(true);
    });
    it('says end of video for a movie', () => {
      const rows = col(movieNoChapters, 'sleep').rows;
      expect(rows[rows.length - 1].label).toBe(t('player.sleepEndOfVideo'));
    });
    it('marks the running choice', () => {
      const c = col(
        withState(pausedEpisode, {sleep: {choice: 30, minutesLeft: 12}}),
        'sleep',
      );
      expect(c.rows.map((r) => r.selected)).toEqual([
        false,
        false,
        true,
        false,
        false,
        false,
      ]);
    });
    it('hints by state: idle, minutes left, end of item', () => {
      expect(col(pausedEpisode, 'sleep').hint).toBe(t('player.sleepHint'));
      expect(
        col(
          withState(pausedEpisode, {sleep: {choice: 30, minutesLeft: 12}}),
          'sleep',
        ).hint,
      ).toBe(t('player.sleepPausesIn', {minutes: 12}));
      expect(
        col(withState(pausedEpisode, {sleep: {choice: 'endOfItem'}}), 'sleep')
          .hint,
      ).toBe(t('player.sleepPausesAtEnd'));
    });
  });

  describe('diagnostics', () => {
    it('has the two toggles with their On/Off state', () => {
      const off = col(pausedEpisode, 'diagnostics');
      expect(off.rows.map((r) => [r.label, r.selected, r.closes])).toEqual([
        [`${t('settings.statsForNerds')}: ${t('player.off')}`, false, false],
        [`${t('settings.statsWithLogs')}: ${t('player.off')}`, false, false],
      ]);
      expect(off.rows.map((r) => r.command)).toEqual([
        {type: 'toggleStats'},
        {type: 'toggleTraces'},
      ]);
      expect(off.hint).toBe(t('player.diagnosticsHint'));
      const on = col(
        withState(pausedEpisode, {showStats: true, showTraces: true}),
        'diagnostics',
      );
      expect(on.rows.map((r) => [r.label, r.selected])).toEqual([
        [`${t('settings.statsForNerds')}: ${t('player.on')}`, true],
        [`${t('settings.statsWithLogs')}: ${t('player.on')}`, true],
      ]);
    });
  });
});

describe('promptModel', () => {
  const prompt = (p: PromptState, patch = {}) =>
    promptModel(withState(pausedEpisode, {prompt: p, ...patch}));

  it('is null when no prompt shows', () => {
    expect(prompt({kind: 'none'})).toBeNull();
  });

  describe('credits', () => {
    it('offers Skip Credits then the next title', () => {
      const m = prompt({kind: 'credits'})!;
      expect(m.kind).toBe('credits');
      expect(m.title).toBe(t('player.credits'));
      expect(m.buttons).toEqual([
        {label: t('player.skipCredits'), command: {type: 'skipCredits'}},
        {label: t('detail.nextEpisode'), command: {type: 'playNext'}},
      ]);
      expect(m.defaultIndex).toBe(0);
    });
    it('says Up next when the next title is not an episode', () => {
      const m = prompt({kind: 'credits'}, {nextIsEpisode: false})!;
      expect(m.buttons[1].label).toBe(t('player.upNext'));
    });
    it('has only Skip Credits with no next title', () => {
      const m = prompt({kind: 'credits'}, {nextTitle: null})!;
      expect(m.buttons).toHaveLength(1);
    });
  });

  describe('upNext', () => {
    it('counts down with Play now and Cancel', () => {
      const m = promptModel(upNextCountdown)!;
      expect(m.title).toBe(t('player.upNext'));
      expect(m.subtitle).toBe(upNextCountdown.nextTitle);
      expect(m.body).toEqual([t('player.playingIn', {seconds: 8})]);
      expect(m.buttons).toEqual([
        {label: t('player.playNow'), command: {type: 'playNext'}},
        {label: t('common.cancel'), command: {type: 'declineUpNext'}},
      ]);
      expect(m.defaultIndex).toBe(0);
      expect(m.progress).toEqual({secondsLeft: 8});
    });
    it('confirms without a countdown, naming the next title', () => {
      const m = prompt({kind: 'upNext', secondsLeft: null})!;
      expect(m.title).toBe(t('player.continueWatching'));
      expect(m.body).toEqual([t('player.pressNextEpisode')]);
      expect(m.buttons).toEqual([
        {label: t('detail.nextEpisode'), command: {type: 'playNext'}},
        {label: t('player.done'), command: {type: 'declineUpNext'}},
      ]);
      expect(m.progress).toBeUndefined();
    });
    it('confirms for a non-episode with the Up next copy', () => {
      const m = prompt(
        {kind: 'upNext', secondsLeft: null},
        {nextIsEpisode: false},
      )!;
      expect(m.body).toEqual([t('player.pressUpNext')]);
      expect(m.buttons[0].label).toBe(t('player.upNext'));
    });
  });

  it('exitConfirm: Stay first, Leave second (Right then Select stops)', () => {
    const m = prompt({kind: 'exitConfirm'})!;
    expect(m.title).toBe(t('player.stopConfirm'));
    expect(m.buttons).toEqual([
      {label: t('player.stay'), command: {type: 'cancelStop'}},
      {label: t('player.leave'), command: {type: 'stop'}},
    ]);
    expect(m.defaultIndex).toBe(0);
  });

  it('sleeping shows its notice with no buttons', () => {
    const m = prompt({kind: 'sleeping'})!;
    expect(m.title).toBe(t('player.sleepEnded'));
    expect(m.body).toEqual([t('player.sleepResume')]);
    expect(m.buttons).toEqual([]);
  });

  describe('connectionLost', () => {
    it('has Retry then Back', () => {
      const m = prompt({
        kind: 'connectionLost',
        checking: false,
        stillOffline: false,
      })!;
      expect(m.title).toBe(t('connection.title'));
      expect(m.body).toEqual([t('connection.body')]);
      expect(m.buttons).toEqual([
        {label: t('common.retry'), command: {type: 'retry'}},
        {label: t('common.back'), command: {type: 'stop'}},
      ]);
      expect(m.defaultIndex).toBe(0);
    });
    it('shows Checking and the still-offline line', () => {
      const m = prompt({
        kind: 'connectionLost',
        checking: true,
        stillOffline: true,
      })!;
      expect(m.body).toEqual([
        t('connection.body'),
        t('connection.stillOffline'),
      ]);
      expect(m.buttons[0].label).toBe(t('connection.checking'));
    });
  });

  describe('startupError', () => {
    it('names the item, the failure and the message, with Retry then Back', () => {
      const m = prompt({kind: 'startupError', message: 'Boom'})!;
      expect(m.title).toBe('The Sample Episode');
      expect(m.body).toEqual([t('player.couldNotStartEpisode'), 'Boom']);
      expect(m.buttons).toEqual([
        {label: t('common.retry'), command: {type: 'retry'}},
        {label: t('common.back'), command: {type: 'stop'}},
      ]);
    });
    it('picks the first line by item type', () => {
      const body = (patch: object) =>
        promptModel(
          withState(movieNoChapters, {
            prompt: {kind: 'startupError', message: 'x'},
            ...patch,
          }),
        )!.body![0];
      expect(body({})).toBe(t('player.couldNotStartMovie'));
      expect(body({itemType: 'other'})).toBe(t('player.couldNotStartItem'));
    });
  });

  it('handoff shows the starting-next line and no buttons', () => {
    const m = prompt({kind: 'handoff'})!;
    expect(m.title).toBe(t('player.startingNext'));
    expect(m.buttons).toEqual([]);
    expect(m.defaultIndex).toBe(0);
  });
});
