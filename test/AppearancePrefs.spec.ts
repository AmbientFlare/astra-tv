import {
  DEFAULT_APPEARANCE,
  migrateAppearance,
  resolveStartupScreen,
} from '../src/services/storage/appearance';
import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import {
  getUserPreferences,
  updateUserPreferences,
} from '../src/services/storage';

const sections = (over: Record<string, boolean>) => ({
  continueWatching: true,
  nextUp: true,
  latestMovies: true,
  latestShows: true,
  onNow: true,
  ...over,
});

describe('homeRowHiddenLibraries', () => {
  it('defaults to {} for prefs saved before it existed', () => {
    expect(migrateAppearance({appearanceMigrated: true})).toMatchObject({
      homeRowHiddenLibraries: {},
    });
  });

  it('keeps valid values and drops invalid ones', () => {
    const stored = {
      appearanceMigrated: true,
      homeRowHiddenLibraries: {a: ['L1', 3], b: 'nope', c: ['L2']},
    } as never;
    expect(migrateAppearance(stored).homeRowHiddenLibraries).toEqual({
      a: ['L1'],
      c: ['L2'],
    });
    expect(
      migrateAppearance({
        appearanceMigrated: true,
        homeRowHiddenLibraries: ['x'],
      } as never).homeRowHiddenLibraries,
    ).toEqual({});
  });
});

describe('migrateAppearance', () => {
  it('gives the spec defaults to a fresh install', () => {
    expect(migrateAppearance({})).toMatchObject({
      startupScreen: 'home',
      spoilerProtection: 'off',
      showTechnicalBadges: true,
      accentColor: 'astra_violet',
      appearanceMigrated: true,
    });
    expect(migrateAppearance({}).homeRows.map((r) => r.id)).toEqual([
      'continue',
      'onNow',
      'latestMovies',
      'latestShows',
      'favorites',
      'latestMusic',
    ]);
  });

  it('adds Recently Added Music at the end of a saved list', () => {
    const p = migrateAppearance({
      appearanceMigrated: true,
      homeRows: [
        {id: 'continue', visible: true},
        {id: 'favorites', visible: false},
        {id: 'latestShows', visible: true},
        {id: 'pin:x', visible: true},
      ],
    });
    expect(p.homeRows).toEqual([
      {id: 'continue', visible: true},
      {id: 'favorites', visible: false},
      {id: 'latestShows', visible: true},
      {id: 'pin:x', visible: true},
      {id: 'latestMusic', visible: true},
    ]);
  });

  it('keeps a saved latestMusic row where it is, hidden', () => {
    const rows = [
      {id: 'latestMusic' as const, visible: false},
      {id: 'continue' as const, visible: true},
      {id: 'latestMovies' as const, visible: true},
    ];
    expect(
      migrateAppearance({appearanceMigrated: true, homeRows: rows}).homeRows,
    ).toEqual(rows);
  });

  it('appends Recently Added Music when a saved list has no latest row', () => {
    const p = migrateAppearance({
      appearanceMigrated: true,
      homeRows: [
        {id: 'continue', visible: true},
        {id: 'favorites', visible: true},
      ],
    });
    expect(p.homeRows.map(({id}) => id)).toEqual([
      'continue',
      'favorites',
      'latestMusic',
    ]);
  });

  it('drops the retired layout and header style, keeping every other field', () => {
    const kept = {
      ...DEFAULT_APPEARANCE,
      startupScreen: 'lib1',
      spoilerProtection: 'blur_thumbs' as const,
      showTechnicalBadges: false,
      accentColor: 'emerald' as const,
      homeRows: [{id: 'favorites' as const, visible: true}],
      railLibraryOrder: ['lib1'],
      hiddenRailLibraryIds: ['lib2'],
    };
    const p = migrateAppearance({
      ...kept,
      navigationLayout: 'top_bar',
      homeHeaderStyle: 'compact',
    } as never);
    expect(p).not.toHaveProperty('navigationLayout');
    expect(p).not.toHaveProperty('homeHeaderStyle');
    expect(p).toEqual({
      ...kept,
      homeRows: [
        {id: 'favorites', visible: true},
        {id: 'latestMusic', visible: true},
      ],
    });
  });

  it('hides Row 1 only when both continueWatching and nextUp were off', () => {
    const both = migrateAppearance({
      homeSections: sections({continueWatching: false, nextUp: false}),
    });
    expect(both.homeRows.find((r) => r.id === 'continue')!.visible).toBe(false);
    const one = migrateAppearance({
      homeSections: sections({continueWatching: false}),
    });
    expect(one.homeRows.find((r) => r.id === 'continue')!.visible).toBe(true);
  });

  it('carries latestMovies, latestShows and onNow over as row visibility', () => {
    const p = migrateAppearance({
      homeSections: sections({latestMovies: false, onNow: false}),
    });
    expect(p.homeRows.filter((r) => !r.visible).map((r) => r.id)).toEqual([
      'onNow',
      'latestMovies',
    ]);
  });

  it('leaves an already-migrated record alone', () => {
    const done = {
      ...DEFAULT_APPEARANCE,
      accentColor: 'emerald' as const,
      focusedBackdropEnabled: false,
    };
    expect(migrateAppearance(done).accentColor).toBe('emerald');
  });

  it('replaces unknown stored values with defaults', () => {
    const p = migrateAppearance({
      ...DEFAULT_APPEARANCE,
      accentColor: 'pink' as never,
    });
    expect(p.accentColor).toBe('astra_violet');
  });
});

describe('resolveStartupScreen', () => {
  it('keeps a library that exists', () => {
    expect(resolveStartupScreen('lib1', ['lib1'])).toBe('lib1');
  });
  it('falls back to home for a deleted library', () => {
    expect(resolveStartupScreen('gone', ['lib1'])).toBe('home');
  });
  it('keeps home', () => {
    expect(resolveStartupScreen('home', [])).toBe('home');
  });
});

describe('stored preferences', () => {
  const PREFS_KEY = 'astra.userPreferences.v1';

  beforeEach(() => AsyncStorage.clear());

  it('converts an old record once and writes it back', async () => {
    await AsyncStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        homeSections: {onNow: false},
        musicEnabled: false,
      }),
    );
    const prefs = await getUserPreferences();
    expect(prefs.homeRows.find((r) => r.id === 'onNow')!.visible).toBe(false);
    expect(prefs.musicEnabled).toBe(false);
    const saved = JSON.parse((await AsyncStorage.getItem(PREFS_KEY))!);
    expect(saved.appearanceMigrated).toBe(true);
  });

  it('saves no retired layout or header style after one save', async () => {
    await AsyncStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        ...DEFAULT_APPEARANCE,
        navigationLayout: 'top_bar',
        homeHeaderStyle: 'compact',
        focusedBackdropEnabled: false,
        accentColor: 'amber',
      }),
    );
    await updateUserPreferences({musicEnabled: false});
    const saved = JSON.parse((await AsyncStorage.getItem(PREFS_KEY))!);
    expect(saved).not.toHaveProperty('navigationLayout');
    expect(saved).not.toHaveProperty('homeHeaderStyle');
    expect(saved.accentColor).toBe('amber');
    expect(saved.musicEnabled).toBe(false);
  });

  it('gives a fresh install the defaults without writing', async () => {
    const prefs = await getUserPreferences();
    expect(prefs.accentColor).toBe('astra_violet');
    expect(await AsyncStorage.getItem(PREFS_KEY)).toBeNull();
  });
});
