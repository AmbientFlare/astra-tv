import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Linking, ScrollView, StyleSheet, Text, View} from 'react-native';
import {CastRow, CastPerson} from '../../components/detail/CastRow';
import {DetailBackdrop} from '../../components/detail/DetailBackdrop';
import {DetailHeader} from '../../components/detail/DetailHeader';
import {movieInfoParts} from '../../components/detail/infoLine';
import {qualityBadges} from '../../components/detail/qualityBadges';
import {useKeepInView} from '../../components/detail/useKeepInView';
import {
  SimilarRow,
  SIMILAR_CARD_SIZE,
} from '../../components/detail/SimilarRow';
import {LoadingOrError} from '../../components/LoadingOrError';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import {usePosterActions} from '../../components/posterActions/usePosterActions';
import {usePosterMenu} from '../../components/posterActions/usePosterMenu';
import {VersionPicker} from '../../components/versionPicker/VersionPicker';
import {versionOptions} from '../../components/versionPicker/versions';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {
  clearVersionPick,
  readVersionPick,
  ServerProfile,
  writeVersionPick,
} from '../../services/storage';
import {colors} from '../../theme';
import {rememberedSourceFor} from '../PlayerScreen/versionPick';
import {MovieActions} from './MovieActions';
import {useMovieDetail} from './useMovieDetail';

interface MovieScreenProps {
  item: JellyfinMediaItem;
  onBack?: () => void;
  onPlay?: (
    item: JellyfinMediaItem,
    options?: {mediaSourceId?: string; fromStart?: boolean},
  ) => void;
  onSelectItem?: (item: JellyfinMediaItem) => void;
  onSelectPerson?: (personId: string, personName?: string) => void;
  serverProfile: ServerProfile;
}

export const MovieScreen = ({
  item,
  onPlay,
  onSelectItem,
  onSelectPerson,
  serverProfile,
}: MovieScreenProps) => {
  const {detail, similar, errorText, isLoading, reload, applyPatch} =
    useMovieDetail(item, serverProfile);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pillRef = useRef<any>(null);
  const versionRef = useRef<any>(null);
  const cards = useRef(new Map<string, any>());

  // The page behind still holds focus when it opens, and
  // hasTVPreferredFocus alone does not take it.
  const focusAfterOpen = useCallback((target: React.RefObject<any>) => {
    const timer = setTimeout(() => target.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => focusAfterOpen(pillRef), [focusAfterOpen]);

  const {run} = usePosterActions(
    {
      serverUrl: serverProfile.serverUrl,
      accessToken: serverProfile.accessToken,
      userId: serverProfile.userId,
    },
    applyPatch,
  );

  const play = useCallback(
    async (fromStart: boolean) => {
      const stored = await readVersionPick(detail.id).catch(() => undefined);
      const mediaSourceId = rememberedSourceFor(detail, stored);
      if (stored && !mediaSourceId) {
        // The movie no longer has that version; let the default play.
        await clearVersionPick(detail.id).catch(() => undefined);
      }
      onPlay?.(detail, {
        ...(mediaSourceId ? {mediaSourceId} : {}),
        ...(fromStart ? {fromStart: true} : {}),
      });
    },
    [detail, onPlay],
  );

  const pickVersion = useCallback(
    async (mediaSourceId: string) => {
      // Written first, so Watch Together plays the pick as well.
      await writeVersionPick(detail.id, mediaSourceId);
      setPickerOpen(false);
      focusAfterOpen(versionRef);
      onPlay?.(detail, {mediaSourceId});
    },
    [detail, focusAfterOpen, onPlay],
  );

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    focusAfterOpen(versionRef);
  }, [focusAfterOpen]);

  const posterMenu = usePosterMenu({
    serverProfile,
    play: (similarItem, options) => onPlay?.(similarItem, options),
    openItem: (similarItem) => onSelectItem?.(similarItem),
    focusCard: (_key, itemId) => cards.current.get(itemId)?.requestTVFocus?.(),
  });
  const similarShown = posterMenu.patchItems(similar);

  const director = detail.people?.find(
    (person) => (person.type ?? '').toLowerCase() === 'director',
  );
  const people = (detail.people ?? []) as CastPerson[];
  const keep = useKeepInView();

  return (
    <View style={styles.screen} testID="movie-screen">
      <DetailBackdrop backdropUrl={detail.backdropUrl} />
      <ScrollView
        ref={keep.scrollRef}
        contentContainerStyle={styles.content}
        testID="movie-scroll"
        {...keep.scrollProps}>
        <DetailHeader
          item={detail}
          infoParts={movieInfoParts(detail, new Date())}
          badges={qualityBadges(detail)}
          overviewLines={4}
          tagline={detail.taglines?.[0]}
        />
        {director?.name ? (
          <Text style={styles.director}>
            {t('detail.directedBy', {name: director.name})}
          </Text>
        ) : null}
        <LoadingOrError
          errorText={errorText}
          isLoading={isLoading}
          loadingText={t('detail.loadingDetails')}
          onRetry={reload}
          testID="detail-status"
        />
        <MovieActions
          item={detail}
          pillRef={pillRef}
          versionRef={versionRef}
          onPlay={() => play(false)}
          onPlayFromStart={() => play(true)}
          onToggleWatched={() =>
            run(detail.isPlayed ? 'markUnwatched' : 'markWatched', detail)
          }
          onToggleFavorite={() =>
            run(detail.isFavorite ? 'unfavorite' : 'favorite', detail)
          }
          onTrailer={(url) => Linking.openURL(url)}
          onVersion={() => setPickerOpen(true)}
          onFocusArea={keep.top}
        />
        <CastRow
          people={people}
          onLayout={keep.layout('cast')}
          onFocusArea={() => keep.reveal('cast')}
          onSelectPerson={(person) => {
            const id = person.id ?? person.Id;
            if (id) {
              onSelectPerson?.(id, person.name ?? person.Name);
            }
          }}
        />
        <SimilarRow
          items={similarShown}
          cards={cards}
          onLayout={keep.layout('similar')}
          onFocusArea={() => keep.reveal('similar')}
          onSelectItem={(similarItem) => onSelectItem?.(similarItem)}
          onMenuItem={(similarItem, target) =>
            posterMenu.openMenu('similar', similarItem, target)
          }
        />
      </ScrollView>
      {pickerOpen ? (
        <VersionPicker
          title={t('version.pickerTitle')}
          options={versionOptions(detail)}
          onPick={pickVersion}
          onClose={closePicker}
        />
      ) : null}
      <PosterMenuLayer
        accent={colors.fill.accent}
        size={SIMILAR_CARD_SIZE}
        {...posterMenu.layer}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.surface.screen},
  content: {gap: 16, paddingBottom: 48, paddingHorizontal: 64, paddingTop: 32},
  director: {color: colors.text.secondary, fontSize: 20},
});
