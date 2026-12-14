import type {
  JellyfinLibrary,
  JellyfinSortBy,
  GetItemsOptions,
  JellyfinGenre,
  JellyfinGenreSummary,
  JellyfinItemsPage,
  JellyfinMediaItem,
  JellyfinMediaSource,
  JellyfinMediaSegment,
  JellyfinPerson,
} from './types';
import {
  normalizeServerUrl,
  getJson,
  buildUrl,
  getAuthHeaders,
  ServerResponseError,
  tokenQuery,
} from './http';
import {imagePixels} from './imageSize';
import {mapItem, getItemCollection, itemFields} from './shared';

export const CHILD_ITEMS_RETRY_MS = 1200;

/** Maximum automatic re-requests before a screen offers a manual Retry. */
export const CHILD_ITEMS_MAX_RETRIES = 2;

/**
 * True when a series' season list looks like the server has not finished
 * building it. Some servers materialise a season/episode tree during the
 * first browse, so the honest answer to "no seasons yet" is to ask again
 * rather than to show a dead end.
 */
export const isIncompleteSeasonList = (
  seasons: Array<{childCount?: number | null}>,
) =>
  seasons.length === 0 ||
  (seasons.length === 1 &&
    (seasons[0].childCount === 0 || seasons[0].childCount === null));

/**
 * What a library grid needs to draw its cards and fill the first pass of the
 * info panel. The fields left out are the ones that make a whole-library
 * request expensive:
 *
 *   People        the server joins cast and crew per item; measured at 2.5s
 *                 of a 2.7s 90-movie request, and 93% of the wait
 *   MediaSources  cheap on the server, but 0.8MB of the 2MB the device then
 *   MediaStreams  has to pull over wifi and parse -- another 0.7MB
 *   Chapters      0.2MB, and a grid card never shows one
 *
 * None of them are per-card data: they belong to whichever single item has
 * focus, so `getItemDetails` fetches them one at a time instead. The same
 * split exists in jellyfin-androidtv (ItemRepository.browseFields) and
 * jellyfin-web, whose grid requests carry little more than the aspect ratio.
 */
export const browseItemFields =
  'Overview,Genres,RecursiveItemCount,ChildCount,PrimaryImageAspectRatio,Tags,DateCreated';

export const getLibraries = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
): Promise<JellyfinLibrary[]> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  // /Library/MediaFolders requires admin; per-user views honor library access.
  const response = await getJson<{
    Items?: Array<{
      Id?: string;
      Name?: string;
      CollectionType?: string;
      Type?: string;
    }>;
  }>(buildUrl(baseUrl, '/UserViews', {userId}), {
    headers: getAuthHeaders(accessToken),
  });

  return (response.Items ?? [])
    .filter((library) => library.CollectionType !== 'playlists')
    .map((library) => ({
      id: library.Id ?? library.Name ?? '',
      imageUrl: library.Id
        ? buildUrl(baseUrl, `/Items/${library.Id}/Images/Primary`, {
            fillWidth: 520,
            quality: 90,
            ...tokenQuery(accessToken),
          })
        : undefined,
      name: library.Name ?? 'Library',
      type: library.CollectionType ?? library.Type,
    }));
};

const sortByMap: Record<JellyfinSortBy, string> = {
  dateAdded: 'DateCreated',
  name: 'SortName',
  rating: 'CommunityRating',
  releaseDate: 'PremiereDate',
  random: 'Random',
};

export const getItems = async (
  serverUrl: string,
  accessToken: string,
  libraryId: string,
  userId?: string,
  options: GetItemsOptions = {},
): Promise<JellyfinMediaItem[]> =>
  (await getItemsPage(serverUrl, accessToken, libraryId, userId, options))
    .items;

/**
 * One page of a library plus the size of the whole thing. The library grid
 * pages through big collections instead of parsing them in one response:
 * a multi-thousand-title library with overviews is megabytes of JSON, and
 * parsing it blocked the JS thread long enough to be killed as an ANR.
 */
