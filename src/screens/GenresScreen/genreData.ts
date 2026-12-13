import {
  getItems,
  getVideoGenres,
  type JellyfinMediaItem,
} from '../../services/jellyfin';
import {
  acrossLibraries,
  genresAcrossLibraries,
  type MergedGenre,
} from '../../services/jellyfin/libraryScope';
import type {ServerProfile} from '../../services/storage';
import type {LibraryFilters, LibraryScope} from '../LibraryScreen/libraryQuery';

/** A tile on the Genres page: the genre and the picture drawn on it. */
export interface GenreTileModel extends MergedGenre {
  pictureUrl?: string;
}

/** Top-rated titles asked for once, to find most genres a picture. */
export const GENRE_SAMPLE_SIZE = 100;
/** Genres the sample left without a picture that are asked about one by one. */
export const GENRE_FILL_IN_LIMIT = 24;
/** How many of those asks are in flight at once. */
const FILL_IN_BATCH = 6;

const VIDEO_TYPES = 'Movie,Series';

/** A genre's grid: movies and shows from every visible library. */
export const genreScope = (name: string): LibraryScope => ({
  kind: 'all',
  itemTypes: ['Movie', 'Series'],
  title: name,
  genre: true,
});

/**
 * What a tile opens: the ordinary library grid, filtered to the genre by
 * the library's own genre filter.
 */
export const genreLibraryEntry = (
  genre: MergedGenre,
): {library: LibraryScope; initialFilters: Partial<LibraryFilters>} => ({
  library: genreScope(genre.name),
  initialFilters: {genreIds: genre.ids},
});

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * A backdrop for each genre from titles already in hand, best first. A title
 * pictures one genre where another title can picture the next, so the page
 * is not one film over and over.
 */
export const pictureFromSample = (
  genres: Array<{name: string}>,
  sample: JellyfinMediaItem[],
): Map<string, string> => {
  const pictures = new Map<string, string>();
  const used = new Set<string>();
  for (const genre of genres) {
    const key = nameKey(genre.name);
    const matches = sample.filter(
      (item) =>
        item.backdropUrl &&
        (item.genres ?? []).some((name) => nameKey(name) === key),
    );
    const pick = matches.find((item) => !used.has(item.id)) ?? matches[0];
    if (pick?.backdropUrl) {
      pictures.set(key, pick.backdropUrl);
      used.add(pick.id);
    }
  }
  return pictures;
};

/**
 * The genres of the visible movie and show libraries, each with a picture:
 * the genre's own backdrop, else one from a title in the sample, else one
 * from a title asked for by genre (for at most GENRE_FILL_IN_LIMIT genres).
 *
 * Requests: one genre list and one sample per library asked (one each when
 * nothing is hidden), plus the bounded asks by genre. `onTiles` hears the
 * list as soon as it is known, before the pictures, and again as each round
 * of pictures arrives, so tiles draw at once and fill in.
 */
export const loadGenreTiles = async (
  serverProfile: ServerProfile,
  parentIds: string[] | null,
  onTiles?: (tiles: GenreTileModel[]) => void,
): Promise<GenreTileModel[]> => {
  const {serverUrl, accessToken, userId} = serverProfile;
  const genres = await genresAcrossLibraries(parentIds, (parentId) =>
    getVideoGenres(serverUrl, accessToken, userId, parentId),
  );
  let tiles: GenreTileModel[] = genres.map((genre) => ({
    ...genre,
    pictureUrl: genre.backdropUrl,
  }));
  onTiles?.(tiles);
  if (tiles.every((tile) => tile.pictureUrl)) {
    return tiles;
  }

  const sample = await acrossLibraries(parentIds, (parentId) =>
    getItems(serverUrl, accessToken, parentId ?? '', userId, {
      includeItemTypes: VIDEO_TYPES,
      recursive: true,
      sortBy: 'rating',
      sortDescending: true,
      limit: GENRE_SAMPLE_SIZE,
    }),
  ).catch(() => [] as JellyfinMediaItem[]);
  const sampled = pictureFromSample(
    tiles.filter((tile) => !tile.pictureUrl),
    sample,
  );
  tiles = tiles.map((tile) =>
    tile.pictureUrl
      ? tile
      : {...tile, pictureUrl: sampled.get(nameKey(tile.name))},
  );
  if (sampled.size > 0) {
    onTiles?.(tiles);
  }

  const missing = tiles
    .filter((tile) => !tile.pictureUrl)
    .slice(0, GENRE_FILL_IN_LIMIT);
  for (let start = 0; start < missing.length; start += FILL_IN_BATCH) {
    const batch = missing.slice(start, start + FILL_IN_BATCH);
    const settled = await Promise.allSettled(
      batch.map((tile) =>
        // One library that has the genre: never a hidden one, since only
        // visible ones were asked for genres.
        getItems(serverUrl, accessToken, tile.parentIds[0] ?? '', userId, {
          genreIds: tile.ids,
          includeItemTypes: VIDEO_TYPES,
          recursive: true,
          sortBy: 'rating',
          sortDescending: true,
          limit: 3,
        }),
      ),
    );
    const found = new Map<string, string>();
    settled.forEach((result, index) => {
      const url =
        result.status === 'fulfilled'
          ? result.value.find((item) => item.backdropUrl)?.backdropUrl
          : undefined;
      if (url) {
        found.set(batch[index].name, url);
      }
    });
    if (found.size > 0) {
      tiles = tiles.map((tile) =>
        tile.pictureUrl ? tile : {...tile, pictureUrl: found.get(tile.name)},
      );
      onTiles?.(tiles);
    }
  }
  return tiles;
};

/**
 * The Genres page as it was last left, per server, viewer and set of
 * libraries: its tiles, asked for once a session, and the tile that had
 * focus, so Back from a genre's grid lands on it again.
 */
export interface GenreSession {
  tiles?: GenreTileModel[];
  focusedName?: string;
}

export const genreSessions = new Map<string, GenreSession>();

/**
 * Enough for every set of libraries a viewer moves between, and a bound in
 * case they change hidden libraries often: each new set is a new key.
 */
export const GENRE_SESSION_LIMIT = 6;

/**
 * The remembered page for a key, made if new. The one used is moved to the
 * newest place, so past the limit the least recently used goes first.
 */
export const takeGenreSession = (key: string): GenreSession => {
  const session = genreSessions.get(key) ?? {};
  genreSessions.delete(key);
  genreSessions.set(key, session);
  while (genreSessions.size > GENRE_SESSION_LIMIT) {
    const oldest = genreSessions.keys().next();
    if (oldest.done) {
      break;
    }
    genreSessions.delete(oldest.value);
  }
  return session;
};

export const genreSessionKey = (
  serverProfile: ServerProfile,
  parentIds: string[] | null,
) =>
  `${serverProfile.serverUrl}|${serverProfile.userId}|${
    parentIds === null ? '*' : parentIds.join(',')
  }`;

export const resetGenreSessions = () => genreSessions.clear();
