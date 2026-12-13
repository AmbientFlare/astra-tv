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
import {getOnNowPrograms, OnNowProgram} from '../../services/jellyfin/liveTv';
import type {
  HomeRowId,
  HomeRowSetting,
  ServerProfile,
} from '../../services/storage';
import {selectExtraLibraryRows} from './libraryRows';
import {mergeRowOne} from './rowOne';
import {buildHomeRows, HomeRowModel} from './rows';

type HomeItems = Partial<Record<HomeRowId, JellyfinMediaItem[]>>;

const EMPTY_IDS: ReadonlySet<string> = new Set();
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
) => {
  const [revision, setRevision] = useState(0);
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
    if (!profile) {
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
      {id: 'latestMovies', load: () => getLatestItems(...args, 'Movie')},
      {id: 'latestShows', load: () => getLatestItems(...args, 'Episode')},
      {
        id: 'favorites',
        load: () =>
          getItems(serverUrl, accessToken, '', userId, {
            filters: ['IsFavorite'],
            limit: 24,
            includeItemTypes: 'Movie,Series,Episode',
          }),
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
      Promise.allSettled([getResumeItems(...args), getNextUp(...args)]).then(
        ([resume, nextUp]) => {
          const resumed = recover(resume, []);
          const next = recover(nextUp, []);
          const resumedIds = new Set(resumed.map(({id}) => id));
          store(
            'continue',
            mergeRowOne(resumed, next),
            resume.status === 'rejected' && nextUp.status === 'rejected',
            new Set(
              next.filter(({id}) => !resumedIds.has(id)).map(({id}) => id),
            ),
          );
        },
      );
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
  }, [profile, revision, settings]);

  useEffect(() => {
    if (!profile) {
      return;
    }
    let active = true;
    const {serverUrl, accessToken, userId} = profile;
    const hidden = new Set(
      settings.filter(({visible}) => !visible).map(({id}) => id),
    );
    const generated = selectExtraLibraryRows(libraries).flatMap(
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
    // selectExtraLibraryRows uses the active locale for its labels.
  }, [libraries, locale, profile, revision, settings]);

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
    profile && (!additional || (onNowEnabled && live?.profile !== profile)),
  );
  const programs =
    onNowEnabled && live?.profile === profile ? live.programs : EMPTY_PROGRAMS;
  const rows = useMemo(
    () =>
      buildHomeRows(
        settings,
        {...current?.items, onNow: programs.map(mediaForProgram)},
        additional ?? [],
      ),
    // buildHomeRows translates built-in row titles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [additional, current?.items, locale, programs, settings],
  );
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
    isLoading: Boolean(
      profile && (!current || current.pending > 0 || extrasPending),
    ),
    error,
    retry,
  };
};
