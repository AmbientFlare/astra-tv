import {
  dispatchOnboardingKey,
  advance,
  detour,
} from '../src/screens/Onboarding/dispatch';
import {
  audioLanguageValues,
  focusForPage,
  initialState,
  pagesFor,
} from '../src/screens/Onboarding/flow';
import type {OnboardingState} from '../src/screens/Onboarding/flow';
import {
  defaultPlaybackPrefs,
  defaultUserPreferences,
} from '../src/services/storage';
import {defaultServerCapabilities} from '../src/services/serverCapabilities/defaults';

const start = (
  flow: Parameters<typeof initialState>[0],
  caps: Partial<typeof defaultServerCapabilities> = {},
  prefs: Partial<typeof defaultUserPreferences> = {},
  playback: Partial<typeof defaultPlaybackPrefs> = {},
): OnboardingState =>
  initialState(flow, {
    prefs: {...defaultUserPreferences, ...prefs},
    playback: {...defaultPlaybackPrefs, ...playback},
    capabilities: {...defaultServerCapabilities, ...caps},
    systemLocale: 'en',
    hiddenLibraries: [],
    onboardingDone: true,
  });

const press = (
  s: OnboardingState,
  ...keys: Parameters<typeof dispatchOnboardingKey>[1][]
) =>
  keys.reduce((r, k) => dispatchOnboardingKey(r.state, k), {
    state: s,
  } as ReturnType<typeof dispatchOnboardingKey>);

describe('pagesFor', () => {
  it('lists pages per flow', () => {
    // The splash hands straight to the language page.
    expect(pagesFor('fresh')[0]).toBe('language');
    expect(pagesFor('fresh')).toContain('tailscaleSignIn');
    expect(pagesFor('questions')).toEqual([
      'videoCard',
      'sound',
      'subtitles',
      'subtitleLook',
      'audioLanguage',
      'accent',
      'watching',
      'libraries',
      'done',
    ]);
    expect(pagesFor('serverQuestions')).toEqual([
      'videoCard',
      'sound',
      'libraries',
      'done',
    ]);
    expect(pagesFor('pickServer').slice(0, 5)).toEqual([
      'server',
      'address',
      'signInMethod',
      'quickConnect',
      'password',
    ]);
  });
});

describe('initialState', () => {
  it('defaults video card to No and preselects Yes for stored hardware', () => {
    expect(start('questions').videoTranscode).toBe('cpu');
    const hw = start('questions', {videoTranscode: 'hardware'});
    expect(hw.videoTranscode).toBe('hardware');
    expect(hw.focus).toBe(0);
  });
  it('preselects No for unable', () => {
    const s = start('questions', {videoTranscode: 'unable'});
    expect(s.videoTranscode).toBe('cpu');
    expect(s.focus).toBe(1);
  });
  it('preselects stored values', () => {
    const s = start(
      'questions',
      {maxAudioChannels: 6},
      {subtitleColor: 'yellow', accentColor: 'amber'},
    );
    expect(s.maxAudioChannels).toBe(6);
    expect(s.subtitleColor).toBe('yellow');
    expect(s.accentColor).toBe('amber');
  });
});

describe('audio language upgrade', () => {
  it('opens on the stored playback language and Select keeps it', () => {
    const s = {
      ...start('questions', {}, {}, {preferredAudioLanguage: 'ja'}),
      page: 'audioLanguage' as const,
    };
    const focused = {...s, focus: focusForPage(s, 'audioLanguage')};
    expect(audioLanguageValues()[focused.focus]).toBe('ja');
    expect(focused.audioLanguage).toBe('ja');
    expect(dispatchOnboardingKey(focused, 'select').state.audioLanguage).toBe(
      'ja',
    );
  });
});

