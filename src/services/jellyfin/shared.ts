import {isPlausibleRuntime} from '../../utils/duration';
import type {JellyfinMediaItem} from './types';
import {
  buildUrl,
  normalizeServerUrl,
  getJson,
  getAuthHeaders,
  tokenQuery,
} from './http';
import {imagePixels} from './imageSize';

const resolveRuntime = (item: {
  RunTimeTicks?: number;
  MediaSources?: Array<{RunTimeTicks?: number}>;
}) => {
  if (isPlausibleRuntime(item.RunTimeTicks)) {
    return item.RunTimeTicks;
  }
  return (
    item.MediaSources?.find((source) => isPlausibleRuntime(source.RunTimeTicks))
      ?.RunTimeTicks ?? item.RunTimeTicks
  );
};

/**
 * Extra data to ask for alongside an item.
 *
 * Every entry must be a member of the server's ItemFields enum: the parameter
 * is bound as an enum array, so one unrecognised name rejects the whole
 * request rather than being ignored. Ratings, production year and user data
 * are plain item properties that come back on their own and must NOT be
 * listed here — asking for them by name is what breaks the request.
 */
/** Cast photos are drawn 52 dp round (CastRow). */
const CAST_PHOTO = imagePixels(52);

export const itemFields =
  'Overview,Genres,People,MediaSources,ProviderIds,RecursiveItemCount,ChildCount,MediaStreams,Chapters,PrimaryImageAspectRatio,RemoteTrailers,Tags,Taglines,DateCreated';

/**
 * An episode with no poster of its own (common for ones a plugin adds before
 * their artwork exists) borrows its series poster rather than showing blank.
 */
const cardImageUrl = (
  baseUrl: string,
  accessToken: string,
  item: {
    Id?: string;
    ImageTags?: {Banner?: string; Primary?: string; Thumb?: string};
    SeriesId?: string;
    SeriesPrimaryImageTag?: string;
  },
  imageType: 'Primary' | 'Thumb' | 'Banner',
) => {
  if (!item.Id) {
    return undefined;
  }

  const [id, tag] =
    imageType === 'Primary' &&
    !item.ImageTags?.Primary &&
    item.SeriesId &&
    item.SeriesPrimaryImageTag
      ? [item.SeriesId, item.SeriesPrimaryImageTag]
      : [item.Id, item.ImageTags?.[imageType]];

  return buildUrl(baseUrl, `/Items/${id}/Images/${imageType}`, {
    fillWidth: 360,
    quality: 90,
    tag,
    ...tokenQuery(accessToken),
  });
};

/** The item's clearlogo, or its series' for an episode. */
const logoUrl = (
  baseUrl: string,
  accessToken: string,
  item: {
    Id?: string;
    ImageTags?: {Logo?: string};
    ParentLogoImageTag?: string;
    ParentLogoItemId?: string;
  },
): string | undefined => {
  const [id, tag] = item.ImageTags?.Logo
    ? [item.Id, item.ImageTags.Logo]
    : [item.ParentLogoItemId, item.ParentLogoImageTag];
  return id && tag
    ? buildUrl(baseUrl, `/Items/${id}/Images/Logo`, {
        fillHeight: 144,
        quality: 90,
        tag,
        ...tokenQuery(accessToken),
      })
    : undefined;
};

