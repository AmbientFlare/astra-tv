import React from 'react';
import {fireEvent, render, waitFor} from '@testing-library/react-native';

import {
  PlaybackStatsOverlay,
  shouldUseHlsSequenceMode,
  shouldUseSequenceModeForMidFileStart,
  startupFailureMessage,
} from '../src/screens/PlayerScreen';
import {SettingsScreen} from '../src/screens/SettingsScreen';
import {
  chooseSettingsValue,
  chooseVisibleSettingsValue,
  dispatchTV,
  focusSetting,
  settingsProps,
  openSettingsSection,
  selectSetting,
  settingRows,
} from './settingsNativeMock';
import {APP_VERSION, BUILD_NUMBER} from '../src/config/app';
import {NOTES_VERSION, RELEASE_HIGHLIGHTS} from '../src/config/releaseNotes';
import {
  updateUserPreferences,
  writePlaybackPreferences,
} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');

  return {
    // The settings screen reads the per-server capability record on mount.
    AsyncStorage: {
      getItem: jest.fn(async () => null),
      removeItem: jest.fn(async () => undefined),
      setItem: jest.fn(async () => undefined),
    },
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useKeplerAppStateManager: jest.fn(() => ({
      addAppStateListener: jest.fn(() => ({remove: jest.fn()})),
      getComponentInstance: jest.fn(),
    })),
    useKeplerBackHandler: jest.fn(() => ({
      addEventListener: jest.fn(() => ({remove: jest.fn()})),
    })),
    useTVEventHandler: jest.fn(),
  };
});

jest.mock('../src/services/audioIdleGate', () => ({
  audioIdleGate: {consumeInput: jest.fn(() => false), deactivate: jest.fn()},
}));

jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  KeplerMediaControlHandler: class {},
  KeplerVideoSurfaceView: 'KeplerVideoSurfaceView',
  VideoPlayer: jest.fn(),
}));

jest.mock('../src/services/jellyfin', () => ({
  measureServerBandwidth: jest.fn(async () => 100000000),
  // Settings loads rail library choices even when the page under test does
  // not use them; keep the playback tests isolated from server requests.
  getLibraries: jest.fn(async () => []),
}));

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  SHUFFLE_STILL_WATCHING_OPTIONS: [60, 120, 240, 480, 0],
  defaultPlaybackPrefs: {
    ...jest.requireActual('../src/services/storage').defaultPlaybackPrefs,
    hlsSegmentLengthSeconds: 0,
    maxAudioChannels: 6,
    maxBitrateBps: 80000000,
    preferredAudioLanguage: 'en',
    seekDurationSeconds: 10,
    showPlaybackStats: false,
    showPlaybackTraces: false,
    version: 1,
  },
  defaultUserPreferences: {
    ...jest.requireActual('../src/services/storage').defaultUserPreferences,
    accountSortBy: 'lastUsed',
    autoSignIn: 'mostRecent',
    focusedBackdropEnabled: true,
    homeSections: {},
    nextEpisodeAutoplay: false,
    nextEpisodeCountdownSeconds: 15,
    preferredSubtitleLanguage: 'English',
    skipIntroCredits: 'ask',
    subtitleMode: 'default',
    subtitleAppearance: 'shadow',
  },
  getDisplayPreferences: jest.fn(async () => ({
    imageSize: 'medium',
    imageType: 'Primary',
  })),
  getUserPreferences: jest.fn(async () => ({
    ...jest.requireActual('../src/services/storage').defaultUserPreferences,
    accountSortBy: 'lastUsed',
    autoSignIn: 'mostRecent',
    focusedBackdropEnabled: true,
    homeSections: {},
    nextEpisodeAutoplay: false,
    nextEpisodeCountdownSeconds: 15,
    preferredSubtitleLanguage: 'English',
    skipIntroCredits: 'ask',
    subtitleMode: 'default',
    subtitleAppearance: 'shadow',
  })),
  readPlaybackPreferences: jest.fn(async () => ({
    ...jest.requireActual('../src/services/storage').defaultPlaybackPrefs,
    hlsSegmentLengthSeconds: 0,
    maxAudioChannels: 6,
    maxBitrateBps: 80000000,
    preferredAudioLanguage: 'en',
    seekDurationSeconds: 10,
    showPlaybackStats: false,
    version: 1,
  })),
  readServerProfiles: jest.fn(async () => []),
  removeServerProfile: jest.fn(async () => undefined),
  setDisplayPreferences: jest.fn(async () => undefined),
  signOutServerProfile: jest.fn(async () => undefined),
  updateUserPreferences: jest.fn(async (patch) => ({
    ...jest.requireActual('../src/services/storage').defaultUserPreferences,
    ...patch,
    homeSections: {
      ...jest.requireActual('../src/services/storage').defaultUserPreferences
        .homeSections,
      ...patch.homeSections,
    },
  })),
  writePlaybackPreferences: jest.fn(async (patch) => ({
    ...jest.requireActual('../src/services/storage').defaultPlaybackPrefs,
    ...patch,
  })),
}));

