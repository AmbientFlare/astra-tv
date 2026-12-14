import {encodeOnboarding} from '../src/screens/Onboarding/encode';
import {choiceCount} from '../src/screens/Onboarding/dispatch';
import {initialState} from '../src/screens/Onboarding/flow';
import type {
  OnboardingPage,
  OnboardingState,
} from '../src/screens/Onboarding/flow';
import {setActiveLocale} from '../src/i18n';
import type {Locale} from '../src/i18n';
import {
  defaultPlaybackPrefs,
  defaultUserPreferences,
} from '../src/services/storage';
import {defaultServerCapabilities} from '../src/services/serverCapabilities/defaults';

const start = (
  systemLocale: Locale = 'en',
  page?: OnboardingPage,
  patch: Partial<OnboardingState> = {},
): OnboardingState => {
  const s = initialState('fresh', {
    prefs: defaultUserPreferences,
    playback: defaultPlaybackPrefs,
    capabilities: defaultServerCapabilities,
    systemLocale,
    hiddenLibraries: [],
    onboardingDone: false,
  });
  return {...s, ...(page ? {page} : {}), ...patch};
};

const records = (model: string) =>
  model.split('\n').map((line) => line.split('\t'));
const of = (model: string, kind: string) =>
  records(model).filter((r) => r[0] === kind);
const side = (model: string, kind: string) =>
  records(model).filter((r) => r[0] === 'side' && r[1] === kind);

afterEach(() => setActiveLocale('en'));