export const getItemsPage = async (
  serverUrl: string,
  accessToken: string,
  libraryId: string,
  userId?: string,
  options: GetItemsOptions = {},
): Promise<JellyfinItemsPage> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const itemsPath = userId ? `/Users/${userId}/Items` : '/Items';
  const response = await getJson<{
    TotalRecordCount?: number;
    Items?: Array<{
      Id?: string;
      Name?: string;
      Type?: string;
      MediaType?: string;
      ProductionYear?: number;
      ImageTags?: {Banner?: string; Primary?: string; Thumb?: string};
      BackdropImageTags?: string[];
      ChildCount?: number;
      IsFolder?: boolean;
      LocationType?: string;
      MediaSources?: JellyfinMediaSource[];
      RunTimeTicks?: number;
      UserData?: {PlaybackPositionTicks?: number};
      Overview?: string;
      Genres?: string[];
      People?: Array<{
        Id?: string;
        Name?: string;
        Role?: string;
        Type?: string;
      }>;
      CommunityRating?: number;
      CriticRating?: number;
      OfficialRating?: string;
      ParentId?: string;
      IndexNumber?: number;
      ParentIndexNumber?: number;
      RecursiveItemCount?: number;
      SeriesId?: string;
      SeriesName?: string;
    }>;
  }>(
    buildUrl(baseUrl, itemsPath, {
      ParentId: libraryId,
      Recursive: options.recursive ?? true,
      // A list of movies shows the movies: the account's "group movies into
      // collections" setting otherwise swaps them for their collections.
      CollapseBoxSetItems: false,
      IncludeItemTypes:
        options.includeItemTypes === null
          ? undefined
          : options.includeItemTypes ?? 'Movie,Series,Episode,Video',
      Fields: browseItemFields,
      ImageTypeLimit: 1,
      EnableImageTypes: `${options.imageType ?? 'Primary'},Backdrop`,
      Filters: options.filters?.join(','),
      // Off means "no filter", not "not 4K". Is4K=false asks the server to
      // leave 4K out, and a real server answered it with an empty library.
      Is4K: options.is4K ? true : undefined,
      NameLessThan: options.nameLessThan,
      IsHD: options.isHD ? true : undefined,
      HasSubtitles: options.hasSubtitles ? true : undefined,
      Years: options.years?.length ? options.years.join(',') : undefined,
      OfficialRatings: options.officialRatings?.length
        ? options.officialRatings.join('|')
        : undefined,
      GenreIds: options.genreIds?.length
        ? options.genreIds.join('|')
        : undefined,
      SearchTerm: options.searchTerm || undefined,
      SortBy: sortByMap[options.sortBy ?? 'name'],
      SortOrder: options.sortDescending ? 'Descending' : 'Ascending',
      StartIndex: options.startIndex,
      Limit: options.limit,
    }),
    {
      headers: getAuthHeaders(accessToken),
      signal: options.signal,
    },
  );

  const items = (response.Items ?? []).map((item) =>
    mapItem(baseUrl, accessToken, item, options.imageType ?? 'Primary'),
  );
  return {
    items,
    totalRecordCount: Math.max(
      response.TotalRecordCount ?? 0,
      (options.startIndex ?? 0) + items.length,
    ),
  };
};

/**
 * The genres found in one library, for the grid's genre filter. Asked for by
 * the same item types the grid shows, so a TV library lists the genres of its
 * series rather than of every episode, and only genres that would match
 * something are offered.
 */
export const getLibraryGenres = async (
  serverUrl: string,
  accessToken: string,
  libraryId: string,
  userId: string,
  includeItemTypes?: string | null,
): Promise<JellyfinGenre[]> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const response = await getJson<{
    Items?: Array<{Id?: string; Name?: string}>;
  }>(
    buildUrl(baseUrl, '/Genres', {
      ParentId: libraryId,
      UserId: userId,
      IncludeItemTypes: includeItemTypes ?? undefined,
      Recursive: true,
      SortBy: 'SortName',
      EnableImages: false,
    }),
    {headers: getAuthHeaders(accessToken)},
  );

  return (response.Items ?? []).flatMap((genre) =>
    genre.Id && genre.Name ? [{id: genre.Id, name: genre.Name}] : [],
  );
};

