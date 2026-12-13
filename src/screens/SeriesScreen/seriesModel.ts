import {endsAt} from '../../components/detail/infoLine';
import type {CastPerson} from '../../components/detail/CastRow';
import {getLocaleTag, t, tn} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {formatRuntimeShort} from '../../utils/duration';

const MAX_CAST = 20;

export type SeasonBadge = {kind: 'count'; count: number} | {kind: 'done'};

/** A season's corner badge: a check when watched, else the unwatched count. */
export const seasonBadge = (
  season: Pick<JellyfinMediaItem, 'isPlayed' | 'unplayedItemCount'>,
): SeasonBadge | null => {
  if (season.isPlayed) {
    return {kind: 'done'};
  }
  const count = season.unplayedItemCount ?? 0;
  return count > 0 ? {kind: 'count', count} : null;
};

const yearOf = (date?: string): number | undefined => {
  const year = date ? new Date(date).getUTCFullYear() : NaN;
  return Number.isNaN(year) ? undefined : year;
};

const yearsText = (
  series: Pick<JellyfinMediaItem, 'productionYear' | 'status' | 'endDate'>,
): string | undefined => {
  const start = series.productionYear;
  if (!start) {
    return undefined;
  }
  if (series.status === 'Continuing') {
    return `${start}–`;
  }
  const end = yearOf(series.endDate);
  return end && end !== start ? `${start}–${end}` : String(start);
};

/** Years, season count and rating for a series' info line. */
export const seriesInfoParts = (
  series: Pick<
    JellyfinMediaItem,
    'productionYear' | 'status' | 'endDate' | 'officialRating'
  >,
  seasonCount: number,
): string[] =>
  [
    yearsText(series),
    seasonCount > 0
      ? tn('series.seasonCount', seasonCount, {n: seasonCount})
      : undefined,
    series.officialRating ?? undefined,
  ].filter((part): part is string => Boolean(part));

/** "SEASON 2 · EPISODE 6", or "SPECIAL" for season 0. */
export const episodeLabel = (
  ep: Pick<JellyfinMediaItem, 'parentIndexNumber' | 'indexNumber'>,
): string =>
  ep.parentIndexNumber === 0
    ? t('series.special')
    : t('series.episodeLabel', {
        season: ep.parentIndexNumber ?? '',
        episode: ep.indexNumber ?? '',
      });

const airDate = (date?: string): string | undefined => {
  const parsed = date ? new Date(date) : undefined;
  return parsed && !Number.isNaN(parsed.getTime())
    ? parsed.toLocaleDateString(getLocaleTag(), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : undefined;
};

/** Length, air date and ends-at for an episode's info line. */
export const episodeInfoParts = (
  ep: Pick<
    JellyfinMediaItem,
    'runTimeTicks' | 'resumePositionTicks' | 'premiereDate'
  >,
  now: Date,
): string[] => {
  const end = endsAt(ep, now);
  return [
    formatRuntimeShort(ep.runTimeTicks),
    airDate(ep.premiereDate),
    end ? t('detail.endsAt', {time: end}) : undefined,
  ].filter((part): part is string => Boolean(part));
};

const typeOf = (person: CastPerson) =>
  (person.type ?? person.Type ?? '').toLowerCase();
const nameOf = (person: CastPerson) => person.name ?? person.Name ?? '';
const idOf = (person: CastPerson) => person.id ?? person.Id;

/**
 * Who to show under an episode: its directors, writers and guest stars, then
 * the series regulars not already listed. Matched by id, else by name.
 */
export const castForEpisode = (
  ep: Pick<JellyfinMediaItem, 'people'>,
  series: Pick<JellyfinMediaItem, 'people'>,
): CastPerson[] => {
  const own = ep.people ?? [];
  const ofType = (list: CastPerson[], ...types: string[]) =>
    list.filter((person) => types.includes(typeOf(person)));
  const ordered = [
    ...ofType(own, 'director'),
    ...ofType(own, 'writer'),
    ...ofType(own, 'gueststar'),
    ...ofType(own, 'actor'),
    ...ofType(series.people ?? [], 'actor'),
  ];
  const ids = new Set<string>();
  const names = new Set<string>();
  const cast: CastPerson[] = [];
  for (const person of ordered) {
    const id = idOf(person);
    const name = nameOf(person);
    if ((id && ids.has(id)) || (!id && names.has(name))) {
      continue;
    }
    if (id) {
      ids.add(id);
    }
    names.add(name);
    cast.push(person);
  }
  return cast.slice(0, MAX_CAST);
};

export const pickRandom = <T>(list: T[], rand: () => number): T | undefined =>
  list.length
    ? list[Math.min(list.length - 1, Math.floor(rand() * list.length))]
    : undefined;

/** Fisher–Yates over a copy. */
export const shuffled = <T>(list: T[], rand: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