const mockWritePlaybackPreferences =
  writePlaybackPreferences as jest.MockedFunction<
    typeof writePlaybackPreferences
  >;
const mockUpdateUserPreferences = updateUserPreferences as jest.MockedFunction<
  typeof updateUserPreferences
>;

const serverProfile = {
  accessToken: 'test-token',
  id: 'server-1',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin' as const,
  serverUrl: 'https://example.com',
  userId: 'user-1',
};

describe('playback diagnostics entry points', () => {
  beforeEach(() => mockWritePlaybackPreferences.mockClear());

  it('keeps rail and row focus native, skips disabled rows, and opens long choices on their selection', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);
    await openSettingsSection(screen, 0);

    await dispatchTV(screen, 'down');
    expect(settingsProps(screen).focusRow).toBe(3);
    expect(
      settingRows(settingsProps(screen).model)[
        settingsProps(screen).focusRow
      ]?.[2],
    ).toBe('Skip intro/credits');

    await chooseSettingsValue(screen, 'Seek duration', '15 seconds');
    await waitFor(() =>
      expect(mockWritePlaybackPreferences).toHaveBeenCalledWith({
        seekDurationSeconds: 15,
      }),
    );

    await selectSetting(screen, 'Max streaming bitrate');
    const choices = settingRows(settingsProps(screen).model);
    expect(choices.map((row) => row[2])).toContain('80 Mbps');
    expect(settingsProps(screen).focusRow).toBe(5);
    expect(choices[settingsProps(screen).focusRow]?.[4]).toBe('selected');
  });

  it('opens directly to Tailscale and returns to the caller on Back', async () => {
    const onBack = jest.fn();
    const screen = render(
      <SettingsScreen
        serverProfile={serverProfile}
        initialPage="tailscale"
        onBack={onBack}
      />,
    );

    expect(screen.getByText('Tailscale')).toBeTruthy();
    fireEvent.press(screen.getByTestId('settings-back-button'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('reports the saved preferences to its optional callback', async () => {
    const onPreferencesChanged = jest.fn();
    const screen = render(
      <SettingsScreen
        serverProfile={serverProfile}
        onPreferencesChanged={onPreferencesChanged}
      />,
    );

    await openSettingsSection(screen, 2);
    await focusSetting(screen, 'Focused backdrop blur');
    await dispatchTV(screen, 'select');
    await waitFor(() =>
      expect(onPreferencesChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          focusedBackdropEnabled: false,
        }),
      ),
    );
  });

  it('shows the persistent toggle after navigating to Settings > Playback', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 4);
    await focusSetting(screen, 'Stats for Nerds');
    await dispatchTV(screen, 'select');

    await waitFor(() =>
      expect(mockWritePlaybackPreferences).toHaveBeenCalledWith({
        showPlaybackStats: true,
      }),
    );
  });

  it('keeps shorter HLS segments opt-in and persists compatibility choices', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 4);
    await chooseSettingsValue(screen, 'HLS segment length', '3 seconds');

    await waitFor(() =>
      expect(mockWritePlaybackPreferences).toHaveBeenCalledWith({
        hlsSegmentLengthSeconds: 3,
      }),
    );
  });

  it('offers the three global subtitle states plus forced-only and persists the choice', async () => {
    mockUpdateUserPreferences.mockClear();
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 1);
    expect(
      settingRows(settingsProps(screen).model).find(
        (r) => r[2] === 'Subtitle mode',
      )?.[3],
    ).toBe('Default (per video)');
    await chooseSettingsValue(screen, 'Subtitle mode', 'All subtitles off');

    await waitFor(() =>
      expect(mockUpdateUserPreferences).toHaveBeenCalledWith({
        subtitleMode: 'alwaysOff',
      }),
    );
  });

  it('sets how long a shuffle plays before asking, never included', async () => {
    mockUpdateUserPreferences.mockClear();
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 0);
    await chooseSettingsValue(
      screen,
      'Ask if still watching in shuffle',
      'Never (keeps playing)',
    );

    await waitFor(() =>
      expect(mockUpdateUserPreferences).toHaveBeenCalledWith({
        shuffleStillWatchingAfterMinutes: 0,
      }),
    );
  });

  it('offers subtitle appearance choices and saves the selection', async () => {
    mockUpdateUserPreferences.mockClear();
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);
    await openSettingsSection(screen, 1);
    await selectSetting(screen, 'Subtitle appearance');
    await chooseSettingsValue(screen, 'Style', 'Dark background');
    await waitFor(() =>
      expect(mockUpdateUserPreferences).toHaveBeenCalledWith({
        subtitleAppearance: 'background',
      }),
    );
  });

  it('saves subtitle size and color and previews them on the page', async () => {
    mockUpdateUserPreferences.mockClear();
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);
    await openSettingsSection(screen, 1);
    await selectSetting(screen, 'Subtitle appearance');

    const preview = () =>
      settingsProps(screen).model.split('\n')[0].split('\t');
    expect(Number(preview()[8])).toBe(15);
    expect(preview()[7]).toBe('#FFFFFF');

    // The storage mock answers with only the patch, so check one at a time.
    await chooseSettingsValue(screen, 'Text size', 'Extra large');
    await waitFor(() => expect(Number(preview()[8])).toBe(24));
    expect(mockUpdateUserPreferences).toHaveBeenCalledWith({
      subtitleSize: 'extraLarge',
    });
    await chooseSettingsValue(screen, 'Text color', 'Yellow');
    await waitFor(() => expect(preview()[7]).toBe('#FFE600'));
    expect(mockUpdateUserPreferences).toHaveBeenCalledWith({
      subtitleColor: 'yellow',
    });
  });

  it('shows the release version and build number on the About page', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 5);
    await selectSetting(screen, `What's new in ${NOTES_VERSION}`);

    // The version and build are spelled out so a forgotten bump fails here.
    expect(screen.getByText(`Astra ${APP_VERSION}`)).toBeTruthy();
    expect(screen.getByText(`Build: ${BUILD_NUMBER}`)).toBeTruthy();
    expect(screen.getByText(`What's new in ${NOTES_VERSION}`)).toBeTruthy();
    // The notes themselves are not: About and the What's New notice both read
    // RELEASE_HIGHLIGHTS, and pinning the prose here only made a version bump
    // mean editing the same sentences twice.
    expect(RELEASE_HIGHLIGHTS.en.length).toBeGreaterThan(0);
    RELEASE_HIGHLIGHTS.en.forEach((highlight) => {
      expect(screen.getByText(`\u2022 ${highlight}`)).toBeTruthy();
    });
  });

  it('shows Privacy & About content by navigating down without selecting', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    // Move through the section rail with down presses only. About stays as an
    // action within this section, while its supporting information is shown.
    for (let i = 0; i < 5; i++) await dispatchTV(screen, 'down');

    expect(screen.getByTestId('about-kofi-qr')).toBeTruthy();
    expect(screen.getByTestId('about-source-qr')).toBeTruthy();
    expect(
      screen.getByText(
        'For Kimberly — whose love of Star Trek started all of this.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(`Astra ${APP_VERSION}`)).toBeTruthy();
  });

  it('persists the separate with-logs toggle from Settings > Playback', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 4);
    await focusSetting(screen, 'Stats for Nerds with logs');
    await dispatchTV(screen, 'select');

    await waitFor(() =>
      expect(mockWritePlaybackPreferences).toHaveBeenCalledWith({
        showPlaybackTraces: true,
      }),
    );
  });

  it('keeps the two diagnostics toggles independent', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 4);
    await focusSetting(screen, 'Stats for Nerds');
    await dispatchTV(screen, 'select');

    await waitFor(() =>
      expect(mockWritePlaybackPreferences).toHaveBeenCalledWith({
        showPlaybackStats: true,
      }),
    );
    expect(mockWritePlaybackPreferences).not.toHaveBeenCalledWith(
      expect.objectContaining({showPlaybackTraces: expect.anything()}),
    );
  });

  it('distinguishes source codecs from delivered codecs and copy from transcode', () => {
    const screen = render(
      <PlaybackStatsOverlay
        diagnostics={{
          activeVideoHeight: 2160,
          activeVideoWidth: 3840,
          bufferedAheadSeconds: 12.5,
          bufferedRangeCount: 2,
          decodedFrames: 240,
          droppedFrames: 0,
          estimatedBandwidth: 100000000,
          errorEventCount: 0,
          furthestBufferedAheadSeconds: 25.25,
          lastPlaybackEvent: 'playing',
          lastPlaybackEventSeconds: 14,
          nextBufferedGapSeconds: 0.083,
          stalledEventCount: 0,
          streamBandwidth: 22700000,
          waitingEventCount: 1,
        }}
        positionSeconds={15}
        streamInfo={{
          audioDeliveryMethod: 'Transcode',
          audioStreamIndex: 1,
          audioTracks: [
            {
              channels: 6,
              codec: 'dts',
              id: '1',
              index: 1,
              profile: 'DTS-HD MA',
              sampleRate: 48000,
              title: 'English DTS-HD MA 5.1',
              type: 'Audio',
            },
          ],
          deliveredAudioStreamIndex: 1,
          height: 2160,
          hlsMinimumSegmentCount: 1,
          hlsSegmentTargetSeconds: 2,
          itemId: 'item-1',
          outputAudioBitrate: 448000,
          outputAudioCodec: 'aac',
          outputContainer: 'mp4',
          outputVideoCodec: 'hevc',
          playMethod: 'Transcode',
          qualityOptions: [],
          sourceAudioCodec: 'dts',
          sourceAudioProfile: 'DTS-HD MA',
          sourceAudioSampleRate: 48000,
          sourceContainer: 'mkv',
          sourceVideoCodec: 'hevc',
          subtitleTracks: [],
          transcodeReasons: ['AudioCodecNotSupported'],
          url: 'https://example.com/video.m3u8',
          videoDeliveryMethod: 'Copy',
          width: 3840,
        }}
      />,
    );

    expect(screen.getByText(/DTS DTS-HD MA → AAC/)).toBeTruthy();
    expect(screen.getByText(/Transcode\s+6 ch/)).toBeTruthy();
    expect(screen.getByText(/HEVC → HEVC\s+Copy/)).toBeTruthy();
    expect(
      screen.getByText(/Resolution\s+source 3840x2160 → active 3840x2160/),
    ).toBeTruthy();
    expect(screen.getByText(/MKV → HLS\/MP4/)).toBeTruthy();
    expect(screen.getByText(/HLS target 2s\s+min segments 1/)).toBeTruthy();
    expect(
      screen.getByText(`Astra ${APP_VERSION} (${BUILD_NUMBER})`, {
        exact: false,
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Buffer map\s+ranges 2\s+total ahead 25\.3s\s+next gap 0\.083s/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Events\s+waiting 1 \/ stalled 0 \/ errors 0\s+last playing @ 0:14/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/AudioCodecNotSupported/)).toBeTruthy();
  });

  it('keeps every HLS output in segments mode after the MPEG-TS rejection', () => {
    expect(shouldUseHlsSequenceMode('ts')).toBe(false);
    expect(shouldUseHlsSequenceMode(' MPEG-TS ')).toBe(false);
    expect(shouldUseHlsSequenceMode('mp2t')).toBe(false);
    expect(shouldUseHlsSequenceMode('mp4')).toBe(false);
    expect(shouldUseHlsSequenceMode('fMP4 HLS')).toBe(false);
    expect(shouldUseHlsSequenceMode(undefined)).toBe(false);
  });

  it('uses sequence mode only for an fMP4 session that starts mid-file', () => {
    // A resumed or reloaded fMP4 transcode stalled on hardware in segments
    // mode: the first fragment landed at its source time, the playhead at 0.
    expect(shouldUseSequenceModeForMidFileStart('mp4', 3343)).toBe(true);
    expect(shouldUseSequenceModeForMidFileStart('fMP4 HLS', 90)).toBe(true);
    expect(shouldUseSequenceModeForMidFileStart('mp4', 0)).toBe(false);
    expect(shouldUseSequenceModeForMidFileStart('mp4', undefined)).toBe(false);
    expect(shouldUseSequenceModeForMidFileStart('ts', 3343)).toBe(false);
    expect(shouldUseSequenceModeForMidFileStart('mpegts', 3343)).toBe(false);
    expect(shouldUseSequenceModeForMidFileStart(undefined, 3343)).toBe(false);
  });
});