/**
 * The movie and show genres under one library, or under every library when
 * no parent is given. Asked across every library, each comes with how many
 * titles it holds (MovieCount plus SeriesCount; ChildCount on servers that
 * only fill that). Under one library it comes without: the server counts a
 * genre over every library the viewer has, hidden ones included, whatever
 * the parent, so a count there would be wrong and say what is hidden. The
 * genre's own backdrop comes with it when the server has one.
 */
export const getVideoGenres = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  parentId?: string,
): Promise<JellyfinGenreSummary[]> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const response = await getJson<{
    Items?: Array<{
      Id?: string;
      Name?: string;
      MovieCount?: number;
      SeriesCount?: number;
      ChildCount?: number;
      BackdropImageTags?: string[];
    }>;
  }>(
    buildUrl(baseUrl, '/Genres', {
      ParentId: parentId,
      UserId: userId,
      IncludeItemTypes: 'Movie,Series',
      Recursive: true,
      Fields: parentId === undefined ? 'ItemCounts' : undefined,
      SortBy: 'SortName',
      ImageTypeLimit: 1,
      EnableImageTypes: 'Backdrop',
    }),
    {headers: getAuthHeaders(accessToken)},
  );

  return (response.Items ?? []).flatMap((genre) => {
    if (!genre.Id || !genre.Name) {
      return [];
    }
    const split =
      genre.MovieCount !== undefined || genre.SeriesCount !== undefined;
    const counted = parentId === undefined;
    const tag = genre.BackdropImageTags?.[0];
    return [
      {
        id: genre.Id,
        name: genre.Name,
        count: !counted
          ? undefined
          : split
          ? (genre.MovieCount ?? 0) + (genre.SeriesCount ?? 0)
          : genre.ChildCount,
        backdropUrl: tag
          ? buildUrl(baseUrl, `/Items/${genre.Id}/Images/Backdrop/0`, {
              fillWidth: 1280,
              quality: 85,
              tag,
              ...tokenQuery(accessToken),
            })
          : undefined,
      },
    ];
  });
};

/**
 * The ratings and decades a library has items for, for the filter panel.
 * Decades come newest first; ratings stay in the server's order.
 */
export const getLibraryFilterValues = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  parentId?: string,
  includeItemTypes?: string | null,
): Promise<{ratings: string[]; decades: number[]}> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const response = await getJson<{
    Years?: number[];
    OfficialRatings?: string[];
  }>(
    buildUrl(baseUrl, '/Items/Filters', {
      ParentId: parentId,
      UserId: userId,
      IncludeItemTypes: includeItemTypes ?? undefined,
      Recursive: true,
    }),
    {headers: getAuthHeaders(accessToken)},
  );

  const decades = Array.from(
    new Set((response.Years ?? []).map((year) => Math.floor(year / 10) * 10)),
  ).sort((a, b) => b - a);
  return {ratings: response.OfficialRatings ?? [], decades};
};

/**
 * The item's credits segments. Servers before 10.10 have no such endpoint
 * and answer 404, which simply means the server knows of no credits.
 */
export const getMediaSegments = async (
  serverUrl: string,
  accessToken: string,
  itemId: string,
): Promise<JellyfinMediaSegment[]> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  let response: {
    Items?: Array<{
      EndTicks?: number;
      Id?: string;
      StartTicks?: number;
      Type?: string;
    }>;
  };

  try {
    response = await getJson(
      buildUrl(baseUrl, `/MediaSegments/${itemId}`, {
        IncludeSegmentTypes: 'Outro',
      }),
      {headers: getAuthHeaders(accessToken)},
    );
  } catch (error) {
    if (error instanceof ServerResponseError && error.status === 404) {
      return [];
    }
    throw error;
  }

  return (response?.Items ?? []).flatMap((segment) =>
    typeof segment.StartTicks === 'number' &&
    typeof segment.EndTicks === 'number' &&
    segment.EndTicks > segment.StartTicks
      ? [
          {
            endTicks: segment.EndTicks,
            id: segment.Id,
            startTicks: segment.StartTicks,
            type: segment.Type ?? '',
          },
        ]
      : [],
  );
};

