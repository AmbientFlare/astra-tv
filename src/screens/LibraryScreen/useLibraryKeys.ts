import React, {useRef} from 'react';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {resolveQuickPlay} from '../../services/quickPlay';
import type {ServerProfile} from '../../services/storage';
import {
  ALPHA_KEYS,
  letterForIndex,
  type AlphaKey,
  type AlphaOffsets,
} from './alphaIndex';

interface Options {
  serverProfile: ServerProfile;
  menuVisible: boolean;
  onMenuVisibleChange: (visible: boolean) => void;
  onSelectItem?: (item: JellyfinMediaItem) => void;
  onPlayItem?: (item: JellyfinMediaItem) => void;
  onTransportKey?: () => boolean;
  items: JellyfinMediaItem[];
  sortDescending: boolean;
  /** The A-Z bar is on screen: sorted by name, no search, not a merged view. */
  alphaVisible: boolean;
  itemsStartIndex: number;
  focusedIndex: number;
  gridColumns: number;
  alphaOffsets: AlphaOffsets | null;
  activeLetter: AlphaKey;
  setActiveLetter: (letter: AlphaKey) => void;
  alphaRefs: React.MutableRefObject<Partial<Record<AlphaKey, any>>>;
  alphaFocusedRef: React.MutableRefObject<boolean>;
  loadAlphaIndex: () => Promise<AlphaOffsets | null>;
  jumpToLetter: (letter: AlphaKey, focusCard?: boolean) => void;
  /** Shared with the screen, which owns the mount. */
  mountedRef: React.MutableRefObject<boolean>;
}

/**
 * The remote's keys on the grid: the A-Z bar and quick play. The Menu key
 * belongs to the poster it is pressed on.
 */
export const useLibraryKeys = ({
  serverProfile,
  menuVisible,
  onMenuVisibleChange,
  onSelectItem,
  onPlayItem,
  onTransportKey,
  items,
  sortDescending,
  alphaVisible,
  itemsStartIndex,
  focusedIndex,
  gridColumns,
  alphaOffsets,
  activeLetter,
  setActiveLetter,
  alphaRefs,
  alphaFocusedRef,
  loadAlphaIndex,
  jumpToLetter,
  mountedRef,
}: Options) => {
  // A series has to ask the server for its episode first; a second press
  // while that is in flight would start the player twice.
  const quickPlayPendingRef = useRef(false);

  const quickPlay = (item: JellyfinMediaItem) => {
    if (quickPlayPendingRef.current) {
      return;
    }
    quickPlayPendingRef.current = true;
    resolveQuickPlay(item, serverProfile)
      .then((target) => {
        if (!mountedRef.current) {
          return;
        }
        if (target) {
          onPlayItem?.(target);
        } else {
          onSelectItem?.(item);
        }
      })
      .catch((error) => {
        console.warn('[Astra] Quick play failed, opening the item:', error);
        if (mountedRef.current) {
          onSelectItem?.(item);
        }
      })
      .finally(() => {
        quickPlayPendingRef.current = false;
      });
  };

  useTVEventHandler((event) => {
    if (event.eventKeyAction === 1) {
      return;
    }

    const action = normalizeKeyEvent(event.eventType);
    const hasAlphaRail = Boolean(alphaVisible && alphaOffsets);
    if (
      !menuVisible &&
      alphaVisible &&
      action === 'right' &&
      focusedIndex % gridColumns === gridColumns - 1
    ) {
      const focusLetter = (offsets: AlphaOffsets | null) => {
        const letter = offsets
          ? letterForIndex(
              offsets,
              itemsStartIndex + focusedIndex,
              sortDescending,
            )
          : '#';
        setActiveLetter(letter);
        setTimeout(() => alphaRefs.current[letter]?.requestTVFocus?.(), 80);
      };
      if (alphaOffsets) focusLetter(alphaOffsets);
      else loadAlphaIndex().then(focusLetter);
      return;
    }
    if (!menuVisible && hasAlphaRail && alphaFocusedRef.current) {
      const currentPosition = ALPHA_KEYS.indexOf(activeLetter);
      if (action === 'left') {
        jumpToLetter(activeLetter, true);
        return;
      }
      if (action === 'up' || action === 'down') {
        const delta = action === 'up' ? -1 : 1;
        const nextLetter =
          ALPHA_KEYS[
            Math.max(
              0,
              Math.min(ALPHA_KEYS.length - 1, currentPosition + delta),
            )
          ];
        setActiveLetter(nextLetter);
        alphaRefs.current[nextLetter]?.requestTVFocus?.();
        jumpToLetter(nextLetter, false);
        return;
      }
    }
    if (
      (action === 'play' || action === 'playPause') &&
      !menuVisible &&
      onPlayItem &&
      !onTransportKey?.()
    ) {
      const item = items[focusedIndex];
      if (item) {
        quickPlay(item);
      }
      return;
    }

    if (event.eventType === 'back' && menuVisible) {
      onMenuVisibleChange(false);
    }
  });
};
