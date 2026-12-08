import React, {useEffect, useRef} from 'react';
import type {LibraryPanelId} from './LibraryPills';

/** How often, and how many times, to look for the first poster. */
const FIRST_POSTER_RETRY_MS = 120;
const FIRST_POSTER_TRIES = 16;

interface Options {
  menuVisible: boolean;
  panel: LibraryPanelId;
  alphaVisible: boolean;
  items: unknown[];
  focusedIndex: number;
  pillRefs: React.MutableRefObject<Partial<Record<LibraryPanelId, any>>>;
  alphaFocusedRef: React.MutableRefObject<boolean>;
  firstCardRef: React.MutableRefObject<any>;
  focusedCardRef: React.MutableRefObject<any>;
  focusAfterJumpRef: React.MutableRefObject<boolean>;
}

/** The places the library puts focus back when what held it goes away. */
export const useFocusHandoff = ({
  menuVisible,
  panel,
  alphaVisible,
  items,
  focusedIndex,
  pillRefs,
  alphaFocusedRef,
  firstCardRef,
  focusedCardRef,
  focusAfterJumpRef,
}: Options) => {
  // A closed panel hands focus back to the pill it opened from.
  const menuWasVisibleRef = useRef(menuVisible);
  useEffect(() => {
    const wasVisible = menuWasVisibleRef.current;
    menuWasVisibleRef.current = menuVisible;
    if (menuVisible || !wasVisible) {
      return;
    }
    const timer = setTimeout(
      () => pillRefs.current[panel]?.requestTVFocus?.(),
      120,
    );
    return () => clearTimeout(timer);
  }, [menuVisible, panel, pillRefs]);

  // A bar that goes while it holds focus takes focus with it: send it to the
  // first poster rather than to nothing.
  const hadAlphaBar = useRef(alphaVisible);
  useEffect(() => {
    const had = hadAlphaBar.current;
    hadAlphaBar.current = alphaVisible;
    if (!had || alphaVisible || !alphaFocusedRef.current) {
      return;
    }
    alphaFocusedRef.current = false;
    // A sort or filter change reloads the grid, so the first poster may not
    // be on screen yet: ask again until it is, for a couple of seconds.
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const focusFirst = () => {
      const node = firstCardRef.current ?? focusedCardRef.current;
      if (node) {
        node.requestTVFocus?.();
      } else if ((tries += 1) < FIRST_POSTER_TRIES) {
        timer = setTimeout(focusFirst, FIRST_POSTER_RETRY_MS);
      }
    };
    timer = setTimeout(focusFirst, FIRST_POSTER_RETRY_MS);
    return () => clearTimeout(timer);
  }, [alphaVisible, alphaFocusedRef, firstCardRef, focusedCardRef]);

  // After a jump to a letter, focus lands on the card it brought in.
  useEffect(() => {
    if (!focusAfterJumpRef.current) return;
    const timer = setTimeout(() => {
      focusedCardRef.current?.requestTVFocus?.();
      focusAfterJumpRef.current = false;
    }, 120);
    return () => clearTimeout(timer);
  }, [items, focusedIndex, focusAfterJumpRef, focusedCardRef]);
};
