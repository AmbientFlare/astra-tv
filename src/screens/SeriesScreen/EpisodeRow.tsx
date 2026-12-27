import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {AstraPressTarget} from '@astra/home-native';
import {t} from '../../i18n';
import {audioIdleGate} from '../../services/audioIdleGate';
import {sizedImageUrl} from '../../services/jellyfin/imageSize';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {formatRuntimeShort} from '../../utils/duration';
import type {EpisodesState} from './useSeriesData';

const CARD_WIDTH = 160;
const CARD_HEIGHT = 90;

/** What the pop-up needs of a card: where it is on screen. */
export type EpisodeTarget = {
  requestTVFocus?(): void;
  measureInWindow?(
    callback: (x: number, y: number, width: number, height: number) => void,
  ): void;
};

interface EpisodeRowProps {
  episodes: JellyfinMediaItem[];
  state: EpisodesState;
  onFocusEpisode(episode: JellyfinMediaItem): void;
  onSelectEpisode(episode: JellyfinMediaItem): void;
  /** Hold or Menu on a card: opens the poster pop-up anchored to it. */
  onMenuEpisode?(
    episode: JellyfinMediaItem,
    target: EpisodeTarget | null,
  ): void;
  onRetry(): void;
  initialFocusId?: string;
  /**
   * The cards by episode id, filled in as they mount. The page's poster menu
   * hands focus back through it.
   */
  cards?: React.MutableRefObject<Map<string, EpisodeTarget>>;
}

const EpisodeCard = React.memo(function EpisodeCardView({
  episode,
  preferredFocus,
  onFocusEpisode,
  onSelectEpisode,
  onMenuEpisode,
  cards,
}: {
  episode: JellyfinMediaItem;
  preferredFocus: boolean;
  cards?: EpisodeRowProps['cards'];
} & Pick<
  EpisodeRowProps,
  'onFocusEpisode' | 'onSelectEpisode' | 'onMenuEpisode'
>) {
  const [focused, setFocused] = useState(false);
  const ref = useRef<any>(null);
  // The pop-up redraws the picture, so it is placed by the picture alone.
  const artRef = useRef<View>(null);
  useEffect(() => {
    const map = cards?.current;
    map?.set(episode.id, ref.current);
    return () => {
      map?.delete(episode.id);
    };
  }, [cards, episode.id]);
  const art = episode.imageUrl ?? episode.thumbUrl;
  const runTicks = episode.runTimeTicks ?? 0;
  const resumeTicks = episode.resumePositionTicks ?? 0;
  const progress =
    !episode.isPlayed && resumeTicks > 0 && runTicks > 0
      ? Math.min(1, resumeTicks / runTicks)
      : undefined;
  const length = formatRuntimeShort(episode.runTimeTicks);
  const title = `${episode.indexNumber ?? ''}. ${episode.name}`;
  return (
    <AstraPressTarget
      ref={ref}
      accessibilityLabel={title}
      accessibilityRole="button"
      hasTVPreferredFocus={preferredFocus}
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onFocusEpisode(episode);
      }}
      onLongPress={() => {
        if (!audioIdleGate.consumeInput()) {
          onMenuEpisode?.(episode, artRef.current ?? ref.current);
        }
      }}
      onPress={() => {
        if (!audioIdleGate.consumeInput()) {
          onSelectEpisode(episode);
        }
      }}
      style={styles.card}
      testID={`episode-card-${episode.id}`}>
      <View
        ref={artRef}
        style={[styles.art, focused && styles.artFocused]}
        testID={`episode-frame-${episode.id}`}>
        {art ? (
          <Image
            resizeMode="cover"
            source={{uri: sizedImageUrl(art, CARD_WIDTH, CARD_HEIGHT)}}
            style={[styles.image, episode.isPlayed && styles.watched]}
            testID={`episode-art-${episode.id}`}
          />
        ) : (
          <View
            style={[styles.image, episode.isPlayed && styles.watched]}
            testID={`episode-art-${episode.id}`}
          />
        )}
        {episode.isPlayed ? (
          <View style={styles.check} testID={`episode-check-${episode.id}`}>
            <Text style={styles.checkText}>✓</Text>
          </View>
        ) : null}
        {progress !== undefined ? (
          <View style={styles.track} testID={`episode-progress-${episode.id}`}>
            <View
              style={[styles.fill, {width: `${Math.round(progress * 100)}%`}]}
              testID={`episode-progress-fill-${episode.id}`}
            />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {title}
      </Text>
      {length ? <Text style={styles.length}>{length}</Text> : null}
    </AstraPressTarget>
  );
});

