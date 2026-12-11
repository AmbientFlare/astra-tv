import {useCallback, useEffect, useMemo, useState} from 'react';
import {t} from '../../i18n';
import {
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
) => {
  // With libraries hidden, nothing loads until the library list is known:
  // an unscoped request would show the hidden ones' titles for a moment.
  const scopeReady = hiddenIds.length === 0 || librariesReady;
  const hiddenKey = hiddenIds.join(',');
  const scope = useMemo(
    () => ({
      all: scopeParentIds(libraries, hiddenIds),
      movies: scopeParentIds(libraries, hiddenIds, ['movies', '']),
      shows: scopeParentIds(libraries, hiddenIds, ['tvshows', '']),
      music: scopeParentIds(libraries, hiddenIds, ['music']),
      visible: visibleLibraries(libraries, hiddenIds),
    }),
    // hiddenKey stands in for the array, which may be rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [libraries, hiddenKey],
  );
  // Albums are asked for only while a music library is there to show.
  const hasMusic = scope.visible.some(
    ({type}) => type?.toLowerCase() === 'music',
  );
  const scopeKey = JSON.stringify([
    scope.all,
    scope.movies,
    scope.shows,
    scope.music,
    hasMusic,
  ]);
  // The hero waits for the library list: it picks only from visible movie
  // and show libraries.
  const heroKey = JSON.stringify(
    heroLibraries(libraries, hiddenIds).map(({id}) => id),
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
      loadHeroCandidates(profile, libraries, hiddenIds),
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
    // heroKey covers the libraries and hidden ids the hero picks from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, heroKey, librariesReady, revision]);
  const heroShown =
    hero && hero === peekHeroEntry(profile, heroKey) ? hero : undefined;

  const retry = useCallback(() => setRevision((value) => value + 1), []);
  const [core, setCore] = useState<{
    profile: ServerProfile;
    items: HomeItems;
    nextUpIds?: ReadonlySet<string>;
    rowOneReady: boolean;
    pending: number;
    failures: number;
  }>();
  const [extra, setExtra] = useState<{
    profile: ServerProfile;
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
    setCore({
      profile,
      items: {},
      rowOneReady: !loadRowOne,
      pending: loads.length + Number(loadRowOne),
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
              rowOneReady: current.rowOneReady || id === 'continue',
              pending: current.pending - 1,
              failures: current.failures + Number(failed),
            }
          : current,
      );
    };
    if (loadRowOne) {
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
        store(
          'continue',
          mergeRowOne(resumed, next),
          resume.status === 'rejected' && nextUp.status === 'rejected',
          new Set(next.filter(({id}) => !resumedIds.has(id)).map(({id}) => id)),
        );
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
    if (!profile || !scopeReady) {
      return;
    }
    let active = true;
    const {serverUrl, accessToken, userId} = profile;
    const hidden = new Set(
      settings.filter(({visible}) => !visible).map(({id}) => id),
    );
    const generated = selectExtraLibraryRows(scope.visible).flatMap(
      ({libraryId, title}) => {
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
      },
    );
    const pins = settings.flatMap(({id, visible}) => {
      if (!visible || !id.startsWith('pin:')) {
        return [];
      }
      const itemId = id.slice(4);
      if (hiddenIds.includes(itemId)) {
        return [];
      }
      return [
        Promise.all([
          getItemDetails(serverUrl, accessToken, userId, itemId),
          getItems(serverUrl, accessToken, itemId, userId, {
            limit: 24,
            recursive: false,
            includeItemTypes: null,
          }),
        ]).then(
          ([pin, items]): HomeRowModel => ({
            id,
            title: pin.name,
            shape: 'poster',
            items,
          }),
        ),
      ];
    });
    Promise.allSettled([
      ...generated.map(
        async ({id, title, load}): Promise<HomeRowModel> => ({
          id,
          title,
          shape: 'poster',
          items: await load(),
        }),
      ),
      ...pins,
    ]).then((results) => {
      if (active) {
        setExtra({
          profile,
          rows: results.flatMap((result) =>
            result.status === 'fulfilled' ? [result.value] : [],
          ),
        });
      }
    });
    return () => {
      active = false;
    };
    // selectExtraLibraryRows uses the active locale for its labels;
    // scope.visible covers libraries and the hidden ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope.visible, locale, profile, revision, settings, scopeReady]);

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

  const current = core?.profile === profile ? core : undefined;
  const additional = extra?.profile === profile ? extra.rows : undefined;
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
  // Rows 1-2 are ready once the first two non-empty rows, in the order the
  // user set, have arrived with nothing still loading above them; or once
  // every row has settled, when there are fewer than two.
  let rowsReady = !profile;
  if (profile && scopeReady) {
    let shown = 0;
    let allSettled = Boolean(additional);
    for (const {id, visible} of settings) {
      if (!visible) {
        continue;
      }
      const settled =
        id === 'onNow'
          ? !onNowEnabled || live?.profile === profile
          : id.startsWith('lib:') || id.startsWith('pin:')
          ? Boolean(additional)
          : id === 'latestMusic' && !hasMusic
          ? true
          : id === 'continue'
          ? Boolean(current?.rowOneReady)
          : Boolean(current && id in current.items);
      if (!settled) {
        allSettled = false;
        break;
      }
      if (rows.some((row) => row.id === id && row.items.length > 0)) {
        shown += 1;
      }
      if (shown >= 2) {
        break;
      }
    }
    rowsReady = shown >= 2 || allSettled;
  }
  const error =
    current?.failures && rows.length === 0
      ? t('home.loadRowFailed', {title: t('home.home')})
      : null;
  return {
    rows,
    programs,
    nextUpIds: current?.nextUpIds ?? EMPTY_IDS,
    launchReady:
      !profile ||
      Boolean(
        current?.rowOneReady &&
          (rows.length || (current.pending === 0 && !extrasPending)),
      ),
    rowsReady,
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