export const mapItem = (
  baseUrl: string,
  accessToken: string,
  item: {
    Id?: string;
    Name?: string;
    Type?: string;
    MediaType?: string;
    MediaSources?: Array<{
      RunTimeTicks?: number;
      MediaStreams?: Array<{
        BitRate?: number;
        Channels?: number;
        Codec?: string;
        DisplayTitle?: string;
        Height?: number;
        Index?: number;
        IsDefault?: boolean;
        Language?: string;
        Profile?: string;
        Title?: string;
        Type?: string;
        VideoRangeType?: string;
        Width?: number;
      }>;
    }>;
    ProductionYear?: number;
    PremiereDate?: string;
    EndDate?: string;
    Status?: string;
    DateCreated?: string;
    ImageTags?: {
      Banner?: string;
      Logo?: string;
      Primary?: string;
      Thumb?: string;
    };
    ParentBackdropImageTags?: string[];
    ParentBackdropItemId?: string;
    ParentLogoImageTag?: string;
    ParentLogoItemId?: string;
    BackdropImageTags?: string[];
    PrimaryImageAspectRatio?: number;
    ChildCount?: number;
    Chapters?: Array<{
      Name?: string;
      StartPositionTicks?: number;
      ImageTag?: string;
    }>;
    IsFolder?: boolean;
    LocationType?: string;
    ProviderIds?: Record<string, string>;
    RunTimeTicks?: number;
    UserData?: {
      IsFavorite?: boolean;
      Played?: boolean;
      PlayCount?: number;
      PlaybackPositionTicks?: number;
      LastPlayedDate?: string;
      UnplayedItemCount?: number;
    };
    Overview?: string;
    Genres?: string[];
    Tags?: string[];
    Taglines?: string[];
    People?: Array<{Id?: string; Name?: string; Role?: string; Type?: string}>;
    CommunityRating?: number;
    CriticRating?: number;
    OfficialRating?: string;
    ParentId?: string;
    IndexNumber?: number;
    ParentIndexNumber?: number;
    RecursiveItemCount?: number;
    RemoteTrailers?: Array<{Name?: string; Url?: string}>;
    SeasonId?: string;
    SeriesId?: string;
    SeriesName?: string;
    SeriesPrimaryImageTag?: string;
  },
  imageType: 'Primary' | 'Thumb' | 'Banner' = 'Primary',
): JellyfinMediaItem => ({
  id: item.Id ?? item.Name ?? '',
  name: item.Name ?? 'Untitled',
  type: item.Type ?? 'Media',
  backdropImageTags: item.BackdropImageTags ?? [],
  childCount: item.ChildCount ?? null,
  isFolder: item.IsFolder,
  locationType: item.LocationType,
  providerIds: item.ProviderIds,
  mediaSources: item.MediaSources ?? [],
  mediaType: item.MediaType,
  mediaStreams: item.MediaSources?.[0]?.MediaStreams?.map((stream) => ({
    // bitRate and videoRangeType feed the decoder-risk classifier, which runs
    // before PlaybackInfo is requested and so cannot use the stream info.
    bitRate: stream.BitRate,
    channels: stream.Channels,
    codec: stream.Codec,
    displayTitle: stream.DisplayTitle,
    height: stream.Height,
    index: stream.Index,
    isDefault: stream.IsDefault,
    language: stream.Language,
    profile: stream.Profile,
    title: stream.Title,
    type: stream.Type,
    videoRangeType: stream.VideoRangeType,
    width: stream.Width,
  })),
  productionYear: item.ProductionYear,
  premiereDate: item.PremiereDate,
  endDate: item.EndDate,
  status: item.Status,
  dateCreated: item.DateCreated,
  chapters: item.Chapters?.map((chapter, index) => ({
    name: chapter.Name ?? `Chapter ${index + 1}`,
    startPositionTicks: chapter.StartPositionTicks ?? 0,
    imageTag: chapter.ImageTag,
  })),
  imageUrl: cardImageUrl(baseUrl, accessToken, item, imageType),
  primaryImageAspectRatio: item.PrimaryImageAspectRatio,
  seriesPosterUrl:
    item.SeriesId && item.SeriesPrimaryImageTag
      ? buildUrl(baseUrl, `/Items/${item.SeriesId}/Images/Primary`, {
          fillWidth: 360,
          quality: 90,
          tag: item.SeriesPrimaryImageTag,
          ...tokenQuery(accessToken),
        })
      : undefined,
  thumbUrl:
    item.Id && item.ImageTags?.Thumb
      ? buildUrl(baseUrl, `/Items/${item.Id}/Images/Thumb`, {
          fillWidth: 1280,
          quality: 85,
          tag: item.ImageTags.Thumb,
          ...tokenQuery(accessToken),
        })
      : undefined,
  backdropUrl:
    item.Id && item.BackdropImageTags?.[0]
      ? buildUrl(baseUrl, `/Items/${item.Id}/Images/Backdrop/0`, {
          fillWidth: 1280,
          quality: 85,
          tag: item.BackdropImageTags[0],
          ...tokenQuery(accessToken),
        })
      : undefined,
  logoUrl: logoUrl(baseUrl, accessToken, item),
  seriesBackdropUrl:
    item.ParentBackdropItemId && item.ParentBackdropImageTags?.[0]
      ? buildUrl(
          baseUrl,
          `/Items/${item.ParentBackdropItemId}/Images/Backdrop/0`,
          {
            fillWidth: 1280,
            quality: 85,
            tag: item.ParentBackdropImageTags[0],
            ...tokenQuery(accessToken),
          },
        )
      : undefined,
  runTimeTicks: resolveRuntime(item),
  lastPlayedDate: item.UserData?.LastPlayedDate,
  resumePositionTicks: item.UserData?.PlaybackPositionTicks,
  isFavorite: item.UserData?.IsFavorite,
  isPlayed: item.UserData?.Played,
  unplayedItemCount: item.UserData?.UnplayedItemCount,
  overview: item.Overview ?? null,
  genres: item.Genres ?? [],
  tags: item.Tags,
  taglines: item.Taglines,
  people: (item.People ?? []).map((person) => ({
    Id: person.Id,
    Name: person.Name ?? 'Unknown',
    Role: person.Role,
    Type: person.Type,
    id: person.Id,
    imageUrl: person.Id
      ? buildUrl(baseUrl, `/Items/${person.Id}/Images/Primary`, {
          fillWidth: CAST_PHOTO,
          fillHeight: CAST_PHOTO,
          quality: 85,
          ...tokenQuery(accessToken),
        })
      : undefined,
    name: person.Name ?? 'Unknown',
    role: person.Role,
    type: person.Type,
  })),
  remoteTrailers: item.RemoteTrailers?.flatMap((trailer) =>
    trailer.Url ? [{name: trailer.Name, url: trailer.Url}] : [],
  ),
  communityRating: item.CommunityRating ?? null,
  criticsRating: item.CriticRating,
  officialRating: item.OfficialRating ?? null,
  parentId: item.ParentId,
  indexNumber: item.IndexNumber,
  parentIndexNumber: item.ParentIndexNumber,
  recursiveItemCount: item.RecursiveItemCount ?? null,
  seasonId: item.SeasonId,
  seriesId: item.SeriesId,
  seriesName: item.SeriesName,
});

export const getItemCollection = async (
  serverUrl: string,
  accessToken: string,
  path: string,
  params: Record<string, string | number | boolean | undefined>,
): Promise<JellyfinMediaItem[]> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const response = await getJson<{
    Items?: Array<Parameters<typeof mapItem>[2]>;
  }>(buildUrl(baseUrl, path, params), {
    headers: getAuthHeaders(accessToken),
  });

  return (response.Items ?? []).map((item) =>
    mapItem(baseUrl, accessToken, item),
  );
};