const Message = ({text, onRetry}: {text: string; onRetry(): void}) => {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.message} testID="episodes-message">
      <Text style={styles.messageText}>{text}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={1}
        onBlur={() => setFocused(false)}
        onFocus={() => setFocused(true)}
        onPress={onRetry}
        style={[styles.retry, focused && styles.retryFocused]}
        testID="episodes-retry">
        <Text style={[styles.retryText, focused && styles.retryTextFocused]}>
          {t('common.retry')}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

/** The open season's episodes as 16:9 cards, or a message with Retry. */
export const EpisodeRow = ({
  episodes,
  state,
  onFocusEpisode,
  onSelectEpisode,
  onMenuEpisode,
  onRetry,
  initialFocusId,
  cards,
}: EpisodeRowProps) => {
  // The page draws again each time an episode takes focus, with fresh
  // handlers. The cards keep these, which call the page's latest ones, so
  // only the two cards whose focus changed draw again.
  const latest = useRef({onFocusEpisode, onSelectEpisode, onMenuEpisode});
  latest.current = {onFocusEpisode, onSelectEpisode, onMenuEpisode};
  const focusEpisode = useCallback(
    (episode: JellyfinMediaItem) => latest.current.onFocusEpisode(episode),
    [],
  );
  const selectEpisode = useCallback(
    (episode: JellyfinMediaItem) => latest.current.onSelectEpisode(episode),
    [],
  );
  const menuEpisode = useCallback(
    (episode: JellyfinMediaItem, target: EpisodeTarget | null) =>
      latest.current.onMenuEpisode?.(episode, target),
    [],
  );
  if (state === 'empty' || state === 'error') {
    return (
      <Message
        text={
          state === 'error'
            ? t('series.episodesError')
            : t('series.episodesEmpty')
        }
        onRetry={onRetry}
      />
    );
  }
  return (
    <TVFocusGuideView trapFocusLeft trapFocusRight>
      <ScrollView
        contentContainerStyle={styles.list}
        horizontal
        showsHorizontalScrollIndicator={false}
        testID="episode-row">
        {episodes.map((episode) => (
          <EpisodeCard
            key={episode.id}
            episode={episode}
            preferredFocus={episode.id === initialFocusId}
            onFocusEpisode={focusEpisode}
            onSelectEpisode={selectEpisode}
            onMenuEpisode={menuEpisode}
            cards={cards}
          />
        ))}
      </ScrollView>
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  list: {gap: 10, paddingVertical: 4},
  card: {width: CARD_WIDTH},
  art: {
    backgroundColor: colors.surface.card,
    borderColor: colors.border.screen,
    borderRadius: 8,
    borderWidth: 2,
    height: CARD_HEIGHT,
    overflow: 'hidden',
    width: CARD_WIDTH,
  },
  artFocused: {borderColor: colors.border.focus},
  image: {height: '100%', width: '100%'},
  watched: {opacity: 0.5},
  check: {
    alignItems: 'center',
    backgroundColor: colors.scrim.medium,
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    position: 'absolute',
    right: 6,
    top: 6,
    width: 18,
  },
  checkText: {color: colors.text.primary, fontSize: 11, fontWeight: '700'},
  track: {
    backgroundColor: colors.fill.track,
    bottom: 0,
    height: 3,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  fill: {backgroundColor: colors.fill.accent, height: 3},
  name: {
    color: colors.text.primary,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  length: {color: colors.text.secondary, fontSize: 10},
  message: {alignItems: 'flex-start', gap: 8, minHeight: CARD_HEIGHT},
  messageText: {color: colors.text.secondary, fontSize: 12},
  retry: {
    alignItems: 'center',
    backgroundColor: colors.surface.glass,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 28,
    paddingHorizontal: 14,
  },
  retryFocused: {backgroundColor: colors.surface.pill},
  retryText: {color: colors.text.primary, fontSize: 12, fontWeight: '700'},
  retryTextFocused: {color: colors.text.onAccent},
});
