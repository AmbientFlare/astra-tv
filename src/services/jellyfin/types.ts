import type {AudioOutputCapabilities} from '../mediaCapabilities';
import type {VideoDecodeLimits} from '../mediaCapabilities/decodeLimits';
import type {UserPreferences} from '../storage';

export interface JellyfinServerInfo {
  /**
   * The URL that actually answered, after http/https resolution. Callers must
   * persist and reuse this rather than the raw user input.
   */
  baseUrl: string;
  id: string;
  name: string;
  version: string;
  operatingSystem?: string;
}

export interface JellyfinAuthResult {
  userId: string;
  accessToken: string;
  username?: string;
}

export interface JellyfinLibrary {
  id: string;
  imageUrl?: string;
  name: string;
  type?: string;
}

export interface JellyfinPerson {
  birthDate?: string;
  birthPlace?: string;
  deathDate?: string;
  hasImage: boolean;
  id: string;
  imageUrl?: string;
  isFavorite?: boolean;
  name: string;
  overview?: string;
}

export interface JellyfinMediaItem {
  id: string;
  name: string;
  type: string;
  backdropImageTags?: string[];
  chapters?: JellyfinChapter[];
  childCount?: number | null;
  isFolder?: boolean;
  /**
   * Standard Jellyfin field. 'Remote' means the server has no local file for
   * this item and resolves a media source when playback is requested, so any
   * file-shaped detail (path, size, container) is unknown until then.
   */
  locationType?: string;
  /** TMDB, IMDb, TVDB and other ids, as the server names them. */
  providerIds?: Record<string, string>;
  imageUrl?: string;
  /** Width over height of the Primary image, when the server knows it. */
  primaryImageAspectRatio?: number;
  /** An episode's series poster, for poster-shaped rows. */
  seriesPosterUrl?: string;
  /** The wide Thumb image at hero size, when the item has one. */
  thumbUrl?: string;
  backdropUrl?: string;
  communityRating?: number | null;
  criticsRating?: number;
  genres?: string[];
  /** Jellyfin tags every live item from a channel plugin `livestream`. */
  tags?: string[];
  taglines?: string[];
  indexNumber?: number;
  isFavorite?: boolean;
  isPlayed?: boolean;
  /** When the viewer last played it, ISO 8601. */
  lastPlayedDate?: string;
  /** The clearlogo: the item's own, or its series' for an episode. */
  logoUrl?: string;
  /** The series fanart for an episode, used when its own art is masked. */
  seriesBackdropUrl?: string;
  unplayedItemCount?: number;
  /** Unwatched episodes in this episode's season, itself included. Next Up only. */
  seasonUnplayedCount?: number;
  mediaSources?: JellyfinMediaSource[];
  mediaType?: string;
  mediaStreams?: JellyfinMediaStream[];
  officialRating?: string | null;
  overview?: string | null;
  parentId?: string;
  parentIndexNumber?: number;
  people?: Array<{
    Id?: string;
    Name?: string;
    Role?: string;
    Type?: string;
    id?: string;
    imageUrl?: string;
    name: string;
    role?: string;
    type?: string;
  }>;
  productionYear?: number;
  premiereDate?: string;
  /** A series' last air date, ISO 8601. */
  endDate?: string;
  /** A series' run state: 'Continuing' or 'Ended'. */
  status?: string;
  /** When the server added it, ISO 8601. Orders merged "latest" lists. */
  dateCreated?: string;
  recursiveItemCount?: number | null;
  runTimeTicks?: number;
  resumePositionTicks?: number;
  remoteTrailers?: Array<{name?: string; url: string}>;
  seasonId?: string;
  seriesId?: string;
  seriesName?: string;
}

export interface JellyfinMediaSource {
  Bitrate?: number;
  Container?: string;
  Id?: string;
  Name?: string;
  RunTimeTicks?: number;
  MediaStreams?: Array<{
    Channels?: number;
    Codec?: string;
    DisplayTitle?: string;
    Height?: number;
    Index?: number;
    IsDefault?: boolean;
    IsExternal?: boolean;
    Language?: string;
    Profile?: string;
    Title?: string;
    Type?: string;
    VideoRangeType?: string;
    Width?: number;
  }>;
  Size?: number;
}