describe('dispatchOnboardingKey', () => {
  it('language down and select emit setLocale', () => {
    const first = start('fresh');
    expect(first.page).toBe('language');
    let r = dispatchOnboardingKey(first, 'down');
    // Focus switches the live UI; only Select stores the language.
    expect(r.effect).toEqual({
      kind: 'setLocale',
      locale: r.state.locale,
      store: false,
    });
    expect(r.state.locale).not.toBe('en');
    const sel = dispatchOnboardingKey(r.state, 'select');
    expect(sel.effect).toEqual({
      kind: 'setLocale',
      locale: r.state.locale,
      store: true,
    });
    expect(sel.state.page).toBe('tailscale');
  });

  it('tailscale defaults to No and No skips sign-in', () => {
    const s = press(start('fresh'), 'select').state;
    expect(s.page).toBe('tailscale');
    expect(s.focus).toBe(1);
    expect(s.useTailscale).toBe(false);
    expect(dispatchOnboardingKey(s, 'select').state.page).toBe('server');
    const yes = press(s, 'up', 'select');
    expect(yes.state.page).toBe('tailscaleSignIn');
  });

  it('Back from sound returns to videoCard keeping the answer', () => {
    let r = press(start('questions'), 'up'); // Yes
    expect(r.state.videoTranscode).toBe('hardware');
    r = dispatchOnboardingKey(r.state, 'select');
    expect(r.state.page).toBe('sound');
    r = dispatchOnboardingKey(r.state, 'back');
    expect(r.state.page).toBe('videoCard');
    expect(r.state.videoTranscode).toBe('hardware');
  });

  it('Back on the first page asks to exit', () => {
    expect(dispatchOnboardingKey(start('fresh'), 'back').effect).toEqual({
      kind: 'exitPrompt',
    });
  });

  it('accent focus changes the accent live', () => {
    const s = press(
      start('questions'),
      'select',
      'select',
      'select',
      'select',
      'select',
    ).state;
    expect(s.page).toBe('accent');
    const r = dispatchOnboardingKey(s, 'down');
    expect(r.state.accentColor).toBe('emerald');
    expect(r.effect).toEqual({kind: 'preview'});
  });

  it('server page connects to a found server and offers address and rescan', () => {
    let s = start('pickServer');
    s = {...s, servers: [{id: 'a', name: 'A', address: 'http://a:8096'}]};
    expect(dispatchOnboardingKey(s, 'select').effect).toEqual({
      kind: 'connect',
      url: 'http://a:8096',
    });
    expect(press(s, 'down', 'select').state.page).toBe('address');
    expect(press(s, 'down', 'down', 'select').effect).toEqual({kind: 'scan'});
    expect(advance(s).state.page).toBe('signInMethod');
  });

  it('server page reuses a saved profile listed above found servers', () => {
    let s = start('pickServer');
    s = {
      ...s,
      servers: [
        {
          id: 'srv:u1',
          name: 'A · viewer',
          address: 'http://a:8096',
          via: 'saved',
        },
        {id: 'b', name: 'B', address: 'http://b:8096', via: 'lan'},
      ],
    };
    const r = dispatchOnboardingKey(s, 'select');
    expect(r.effect).toEqual({kind: 'useSaved', id: 'srv:u1'});
    expect(r.state.serverUrl).toBe('http://a:8096');
    expect(r.state.page).toBe('server');
    expect(press(s, 'down', 'select').effect).toEqual({
      kind: 'connect',
      url: 'http://b:8096',
    });
    expect(press(s, 'down', 'down', 'select').state.page).toBe('address');
  });

  it('advance can step on from the sign-in pages while on the server page', () => {
    const s = start('pickServer');
    const r = advance(s, 'password');
    expect(r.state.page).toBe('videoCard');
    expect(r.state.history).toEqual(['server']);
    expect(advance({...s, serverSetupDone: true}, 'password').effect).toEqual({
      kind: 'finish',
    });
    // The personal questions still owed: Home asks the server's with them.
    expect(advance({...s, onboardingDone: false}, 'password').effect).toEqual({
      kind: 'finish',
    });
  });

  it('drops the sign-in pages from history once signed in', () => {
    const s = {
      ...start('fresh'),
      page: 'password' as const,
      history: [
        'language' as const,
        'tailscale' as const,
        'tailscaleSignIn' as const,
        'server' as const,
        'address' as const,
        'signInMethod' as const,
      ],
    };
    const r = advance(s);
    expect(r.state.page).toBe('videoCard');
    expect(r.state.history).toEqual([
      'language',
      'tailscale',
      'server',
      'signInMethod',
    ]);
    expect(dispatchOnboardingKey(r.state, 'back').state.page).toBe(
      'signInMethod',
    );
  });

  it('detours to Tailscale sign-in from any flow and Back returns', () => {
    const s = {
      ...start('pickServer'),
      page: 'address' as const,
      history: ['server' as const],
    };
    const r = detour(s, 'tailscaleSignIn');
    expect(r.state.page).toBe('tailscaleSignIn');
    expect(r.state.history).toEqual(['server', 'address']);
    expect(dispatchOnboardingKey(r.state, 'back').state.page).toBe('address');
  });

  it('a server on defaults opens the sound page on the playback setting', () => {
    expect(
      start('questions', {}, {}, {maxAudioChannels: 2}).maxAudioChannels,
    ).toBe(2);
    expect(
      start('questions', {}, {}, {maxAudioChannels: 8}).maxAudioChannels,
    ).toBe(6);
    expect(
      start(
        'questions',
        {maxAudioChannels: 6, maxAudioChannelsSource: 'stated'},
        {},
        {maxAudioChannels: 2},
      ).maxAudioChannels,
    ).toBe(6);
  });

  it('password page opens keyboards and signs in; set-up server finishes', () => {
    let s = start('pickServer', {serverSetupDone: true});
    s = {...s, page: 'signInMethod', focus: 1};
    s = dispatchOnboardingKey(s, 'select').state;
    expect(s.page).toBe('password');
    expect(dispatchOnboardingKey(s, 'select').effect).toEqual({
      kind: 'openKeyboard',
      field: 'username',
    });
    expect(press(s, 'down', 'down', 'select').effect).toEqual({kind: 'signIn'});
    expect(advance(s).effect).toEqual({kind: 'finish'});
    const open = {...s, serverSetupDone: false};
    expect(advance(open).state.page).toBe('videoCard');
  });

  it('libraries toggle and Done finishes', () => {
    let s = start('serverQuestions');
    s = {
      ...s,
      page: 'libraries',
      focus: 0,
      libraries: [{id: 'm', name: 'Movies', type: 'movies'}],
    };
    s = dispatchOnboardingKey(s, 'select').state;
    expect(s.homeHiddenLibraries).toEqual(['m']);
    const r = press(s, 'down', 'select');
    expect(r.state.page).toBe('done');
    expect(r.effect).toEqual({kind: 'finish'});
  });
});