describe('the startup failure message', () => {
  const generic =
    'Playback stopped unexpectedly. Retry or return to the library.';

  // Issue #26: a Profile 5 title only plays if the server converts it, so a
  // failure there is the server's conversion, and retrying will not help.
  it('points a Dolby Vision Profile 5 failure at the server conversion', () => {
    const message = startupFailureMessage('DOVI', generic);
    expect(message).toContain('Dolby Vision');
    expect(message).toContain('Max streaming bitrate');
  });

  it('keeps the generic message for every other source', () => {
    expect(startupFailureMessage('DOVIWithHDR10', generic)).toBe(generic);
    expect(startupFailureMessage(undefined, generic)).toBe(generic);
  });
});

describe('the bitrate cap options', () => {
  it('offers caps low enough to make the server downscale', async () => {
    const screen = render(<SettingsScreen serverProfile={serverProfile} />);

    await openSettingsSection(screen, 0);
    await selectSetting(screen, 'Max streaming bitrate');
    expect(
      settingRows(settingsProps(screen).model).map((row) => row[2]),
    ).toContain('8 Mbps');
    await chooseVisibleSettingsValue(screen, '8 Mbps');

    await waitFor(() =>
      expect(mockWritePlaybackPreferences).toHaveBeenCalledWith({
        maxBitrateBps: 8000000,
      }),
    );
  });
});