describe('encodeOnboarding', () => {
  it('starts with a header and labels the step', () => {
    const model = encodeOnboarding('tailscale', start('en', 'tailscale'));
    const [first] = records(model);
    expect(first[0]).toBe('header');
    expect(first).toHaveLength(4);
    expect(first[1]).not.toBe('');
    expect(first[3]).toMatch(/\d/);
  });

  it('lists the six languages in their own names, system language selected', () => {
    const model = encodeOnboarding('language', start('de', 'language'));
    const choices = of(model, 'choice');
    expect(choices.map((c) => c[1])).toEqual([
      'English',
      'Deutsch',
      'Español',
      'Français',
      'Italiano',
      'Português',
    ]);
    expect(choices.map((c) => c[4])).toEqual(['0', '1', '0', '0', '0', '0']);
    expect(choices.every((c) => c.length === 5)).toBe(true);
  });

  it('keeps a server name with tabs and line breaks in one field', () => {
    const s = start('en', 'server', {
      servers: [
        {
          id: 'a',
          name: 'Den\tServer\nTwo\r',
          address: 'http://10.0.0.2:8096',
          via: 'tailnet',
        },
      ],
    });
    const model = encodeOnboarding('server', s);
    const choices = of(model, 'choice');
    expect(choices[0]).toHaveLength(5);
    expect(choices[0][1]).toBe('Den Server Two ');
    expect(choices[0][2]).toBe('http://10.0.0.2:8096');
    // Found server, Type an address, Search again.
    expect(choices).toHaveLength(3);
    // No record gained or lost a line.
    expect(records(model).every((r) => r.length >= 2)).toBe(true);
  });

  it('keeps hostile library and server names inside their records', () => {
    const s = start('en', 'libraries', {
      libraries: [
        {id: '1', name: 'Films\nchoice\tX\t1', type: 'movies'},
        {id: '2', name: 'Shows', type: 'tvshows'},
      ],
      homeHiddenLibraries: ['2'],
    });
    const model = encodeOnboarding('libraries', s);
    const choices = of(model, 'choice');
    expect(choices).toHaveLength(2);
    expect(choices[0][1]).toBe('Films choice X 1');
    // Selected means shown on Home.
    expect(choices.map((c) => c[4])).toEqual(['1', '0']);
    expect(of(model, 'button')).toHaveLength(1);
    const signIn = encodeOnboarding('signInMethod', s, {
      serverName: 'Evil\tName\nheader',
    });
    expect(records(signIn)[0]).toHaveLength(4);
    expect(records(signIn)[0][1]).toContain('Evil Name header');
  });

  it('sends the subtitle sample with size, colour and style', () => {
    const s = start('en', 'subtitleLook', {
      subtitleSize: 'large',
      subtitleColor: 'yellow',
      subtitleAppearance: 'background',
    });
    const [caption] = side(encodeOnboarding('subtitleLook', s), 'caption');
    expect(caption).toHaveLength(6);
    expect(caption[2]).not.toBe('');
    expect(caption.slice(3)).toEqual(['19', '#FFE600', 'background']);
  });

  it('lists subtitle look rows with their current values', () => {
    const s = start('en', 'subtitleLook', {subtitleSize: 'small'});
    const rows = of(encodeOnboarding('subtitleLook', s), 'choice');
    expect(rows).toHaveLength(3);
    expect(rows[0][2]).toBe('Small');
  });

  it('masks the password and never sends it', () => {
    const model = encodeOnboarding('password', start('en', 'password'), {
      username: 'viewer',
      password: 'hunter2',
    });
    const fields = of(model, 'field');
    expect(fields[0].slice(2)).toEqual(['viewer', '0']);
    expect(fields[1][3]).toBe('1');
    expect(fields[1][2]).toHaveLength(7);
    expect(model).not.toContain('hunter2');
    expect(of(model, 'button')[0][2]).toBe('1');
  });

  it('previews the accent being chosen', () => {
    const s = start('en', 'accent', {accentColor: 'emerald'});
    const model = encodeOnboarding('accent', s);
    expect(side(model, 'accent')[0][2]).toBe('#10B981');
    const choices = of(model, 'choice');
    expect(choices).toHaveLength(4);
    expect(choices.find((c) => c[4] === '1')?.[3]).toBe('#10B981');
  });

  it('shows the Quick Connect code and a QR for Tailscale', () => {
    const qc = encodeOnboarding('quickConnect', start('en', 'quickConnect'), {
      quickConnectCode: '123456',
    });
    expect(side(qc, 'code')[0][2]).toBe('123456');
    // A cleared busy line still shows the waiting line.
    const waiting = encodeOnboarding(
      'quickConnect',
      start('en', 'quickConnect'),
      {busy: undefined},
    );
    expect(side(waiting, 'status')[0].slice(2)).toEqual([
      'Waiting for approval...',
      'busy',
    ]);
    const ts = encodeOnboarding(
      'tailscaleSignIn',
      start('en', 'tailscaleSignIn'),
      {tailscaleUrl: 'https://login.tailscale.com/a/abc'},
    );
    const [qr] = side(ts, 'qr');
    expect(qr[2]).toBe('https://login.tailscale.com/a/abc');
    const size = Number(qr[3]);
    expect(size).toBeGreaterThanOrEqual(21);
    expect(qr[4]).toMatch(/^[01]+$/);
    expect(qr[4]).toHaveLength(size * size);
  });

  it('carries an error as a status line', () => {
    const model = encodeOnboarding('address', start('en', 'address'), {
      address: 'http://x\ty',
      error: 'Unable to reach\nthe server.',
    });
    const [status] = side(model, 'status');
    expect(status.slice(2)).toEqual(['Unable to reach the server.', 'error']);
    expect(of(model, 'field')[0][2]).toBe('http://x y');
  });

  it('encodes every page without blank or malformed records', () => {
    const pages: OnboardingPage[] = [
      'language',
      'tailscale',
      'tailscaleSignIn',
      'server',
      'address',
      'signInMethod',
      'quickConnect',
      'password',
      'videoCard',
      'sound',
      'subtitles',
      'subtitleLook',
      'audioLanguage',
      'accent',
      'watching',
      'libraries',
      'done',
    ];
    const kinds = ['header', 'choice', 'field', 'side', 'button'];
    for (const page of pages) {
      const model = encodeOnboarding(page, start('en', page));
      const recs = records(model);
      expect(recs[0][0]).toBe('header');
      for (const r of recs) expect(kinds).toContain(r[0]);
      // The native view counts focus over these records, in order.
      const focusable = recs.filter((r) =>
        ['choice', 'field', 'button'].includes(r[0]),
      );
      expect(focusable).toHaveLength(choiceCount(start('en', page)));
    }
  });
});
