import {useCallback, useMemo, useRef} from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
} from 'react-native';

/** Room left between a revealed section and the edge of the screen. */
const MARGIN = 16;

interface Span {
  y: number;
  height: number;
}

/**
 * Where to scroll so a section is on screen, or null when it already is.
 * A section taller than the screen shows its start.
 */
export const scrollToReveal = (
  section: Span,
  view: {offset: number; viewport: number},
  margin: number,
): number | null => {
  const top = section.y - margin;
  const bottom = section.y + section.height + margin;
  if (top >= view.offset && bottom <= view.offset + view.viewport) {
    return null;
  }
  if (top < view.offset || section.height + 2 * margin > view.viewport) {
    return Math.max(0, top);
  }
  return Math.max(0, bottom - view.viewport);
};

/**
 * Keeps the part of a page that has focus on screen. A page's scroll view
 * does not follow focus on the device, so each part reports where it sits
 * and asks to be revealed when something in it takes focus.
 */
export const useKeepInView = () => {
  const scrollRef = useRef<ScrollView>(null);
  const offset = useRef(0);
  const viewport = useRef(0);
  const sections = useRef(new Map<string, Span>());

  const scrollTo = useCallback((y: number) => {
    offset.current = y;
    scrollRef.current?.scrollTo({y, animated: true});
  }, []);

  const reveal = useCallback(
    (name: string) => {
      const section = sections.current.get(name);
      if (!section || viewport.current <= 0) {
        return;
      }
      const y = scrollToReveal(
        section,
        {offset: offset.current, viewport: viewport.current},
        MARGIN,
      );
      if (y !== null) {
        scrollTo(y);
      }
    },
    [scrollTo],
  );

  /**
   * Brings a section to the top of the screen, so whatever follows it
   * shows below: the device only moves focus Down to something it can see.
   */
  const lead = useCallback(
    (name: string) => {
      const section = sections.current.get(name);
      if (!section || viewport.current <= 0) {
        return;
      }
      const y = Math.max(0, section.y - MARGIN);
      if (Math.abs(y - offset.current) >= 1) {
        scrollTo(y);
      }
    },
    [scrollTo],
  );

  const top = useCallback(() => {
    if (offset.current !== 0) {
      scrollTo(0);
    }
  }, [scrollTo]);

  const layout = useCallback(
    (name: string) => (event: LayoutChangeEvent) => {
      const {y, height} = event.nativeEvent.layout;
      sections.current.set(name, {y, height});
    },
    [],
  );

  const scrollProps = useMemo(
    () => ({
      onLayout: (event: LayoutChangeEvent) => {
        viewport.current = event.nativeEvent.layout.height;
      },
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
      },
      // Every step is reported: the device measures a held poster from the
      // last reported position, and a throttle can drop the one where the
      // page stops, leaving the pop-up's poster below its card.
      scrollEventThrottle: 0,
    }),
    [],
  );

  return {scrollRef, scrollProps, layout, reveal, lead, top};
};
