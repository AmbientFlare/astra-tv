import {useCallback, useEffect, useMemo, useState} from 'react';
import {t} from '../../i18n';
import {
  dedupeItems,
  getItemDetails,
  getItems,
  getLatestItems,
  getLatestItemsInLibrary,
  getNextUp,
  getResumeItems,
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../../services/jellyfin';
import {
  acrossLibraries,
  newestFirst,
  scopeParentIds,
  visibleLibraries,
} from '../../services/jellyfin/libraryScope';
import {getOnNowPrograms, OnNowProgram} from '../../services/jellyfin/liveTv';
import type {
  HomeRowId,
  HomeRowSetting,
  ServerProfile,
} from '../../services/storage';
import {heroLibraries, loadHeroCandidates} from './hero';
import {heroEntry, HeroEntry, peekHeroEntry} from './heroSession';
import {selectExtraLibraryRows} from './libraryRows';
import {mergeRowOne} from './rowOne';
import {buildHomeRows, HomeRowModel} from './rows';

type HomeItems = Partial<Record<HomeRowId, JellyfinMediaItem[]>>;

const EMPTY_IDS: ReadonlySet<string> = new Set();
const NO_HIDDEN: readonly string[] = [];
const ROW_LIMIT = 24;
const EXTRA_ROW_CONCURRENCY = 4;
const EMPTY_PROGRAMS: OnNowProgram[] = [];
const LIVE_REFRESH_MS = 30_000;

const mediaForProgram = (program: OnNowProgram): JellyfinMediaItem => ({
  id: program.channel.id,
  type: 'TvChannel',
  name: program.name,
  imageUrl: program.imageUrl ?? program.channel.imageUrl,
  backdropUrl: program.imageUrl,
  overview: program.overview,
});

const recover = <T>(result: PromiseSettledResult<T>, fallback: T): T =>
  result.status === 'fulfilled' ? result.value : fallback;

export const useHomeContent = (
  profile: ServerProfile | null,
  settings: HomeRowSetting[],
  libraries: JellyfinLibrary[],
  hasLiveTv: boolean,
  locale: string,
  hiddenIds: readonly string[] = NO_HIDDEN,
  librariesReady = true,
  rowHiddenIds: readonly string[] = NO_HIDDEN,
  musicEnabled = true,
) => {
  // With libraries hidden, nothing loads until the library list is known:
  // an unscoped request would show the hidden ones' titles for a moment.
  const scopeReady =
    (hiddenIds.length === 0 && rowHiddenIds.length === 0) || librariesReady;
  const hiddenKey = hiddenIds.join(',');
  const rowHiddenKey = rowHiddenIds.join(',');
  const scope = useMemo(() => {
    // The combined and generated rows also skip the libraries left out of
    // Home's rows; Continue watching and Favorites do not.
    const rowHidden = [...new Set([...hiddenIds, ...rowHiddenIds])];
    return {
      rowHidden,
      all: scopeParentIds(libraries, hiddenIds),
      movies: scopeParentIds(libraries, rowHidden, ['movies', '']),
      shows: scopeParentIds(libraries, rowHidden, ['tvshows', '']),
      music: scopeParentIds(libraries, rowHidden, ['music']),
      visible: visibleLibraries(libraries, rowHidden),
    };
    // hiddenKey and rowHiddenKey stand in for the arrays, which may be
    // rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraries, hiddenKey, rowHiddenKey]);
  // Albums are asked for only while a music library is there to show.
  const hasMusic =
    scope.visible.some(({type}) => type?.toLowerCase() === 'music') &&
    musicEnabled;
  const visibleLibrariesKey = JSON.stringify(
    scope.visible.map(({id, name, type}) => [id, name, type]),
  );
  const scopeKey = JSON.stringify([
    scope.all,
    scope.movies,
    scope.shows,
    scope.music,
    hasMusic,
  ]);
  // The hero follows both library visibility controls. Including both sets
  // in the key also discards a cached selection when either setting changes.
  const heroHiddenIds = scope.rowHidden;
  const heroKey = JSON.stringify(
    heroLibraries(libraries, heroHiddenIds).map(({id}) => id),
  );
  const [revision, setRevision] = useState(0);
  const [hero, setHero] = useState<HeroEntry | undefined>(() => {
    const entry = peekHeroEntry(profile, heroKey);
    return entry?.items ? entry : undefined;
  });
  useEffect(() => {
    if (!profile || !librariesReady) {
      return;
    }
    let active = true;
    const entry = heroEntry(profile, heroKey, () =>
      loadHeroCandidates(profile, libraries, heroHiddenIds),
    );
    if (entry.items) {
      setHero(entry);
    } else {
      entry.promise.then(() => {
        if (active) {
          setHero(entry);
        }
      });
    }
    return () => {
      active = false;
    };
    // heroKey covers both exclusion sets and the libraries the hero picks from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, heroKey, librariesReady, revision]);
  const heroShown =
    hero && hero === peekHeroEntry(profile, heroKey) ? hero : undefined;

  const retry = useCallback(() => setRevision((value) => value + 1), []);
  const [core, setCore] = useState<{
    profile: ServerProfile;
    items: HomeItems;
    nextUpIds?: ReadonlySet<string>;
    scopeKey: string;
    pending: number;
    failures: number;
  }>();
  const [extra, setExtra] = useState<{
    profile: ServerProfile;
    scopeKey: string;
    rows: HomeRowModel[];
  }>();
  const [live, setLive] = useState<{
    profile: ServerProfile;
    programs: OnNowProgram[];
  }>();

  useEffect(() => {
    if (!profile || !scopeReady) {
      return;
    }
    let active = true;
    const visibleIds = new Set(
      settings.filter(({visible}) => visible).map(({id}) => id),
    );
    const {serverUrl, accessToken, userId} = profile;
    const args = [serverUrl, accessToken, userId] as const;
    const candidates: Array<{
      id: HomeRowId;
      load: () => Promise<JellyfinMediaItem[]>;
    }> = [
      {
        id: 'latestMovies',
        load: () =>
          acrossLibraries(
            scope.movies,
            (parentId) => getLatestItems(...args, 'Movie', parentId),
            {compare: newestFirst, limit: ROW_LIMIT},
          ),
      },
      {
        id: 'latestShows',
        load: () =>
          acrossLibraries(
            scope.shows,
            (parentId) => getLatestItems(...args, 'Episode', parentId),
            {compare: newestFirst, limit: ROW_LIMIT},
          ),
      },
      ...(hasMusic
        ? [
            {
              id: 'latestMusic' as const,
              load: () =>
                acrossLibraries(
                  scope.music,
                  (parentId) => getLatestItems(...args, 'MusicAlbum', parentId),
                  {compare: newestFirst, limit: ROW_LIMIT},
                ),
            },
          ]
        : []),
      {
        id: 'favorites',
        load: () =>
          acrossLibraries(
            scope.all,
            (parentId) =>
              getItems(serverUrl, accessToken, parentId ?? '', userId, {
                filters: ['IsFavorite'],
                limit: ROW_LIMIT,
                includeItemTypes: 'Movie,Series,Episode',
              }),
            {limit: ROW_LIMIT},
          ),
      },
    ];
    const loads = candidates.filter(({id}) => visibleIds.has(id));
    const loadRowOne = visibleIds.has('continue');
    // Next Up as its own row; otherwise its episodes follow Continue Watching.
    const loadNextUp = visibleIds.has('nextUp');
    setCore({
      profile,
      items: {},
      scopeKey,
      pending: loads.length + Number(loadRowOne) + Number(loadNextUp),
      failures: 0,
    });

    const store = (
      id: HomeRowId,
      items: JellyfinMediaItem[],
      failed: boolean,
      nextUpIds?: ReadonlySet<string>,
    ) => {
      if (!active) {
        return;
      }
      setCore((current) =>
        current?.profile === profile
          ? {
              ...current,
              items: {...current.items, [id]: items},
              nextUpIds: nextUpIds ?? current.nextUpIds,
              pending: current.pending - 1,
              failures: current.failures + Number(failed),
            }
          : current,
      );
    };
    if (loadRowOne || loadNextUp) {
      Promise.allSettled([
        acrossLibraries(
          scope.all,
          (parentId) => getResumeItems(...args, parentId),
          {limit: ROW_LIMIT},
        ),
        acrossLibraries(scope.all, (parentId) => getNextUp(...args, parentId), {
          limit: ROW_LIMIT,
        }),
      ]).then(([resume, nextUp]) => {
        const resumed = recover(resume, []);
        const next = recover(nextUp, []);
        const resumedIds = new Set(resumed.map(({id}) => id));
        const nextUpIds = new Set(
          next.filter(({id}) => !resumedIds.has(id)).map(({id}) => id),
        );
        if (loadRowOne) {
          store(
            'continue',
            mergeRowOne(resumed, loadNextUp ? [] : next),
            resume.status === 'rejected' &&
              (loadNextUp || nextUp.status === 'rejected'),
            nextUpIds,
          );
        }
        if (loadNextUp) {
          // Not what is already part way through: that is Continue Watching's.
          store(
            'nextUp',
            next.filter(({id}) => nextUpIds.has(id)),
            nextUp.status === 'rejected',
            nextUpIds,
          );
        }
      });
    }
    for (const {id, load} of loads) {
      Promise.resolve()
        .then(load)
        .then((items) => store(id, items, false))
        .catch(() => store(id, [], true));
    }
    return () => {
      active = false;
    };
    // scopeKey changes exactly when the libraries asked for change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, revision, settings, scopeKey, scopeReady]);

  useEffect(() => {
    if (!profile || !librariesReady) {
      return;
    }
    let active = true;
    const {serverUrl, accessToken, userId} = profile;
    const hidden = new Set(
      settings.filter(({visible}) => !visible).map(({id}) => id),
    );
    const generated = selectExtraLibraryRows(
      scope.visible,
      musicEnabled,
    ).flatMap(({libraryId, title}) => {
      const id: HomeRowId = `lib:${libraryId}`;
      return hidden.has(id)
        ? []
        : [
            {
              id,
              title,
              load: () =>
                getLatestItemsInLibrary(
                  serverUrl,
                  accessToken,
                  userId,
                  libraryId,
                ),
            },
          ];
    });
    const pins = settings.flatMap(({id, visible}) => {
      if (!visible || !id.startsWith('pin:')) {
        return [];
      }
      const itemId = id.slice(4);
      if (hiddenIds.includes(itemId)) {
        return [];
      }
      return [
        async (): Promise<HomeRowModel> => {
          const [pin, items] = await Promise.all([
            getItemDetails(serverUrl, accessToken, userId, itemId),
            getItems(serverUrl, accessToken, itemId, userId, {
              limit: 24,
              recursive: false,
              includeItemTypes: null,
            }),
          ]);
          return {id, title: pin.name, shape: 'poster', items};
        },
      ];
    });
    const jobs: Array<() => Promise<HomeRowModel>> = [
      ...generated.map(
        ({id, title, load}): (() => Promise<HomeRowModel>) =>
          async () => ({
            id,
            title,
            shape: 'poster',
            items: dedupeItems(await load()),
          }),
      ),
      ...pins,
    ];
    // Let Home reveal its ready rows immediately. Additional library and
    // pinned rows arrive progressively, with only a small number of requests
    // in flight even when a server exposes many libraries.
    const loaded: Array<HomeRowModel | undefined> = new Array(jobs.length);
    const finished = new Array(jobs.length).fill(false);
    setExtra({profile, scopeKey, rows: []});
    let nextJob = 0;
    let ready = 0;
    const worker = async () => {
      while (active) {
        const index = nextJob++;
        const job = jobs[index];
        if (!job) return;
        try {
          const row = await job();
          if (row.items.length > 0) loaded[index] = row;
        } catch {
          // One unavailable library or collection leaves the other rows up.
        } finally {
          finished[index] = true;
          if (active && index === ready) {
            // Reveal only a completed prefix so a slower earlier library does
            // not make later rows jump around under focus as responses land.
            while (ready < finished.length && finished[ready]) ready += 1;
            setExtra({
              profile,
              scopeKey,
              rows: loaded
                .slice(0, ready)
                .filter((row): row is HomeRowModel => Boolean(row)),
            });
          }
        }
      }
    };
    const concurrency = Math.min(EXTRA_ROW_CONCURRENCY, jobs.length);
    for (let i = 0; i < concurrency; i += 1) {
      worker();
    }
    return () => {
      active = false;
    };
    // selectExtraLibraryRows uses the active locale for its labels;
    // scope.visible covers libraries and the hidden ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    visibleLibrariesKey,
    scopeKey,
    locale,
    profile,
    revision,
    settings,
    scopeReady,
    librariesReady,
    musicEnabled,
  ]);

  const onNowEnabled =
    hasLiveTv && settings.some(({id, visible}) => id === 'onNow' && visible);
  useEffect(() => {
    if (!profile || !onNowEnabled) {
      return;
    }
    let active = true;
    let running = false;
    const load = () => {
      if (running) {
        return;
      }
      running = true;
      getOnNowPrograms(profile)
        .then((programs) => {
          if (active) {
            const byChannel = new Map(
              programs.map((program) => [program.channel.id, program]),
            );
            setLive({profile, programs: [...byChannel.values()]});
          }
        })
        .catch(() => {
          if (active) {
            setLive((previous) =>
              previous?.profile === profile
                ? previous
                : {profile, programs: EMPTY_PROGRAMS},
            );
          }
        })
        .finally(() => {
          running = false;
        });
    };
    load();
    const timer = setInterval(load, LIVE_REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onNowEnabled, profile, revision]);

  const current =
    core?.profile === profile && core.scopeKey === scopeKey ? core : undefined;
  const additional =
    extra?.profile === profile && extra.scopeKey === scopeKey
      ? extra.rows
      : undefined;
  const extrasPending = Boolean(
    profile &&
      (!scopeReady ||
        !additional ||
        (onNowEnabled && live?.profile !== profile)),
  );
  const programs =
    onNowEnabled && live?.profile === profile ? live.programs : EMPTY_PROGRAMS;
  const rows = useMemo(
    () =>
      buildHomeRows(
        settings,
        {...current?.items, onNow: programs.map(mediaForProgram)},
        additional ?? [],
        {libraries, hiddenIds},
      ),
    // buildHomeRows translates built-in row titles; hiddenKey stands in for
    // hiddenIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      additional,
      current?.items,
      libraries,
      hiddenKey,
      locale,
      programs,
      settings,
    ],
  );
  const error =
    current?.failures && rows.length === 0
      ? t('home.loadRowFailed', {title: t('home.home')})
      : null;
  return {
    rows,
    programs,
    nextUpIds: current?.nextUpIds ?? EMPTY_IDS,
    /** The hero's titles: null until decided, [] for no hero. */
    heroItems: !profile ? [] : heroShown?.items ?? null,
    heroEntry: heroShown,
    isLoading: Boolean(
      profile && (!current || current.pending > 0 || extrasPending),
    ),
    error,
    retry,
  };
};
