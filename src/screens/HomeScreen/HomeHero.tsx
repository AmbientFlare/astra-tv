/**
 * Home's hero: the native stage showing one of up to ten random titles, and
 * the More Info pill, the hero's only focus target. The titles rotate every
 * 8 s while the hero is on screen; a key press restarts the count, Right moves
 * on at once, and the next title's art is fetched before it is shown.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AppState, Image, Pressable, StyleSheet, Text, View} from 'react-native';
import {
  TVFocusGuideView,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {
  AstraStage,
  HERO_HEIGHT,
  HERO_PILL_BOTTOM,
  stageImageUrl,
} from '@astra/home-native';
import type {StageNoticeLike} from '@astra/home-native';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {t} from '../../i18n';
import {audioIdleGate} from '../../services/audioIdleGate';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {chooseHeroArt} from './hero';
import {toHeroStageItem} from './heroItem';
import type {HeroEntry} from './heroSession';
import {useHeroRotation} from './useHeroRotation';

const PILL_HEIGHT = 40;
/** The native text block starts this far in from the hero's left edge. */
const TEXT_PAD = 24;

export interface HomeHeroProps {
  items: JellyfinMediaItem[];
  /** Keeps the title on show across remounts. */
  entry: HeroEntry;
  /** True while the hero, not the rows, is on screen. */
  shown: boolean;
  accent: string;
  notice: StageNoticeLike | null;
  /** Room on the left for the menu floating over the art, in dp. */
  textInset: number;
  pillRef: React.Ref<View>;
  preferredFocus: boolean;
  onOpen(item: JellyfinMediaItem): void;
  onLeft(): void;
  onDown(): void;
  onFocus(): void;
  onBlur(): void;
  onFullyDrawn(): void;
}

const useAppActive = () => {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  return active;
};

export const HomeHero = React.memo(function HomeHeroView({
  items,
  entry,
  shown,
  accent,
  notice,
  textInset,
  pillRef,
  preferredFocus,
  onOpen,
  onLeft,
  onDown,
  onFocus,
  onBlur,
  onFullyDrawn,
}: HomeHeroProps) {
  const appActive = useAppActive();
  const count = items.length;
  const [ready] = useState(() => new Set([entry.index % Math.max(count, 1)]));
  const isReady = useCallback((index: number) => ready.has(index), [ready]);
  const {index, next, touch, markReady} = useHeroRotation(count, {
    active: shown && appActive,
    isReady,
    start: entry.index % Math.max(count, 1),
  });
  useEffect(() => {
    entry.index = index;
  }, [entry, index]);

  // Fetch the next title's art ahead; a failed fetch still lets the rotation
  // move on, so one broken image cannot stop it.
  const following = count > 1 ? (index + 1) % count : index;
  const followingItem = items[following];
  const prefetchUrls = useMemo(() => {
    if (!shown || !appActive || following === index || !followingItem) return [];
    const art = chooseHeroArt(followingItem);
    return art ? [art.url] : [];
  }, [appActive, following, followingItem, index, shown]);
  const followingUrl = prefetchUrls.length ? stageImageUrl(prefetchUrls[0]) : undefined;
  useEffect(() => {
    if (!shown || !appActive || following === index || ready.has(following)) {
      return;
    }
    let live = true;
    const done = () => {
      if (live) {
        ready.add(following);
        markReady(following);
      }
    };
    if (!followingUrl) {
      done();
      return;
    }
    Promise.resolve()
      .then(() => Image.prefetch(followingUrl))
      .then(done, done);
    return () => {
      live = false;
    };
  }, [appActive, following, followingUrl, index, markReady, ready, shown]);

  const item = items[index];
  const stageItem = useMemo(
    () =>
      item ? toHeroStageItem(item, chooseHeroArt(item), {index, count}) : null,
    [count, index, item],
  );
  const [focused, setFocused] = useState(false);
  const hasFocus = useRef(false);
  const latest = useRef({next, touch, onLeft, onDown});
  latest.current = {next, touch, onLeft, onDown};
  useTVEventHandler((event?: {eventType?: string; eventKeyAction?: number}) => {
    if (!hasFocus.current || event?.eventKeyAction === 1) {
      return;
    }
    const now = latest.current;
    const action = normalizeKeyEvent(event?.eventType);
    now.touch();
    if (action === 'right') {
      now.next();
    } else if (action === 'left') {
      now.onLeft();
    } else if (action === 'down') {
      now.onDown();
    }
  });

  return (
    <View style={styles.hero} testID="home-hero">
      <AstraStage
        item={stageItem}
        prefetchUrls={prefetchUrls}
        variant="hero"
        accent={accent}
        notice={notice}
        textInset={textInset}
        onFullyDrawn={onFullyDrawn}
      />
      {/* Left and Right belong to the hero (menu, next title): the trap keeps
          the TV's own focus search from also moving focus into a row. */}
      <TVFocusGuideView style={styles.guide} trapFocusLeft trapFocusRight>
        <Pressable
          ref={pillRef}
          testID="home-hero-more-info"
          focusable={shown}
          hasTVPreferredFocus={preferredFocus}
          accessibilityRole="button"
          accessibilityLabel={
            item ? `${t('home.moreInfo')}, ${item.name}` : t('home.moreInfo')
          }
          onFocus={() => {
            hasFocus.current = true;
            setFocused(true);
            onFocus();
          }}
          onBlur={() => {
            hasFocus.current = false;
            setFocused(false);
            onBlur();
          }}
          onPress={() => {
            audioIdleGate.consumeInput();
            if (item) {
              onOpen(item);
            }
          }}
          style={[
            styles.pill,
            {left: TEXT_PAD + textInset},
            focused ? styles.pillFocused : null,
          ]}>
          <Text
            style={[styles.pillText, focused ? styles.pillTextFocused : null]}>
            {`ⓘ  ${t('home.moreInfo')}`}
          </Text>
        </Pressable>
      </TVFocusGuideView>
    </View>
  );
});

const styles = StyleSheet.create({
  hero: {height: HERO_HEIGHT},
  guide: StyleSheet.absoluteFillObject,
  pill: {
    position: 'absolute',
    bottom: HERO_PILL_BOTTOM,
    height: PILL_HEIGHT,
    paddingHorizontal: 18,
    borderRadius: PILL_HEIGHT / 2,
    justifyContent: 'center',
    backgroundColor: colors.fill.track,
  },
  pillFocused: {backgroundColor: colors.text.primary},
  pillText: {color: colors.text.primary, fontSize: 17, fontWeight: '700'},
  pillTextFocused: {color: colors.text.onAccent},
});