export interface JellyfinMediaStream {
  bitRate?: number;
  channels?: number;
  codec?: string;
  displayTitle?: string;
  height?: number;
  index?: number;
  isDefault?: boolean;
  language?: string;
  /** Codec profile, such as `DTS-HD MA` or `Dolby TrueHD + Dolby Atmos`. */
  profile?: string;
  title?: string;
  type?: string;
  videoRangeType?: string;
  width?: number;
}

export interface JellyfinChapter {
  name: string;
  startPositionTicks: number;
  /** Set when the server has a still for the chapter. */
  imageTag?: string;
}

/** A timed range the server marks inside an item, such as its credits. */
export interface JellyfinMediaSegment {
  endTicks: number;
  id?: string;
  startTicks: number;
  type: string;
}

export interface JellyfinMediaTrack {
  id: string;
  index?: number;
  title: string;
  channels?: number;
  bitrate?: number;
  language?: string;
  codec?: string;
  profile?: string;
  sampleRate?: number;
  displayTitle?: string;
  deliveryMethod?: string;
  isDefault?: boolean;
  isForced?: boolean;
  isExternal?: boolean;
  deliveryUrl?: string;
  burnInRequired?: boolean;
  mimeType?: string;
  supportsTextTrack?: boolean;
  type: 'Audio' | 'Subtitle';
}

export interface JellyfinQualityOption {
  id: string;
  label: string;
  bitrate?: number;
  height?: number;
  width?: number;
}

export interface JellyfinStreamInfo {
  itemId: string;
  /** A live channel: no fixed length, nothing to seek or resume. */
  isLive?: boolean;
  /** The live stream the server opened for this session, to close after. */
  liveStreamId?: string;
  audioStreamIndex?: number;
  audioTracks: JellyfinMediaTrack[];
  bitrate?: number;
  container?: string;
  sourceContainer?: string;
  outputContainer?: string;
  sourceAudioBitrate?: number;
  sourceAudioCodec?: string;
  sourceAudioProfile?: string;
  sourceAudioSampleRate?: number;
  sourceVideoCodec?: string;
  sourceVideoRangeType?: string;
  /** Source frame rate; a mismatch with the TV can force an HDMI mode switch. */
  sourceFrameRate?: number;
  outputAudioBitrate?: number;
  outputAudioCodec?: string;
  outputVideoCodec?: string;
  audioDeliveryMethod?: 'Copy' | 'Transcode' | 'Unknown';
  videoDeliveryMethod?: 'Copy' | 'Transcode' | 'Unknown';
  transcodeReasons?: string[];
  deliveredAudioCodec?: string;
  deliveredAudioStreamIndex?: number;
  deliveredVideoCodec?: string;
  audioOutputCapabilities?: AudioOutputCapabilities;
  /** What the device said its decoder can take, as sent in the profile. */
  videoDecodeLimits?: VideoDecodeLimits;
  audioTranscodePolicy?: string;
  height?: number;
  hlsMinimumSegmentCount?: number;
  hlsSegmentTargetSeconds?: number;
  width?: number;
  mediaSourceId?: string;
  playSessionId?: string;
  playMethod: 'DirectPlay' | 'DirectStream' | 'Transcode';
  qualityOptions: JellyfinQualityOption[];
  runTimeTicks?: number;
  startPositionTicks?: number;
  /**
   * The subtitle stream this PlaybackInfo session plays, if any. Absent means
   * Off. It is either the caller's pinned choice or the global preference
   * resolved against the server's media source.
   */
  subtitleStreamIndex?: number;
  /** True when the server was asked to burn `subtitleStreamIndex` in. */
  subtitleBurnIn?: boolean;
  subtitleTracks: JellyfinMediaTrack[];
  transcodeUrl?: string;
  url: string;
}

export type JellyfinSortBy =
  | 'name'
  | 'dateAdded'
  | 'releaseDate'
  | 'rating'
  | 'random';
export type JellyfinImageType = 'Primary' | 'Thumb' | 'Banner';

