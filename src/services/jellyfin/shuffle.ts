import type {GetItemsOptions, JellyfinItemsPage} from './types';
import {buildUrl, getAuthHeaders, getJson, normalizeServerUrl} from './http';

/** The grid filters a shuffle carries over; never the search or the sort. */
export type ShuffleFilters = Pick<
  GetItemsOptions,
  | 'filters'
  | 'genreIds'
  | 'years'
  | 'officialRatings'
  | 'is4K'
  | 'isHD'
  | 'hasSubtitles'
>;

export interface ShuffleQuery extends ShuffleFilters {
  /** Comma-separated item types: Movie, Episode, MusicVideo, Video, Series. */
  includeItemTypes: string;
}

export interface ShuffleIdsOptions extends ShuffleQuery {
  limit: number;
  startIndex?: number;
  /** The server's random order; otherwise by name, for reading through. */
  random: boolean;
}

/**
 * Ids of a library's titles for a shuffle, a page at a time. Only the fields
 * dedupe reads, and an episode's show, come back -- no pictures, no watched state -- so a page of
 * hundreds stays a few kilobytes. Missing (virtual) episodes are left out.
 */
export const getShuffleIds = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  parentId: string | undefined,
  options: ShuffleIdsOptions,
): Promise<JellyfinItemsPage> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const response = await getJson<{
    TotalRecordCount?: number;
    Items?: Array<{
      Id?: string;
      Name?: string;
      Type?: string;
      ProductionYear?: number;
      LocationType?: string;
      ProviderIds?: Record<string, string>;
      SeriesId?: string;
    }>;
  }>(
    buildUrl(baseUrl, `/Users/${userId}/Items`, {
      ParentId: parentId,
      Recursive: true,
      CollapseBoxSetItems: false,
      IncludeItemTypes: options.includeItemTypes,
      IsMissing: false,
      Fields: 'ProviderIds',
      EnableImages: false,
      EnableUserData: false,
      Filters: options.filters?.join(','),
      Is4K: options.is4K ? true : undefined,
      IsHD: options.isHD ? true : undefined,
      HasSubtitles: options.hasSubtitles ? true : undefined,
      Years: options.years?.length ? options.years.join(',') : undefined,
      OfficialRatings: options.officialRatings?.length
        ? options.officialRatings.join('|')
        : undefined,
      GenreIds: options.genreIds?.length
        ? options.genreIds.join('|')
        : undefined,
      SortBy: options.random ? 'Random' : 'SortName',
      StartIndex: options.startIndex,
      Limit: options.limit,
    }),
    {headers: getAuthHeaders(accessToken)},
  );
  const items = (response.Items ?? []).flatMap((item) =>
    item.Id
      ? [
          {
            id: item.Id,
            name: item.Name ?? '',
            type: item.Type ?? '',
            productionYear: item.ProductionYear,
            locationType: item.LocationType,
            providerIds: item.ProviderIds,
            seriesId: item.SeriesId,
          },
        ]
      : [],
  );
  return {items, totalRecordCount: response.TotalRecordCount ?? items.length};
};
