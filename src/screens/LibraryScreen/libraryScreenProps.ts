import type {PlayOptions} from '../../components/posterActions/usePosterMenu';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import type {ServerProfile} from '../../services/storage';
import type {
  LibraryFilters,
  LibraryInitialSort,
  LibraryScope,
} from './libraryQuery';
import type {PlayOrder} from './playOrder';
import type {ShuffleSource} from './shuffleSource';

/** A shuffled run the player follows; see PlayerScreen. */
export interface ShufflePlayOptions {
  shuffleIds?: string[];
  /** Starts a fresh order when this one runs out. */
  shuffleRepeat?: boolean;
  /** Where more of the order comes from as it runs out. */
  shuffleSource?: ShuffleSource;
}

/** The films after the one picked, for Next in the player. */
export interface PlayOrderOptions {
  playOrder?: PlayOrder;
}

export interface LibraryScreenProps {
  /** The library shown; left out for a cross-library view. */
  libraryId?: string;
  libraryName?: string;
  libraryType?: string;
  /** Every visible library at once, narrowed to item types. */
  scope?: LibraryScope;
  /** Sort and filters the entry point opens on, for this visit only. */
  initialSort?: LibraryInitialSort;
  initialFilters?: Partial<LibraryFilters>;
  /** Kept out of a cross-library view. */
  hiddenLibraryIds?: string[];
  libraries?: JellyfinLibrary[];
  /** A panel (search, filter or sort) is open; the navigator's Back closes it. */
  menuVisible: boolean;
  onMenuVisibleChange: (visible: boolean) => void;
  onSelectItem?: (item: JellyfinMediaItem, playOrder?: PlayOrder) => void;
  /** Play on a focused card: starts it without opening the details page. */
  onPlayItem?: (
    item: JellyfinMediaItem,
    options?: PlayOptions & ShufflePlayOptions & PlayOrderOptions,
  ) => void;
  /**
   * Offered Play/Pause first. Returns true when something else (music) took
   * the key, and then nothing starts.
   */
  onTransportKey?: () => boolean;
  /**
   * Once per mount, when the first page has been committed to the screen (or
   * failed to load): the launch splash waits for it on a startup library.
   */
  onReady?: () => void;
  serverProfile: ServerProfile;
}