export interface GetItemsOptions {
  /** Abort a request when its owning screen is no longer active. */
  signal?: AbortController['signal'];
  filters?: Array<'IsFavorite' | 'IsUnplayed' | 'IsPlayed'>;
  /** Only items tagged with one of these genres (ids from getLibraryGenres). */
  genreIds?: string[];
  imageType?: JellyfinImageType;
  /**
   * null asks the server for whatever it puts at the top of the view, with no
   * type filter. Use it for views whose CollectionType we do not recognise.
   */
  includeItemTypes?: string | null;
  recursive?: boolean;
  /** Matched by the server against titles, the way its own search does. */
  searchTerm?: string;
  sortBy?: JellyfinSortBy;
  sortDescending?: boolean;
  /** Paging. Omitted means the whole collection in one response. */
  startIndex?: number;
  limit?: number;
  /** Ask Jellyfin for 4K media. HDR itself is not exposed by this endpoint. */
  is4K?: boolean;
  /** Ask Jellyfin for HD media that is not 4K. */
  isHD?: boolean;
  /** Only items released in one of these years. */
  years?: number[];
  /** Only items rated one of these (PG, TV-MA...). */
  officialRatings?: string[];
  hasSubtitles?: boolean;
  /** Exclusive sort-name bound, used to count items before an A–Z bucket. */
  nameLessThan?: string;
}

export interface JellyfinGenre {
  id: string;
  name: string;
}

/** A movie and show genre with its title count, for the Genres page. */
export interface JellyfinGenreSummary extends JellyfinGenre {
  /** Movies plus shows; undefined when the server does not say. */
  count?: number;
  /** The genre's own backdrop, when the server has one. */
  backdropUrl?: string;
}

export interface JellyfinItemsPage {
  items: JellyfinMediaItem[];
  /** Size of the whole collection, not of this page. */
  totalRecordCount: number;
}

export interface PlaybackReportInput {
  failed?: boolean;
  itemId: string;
  audioStreamIndex?: number;
  mediaSourceId?: string;
  playSessionId?: string;
  playMethod?: JellyfinStreamInfo['playMethod'];
  positionTicks?: number;
  runTimeTicks?: number;
  isPaused?: boolean;
  subtitleStreamIndex?: number;
}

export interface DiscoveredServer {
  id: string;
  name: string;
  address: string;
  /**
   * Found on the local network, or on a device on the viewer's tailnet.
   * `saved` marks a saved profile listed with them (onboarding's server page).
   */
  via?: 'lan' | 'tailnet' | 'saved';
}

export interface DiscoveryOptions {
  subnetPrefixes?: string[];
  timeoutMs?: number;
}

export type SubtitleMode = UserPreferences['subtitleMode'];

export interface SubtitleSelectionTrack {
  displayTitle?: string;
  index?: number;
  isForced?: boolean;
  language?: string;
  title?: string;
}

/** What the viewer last chose in the player for a series. */
export interface SeriesTrackPick {
  audio?: {channels?: number; language?: string; secondary?: boolean};
  subtitle?: {
    forced?: boolean;
    language?: string;
    off?: boolean;
    secondary?: boolean;
  };
}

export interface AudioSelectionOptions {
  fallbackLanguage?: string;
  maxChannels: number;
  /** A language code, or `server` to follow the Jellyfin account. */
  preferredLanguage: string;
  seriesPick?: SeriesTrackPick['audio'];
  serverDefaultIndex?: number;
}

export interface SubtitleSelectionOptions {
  mode: SubtitleMode;
  preferredLanguage: string;
  serverDefaultSubtitleStreamIndex?: number;
  /**
   * A choice made in the player overlay, including an empty object for Off.
   * Keeping Off distinct from an absent override stops the global policy from
   * switching subtitles back on during an audio or quality reload.
   */
  manualSelection?: {streamIndex?: number};
  fallbackLanguage?: string;
  /** Applied before the mode, so a series keeps the viewer's last pick. */
  seriesPick?: SeriesTrackPick['subtitle'];
}

export interface QuickConnectInitiateResult {
  code: string;
  secret: string;
}
