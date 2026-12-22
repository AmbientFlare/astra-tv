import React from 'react';
import {act, render} from '@testing-library/react-native';
import {
  useKeplerBackHandler,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {SettingsScreen} from '../src/screens/SettingsScreen';
import {tailnetAvailable, tailnetStatus} from '../src/services/tailnet';
import {
  defaultUserPreferences,
  getUserPreferences,
  readPlaybackPreferences,
  setUserPreferences,
  writePlaybackPreferences,
} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  getLibraries: jest.fn(async () => []),
}));
jest.mock('../src/services/audioIdleGate', () => ({
  audioIdleGate: {consumeInput: () => false},
}));
jest.mock('../src/services/tailnet', () => ({
  ...jest.requireActual('../src/services/tailnet'),
  tailnetAvailable: jest.fn(() => false),
  getTailnetEnabled: jest.fn(async () => true),
  tailnetStatus: jest.fn(() => null),
}));

const profile = {
  serverUrl: 'https://example.test',
  userId: 'test',
  name: 'Server\nrow\tInjected',
  accessToken: 'private-profile-value',
  id: '1',
  lastUsed: 1,
  serverType: 'jellyfin' as const,
};
async function open() {
  const exit = jest.fn();
  const screen = render(
    <SettingsScreen serverProfile={profile} onBack={exit} />,
  );
  await act(async () => {});
  const view = () => screen.getByTestId('native-host').props;
  const rows = () =>
    String(view().model)
      .split('\n')
      .filter((line) => line.startsWith('row\t'))
      .map((line) => line.split('\t'));
  const key = async (eventType: string, eventKeyAction = 0) => {
    await act(async () => {
      if (eventType === 'back') {
        const handler = (useKeplerBackHandler as jest.Mock).mock.results
          .at(-1)!
          .value.addEventListener.mock.calls.at(-1)[1];
        handler();
      } else
        (useTVEventHandler as jest.Mock).mock.calls.at(-1)[0]({
          eventType,
          eventKeyAction,
        });
    });
  };
  const section = async (index: number) => {
    const diff = index - view().section;
    for (let i = 0; i < Math.abs(diff); i++)
      await key(diff > 0 ? 'down' : 'up');
    await key('select');
  };
  return {screen, exit, view, key, section, rows};
}

it('keeps disabled rows visible, skips both, and remembers rail focus across visits', async () => {
  await setUserPreferences({
    ...defaultUserPreferences,
    nextEpisodeAutoplay: false,
  });
  const {screen, exit, view, key, section, rows} = await open();
  await section(0);
  expect(
    rows()
      .slice(1, 3)
      .map((r) => r[6]),
  ).toEqual(['1', '1']);
  await key('down');
  expect(view().focusRow).toBe(3);
  await key('up');
  expect(view().focusRow).toBe(0);
  await key('select', 1);
  expect(rows()[0][4]).toBe('toggleOff');
  await key('select');
  expect((await getUserPreferences()).nextEpisodeAutoplay).toBe(true);
  await key('down');
  expect(view().focusRow).toBe(1);
  await key('back');
  expect(view().focusRow).toBe(-1);
  await key('down');
  await key('back');
  expect(exit).toHaveBeenCalledTimes(1);
  screen.unmount();
  expect((await open()).view().section).toBe(1);
});

it('returns from a picker to the opening row and writes only to playback preferences', async () => {
  await setUserPreferences({
    ...defaultUserPreferences,
    preferredAudioLanguage: 'ja',
    seekDurationSeconds: 60,
    maxStreamingBitrate: '4000000',
  });
  await writePlaybackPreferences({
    preferredAudioLanguage: 'en',
    seekDurationSeconds: 10,
    maxBitrateBps: 80000000,
  });
  const {view, key, section, rows} = await open();
  await section(1);
  expect(rows()[0][3]).toBe('English');
  await key('select');
  expect(rows()[1][4]).toBe('selected');
  await key('down');
  await key('back');
  expect(view().focusRow).toBe(0);
  expect(rows()[0][3]).toBe('English');
  await key('select');
  await key('down');
  await key('select');
  expect((await readPlaybackPreferences()).preferredAudioLanguage).toBe('es');
  expect(view().focusRow).toBe(0);
  await key('back');
  await section(0);
  for (let n = 0; n < 8 && rows()[view().focusRow][2] !== 'Seek duration'; n++)
    await key('down');
  await key('right');
  expect((await readPlaybackPreferences()).seekDurationSeconds).toBe(15);
  await key('down');
  await key('down');
  expect(rows()[view().focusRow][3]).toBe('80 Mbps');
  await key('select');
  await key('up');
  await key('select');
  expect((await readPlaybackPreferences()).maxBitrateBps).toBe(40000000);
  expect(await getUserPreferences()).toMatchObject({
    preferredAudioLanguage: 'ja',
    seekDurationSeconds: 60,
    maxStreamingBitrate: '4000000',
  });
});

it('encodes just the active section and never treats server text as another row', async () => {
  const {section, view, rows} = await open();
  await section(3);
  expect(view().model).toContain('Server row Injected');
  expect(view().model).not.toContain(profile.accessToken);
  expect(rows().map((r) => r[2])).not.toContain('Seek duration');
  expect(
    view()
      .model.split('\n')
      .filter((r: string) => r.startsWith('section\t')),
  ).toHaveLength(6);
});

it.each([
  [0, 'Not connected. It connects when you use a server on your tailnet.'],
  [1, 'Connecting…'],
  [2, 'Connected as 100.64.0.5'],
  [3, 'Waiting for approval'],
  [-1, 'Could not connect: no route'],
])('shows Tailscale state %s in the Servers section', async (state, text) => {
  (tailnetAvailable as jest.Mock).mockReturnValue(true);
  (tailnetStatus as jest.Mock).mockReturnValue({
    state,
    ip: '100.64.0.5',
    authUrl: '',
    error: 'no route',
  });
  const {screen, view, section} = await open();
  await section(3);
  await act(async () => {});
  expect(String(view().model)).toContain(text);
  screen.unmount();
  (tailnetAvailable as jest.Mock).mockReturnValue(false);
});
