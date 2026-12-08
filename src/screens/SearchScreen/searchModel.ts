import type {JellyfinMediaItem, JellyfinPerson} from '../../services/jellyfin';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';

export const SEARCH_DEBOUNCE_MS = 250;
export type SearchCategory =
  | 'movies'
  | 'shows'
  | 'episodes'
  | 'people'
  | 'channels'
  | 'other';
export interface SearchResults {
  term: string;
  rows: Array<{category: SearchCategory; items: unknown[]}>;
}

export const groupResults = (
  term: string,
  items: JellyfinMediaItem[],
  people: JellyfinPerson[],
  channels: LiveTvChannel[],
): SearchResults => {
  const categories: Array<[SearchCategory, unknown[]]> = [
    ['movies', items.filter((item) => item.type.toLowerCase() === 'movie')],
    ['shows', items.filter((item) => item.type.toLowerCase() === 'series')],
    ['episodes', items.filter((item) => item.type.toLowerCase() === 'episode')],
    ['people', people],
    ['channels', channels],
    [
      'other',
      items.filter(
        (item) =>
          !['movie', 'series', 'episode'].includes(item.type.toLowerCase()),
      ),
    ],
  ];
  return {
    term,
    rows: categories
      .filter(([, values]) => values.length)
      .map(([category, values]) => ({category, items: values})),
  };
};

export const combineSearch = (
  settled: PromiseSettledResult<unknown>[],
): SearchResults => {
  const [media, people, channels] = settled;
  // A failed channel call stays silent (servers without Live TV), but when
  // the server answers neither media nor people, say so instead of showing
  // an empty result.
  if (media?.status === 'rejected' && people?.status === 'rejected') {
    throw media.reason;
  }
  return groupResults(
    '',
    media?.status === 'fulfilled' ? (media.value as JellyfinMediaItem[]) : [],
    people?.status === 'fulfilled' ? (people.value as JellyfinPerson[]) : [],
    channels?.status === 'fulfilled' ? (channels.value as LiveTvChannel[]) : [],
  );
};

export const createSearchRunner = (
  fetchAll: (term: string) => Promise<SearchResults>,
) => {
  let latest = 0;
  return {
    async run(term: string): Promise<SearchResults | 'stale'> {
      const id = ++latest;
      const results = await fetchAll(term);
      return id === latest ? results : 'stale';
    },
  };
};

export const CHARACTER_KEYS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  ...'0123456789',
  'space',
  'backspace',
  'clear',
  'keyboard',
];
export const applyKey = (query: string, key: string): string => {
  if (key === 'backspace') return query.slice(0, -1);
  if (key === 'clear') return '';
  if (key === 'space') return `${query} `;
  if (key === 'keyboard') return query;
  return CHARACTER_KEYS.includes(key.toUpperCase()) && key.length === 1
    ? query + key.toUpperCase()
    : query;
};