/** The person page's headshot is drawn 114 dp square (PersonHeader). */
const HEADSHOT = imagePixels(114);

export const getPerson = async (
  serverUrl: string,
  accessToken: string,
  personId: string,
  personName?: string,
): Promise<JellyfinPerson> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const personKey = personName || personId;
  const person = await getJson<{
    EndDate?: string;
    Id?: string;
    ImageTags?: {Primary?: string};
    Name?: string;
    Overview?: string;
    PremiereDate?: string;
    ProductionLocations?: string[];
    UserData?: {IsFavorite?: boolean};
  }>(
    buildUrl(baseUrl, `/Persons/${personKey}`, {
      Fields: 'ProductionLocations,EndDate,ImageTags',
    }),
    {headers: getAuthHeaders(accessToken)},
  );
  const resolvedId = person.Id ?? personId;
  const hasImage = Boolean(person.ImageTags?.Primary);

  return {
    birthDate: person.PremiereDate,
    birthPlace: person.ProductionLocations?.[0],
    deathDate: person.EndDate,
    hasImage,
    id: resolvedId,
    imageUrl: hasImage
      ? buildUrl(baseUrl, `/Items/${resolvedId}/Images/Primary`, {
          fillWidth: HEADSHOT,
          fillHeight: HEADSHOT,
          quality: 90,
          ...tokenQuery(accessToken),
        })
      : undefined,
    isFavorite: person.UserData?.IsFavorite,
    name: person.Name ?? personName ?? 'Unknown',
    overview: person.Overview,
  };
};

export const refreshPerson = async (
  serverUrl: string,
  accessToken: string,
  personId: string,
) => {
  const baseUrl = normalizeServerUrl(serverUrl);
  await getJson(
    buildUrl(baseUrl, `/Items/${personId}/Refresh`, {
      MetadataRefreshMode: 'FullRefresh',
      ImageRefreshMode: 'FullRefresh',
      ReplaceAllMetadata: false,
    }),
    {method: 'POST', headers: getAuthHeaders(accessToken)},
  );
};

export const getItemsByPerson = (
  serverUrl: string,
  accessToken: string,
  userId: string,
  personId: string,
  parentId?: string,
) =>
  getItemCollection(serverUrl, accessToken, `/Users/${userId}/Items`, {
    ParentId: parentId,
    PersonIds: personId,
    Recursive: true,
    IncludeItemTypes: 'Movie,Series,Episode',
    Fields: itemFields,
    ImageTypeLimit: 1,
    EnableImageTypes: 'Primary,Backdrop',
    Limit: 80,
  });

export const searchItems = (
  serverUrl: string,
  accessToken: string,
  userId: string,
  searchTerm: string,
  parentId?: string,
) =>
  getItemCollection(serverUrl, accessToken, `/Users/${userId}/Items`, {
    ParentId: parentId,
    SearchTerm: searchTerm,
    Recursive: true,
    IncludeItemTypes: 'Movie,Series,Episode,Video,MusicVideo,Trailer',
    Fields: itemFields,
    ImageTypeLimit: 1,
    EnableImageTypes: 'Primary,Backdrop',
    Limit: 60,
  });

export const getItemDetails = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  itemId: string,
) => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const item = await getJson<Parameters<typeof mapItem>[2]>(
    buildUrl(baseUrl, `/Users/${userId}/Items/${itemId}`, {
      Fields: itemFields,
    }),
    {
      headers: getAuthHeaders(accessToken),
    },
  );

  return mapItem(baseUrl, accessToken, item);
};
