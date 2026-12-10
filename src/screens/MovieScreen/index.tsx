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
import {
  PlayOptions,
  usePosterMenu,
} from '../../components/posterActions/usePosterMenu';
import {VersionPicker} from '../../components/versionPicker/VersionPicker';
import {
  audioOptions,
  subtitleOptions,
} from '../../components/versionPicker/tracks';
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
import {useTrackChoices} from './useTrackChoices';

interface MovieScreenProps {
  item: JellyfinMediaItem;
  onBack?: () => void;
  onPlay?: (item: JellyfinMediaItem, options?: PlayOptions) => void;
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
  const [picker, setPicker] = useState<'source' | 'audio' | 'subtitles' | null>(
    null,
  );
  const pillRef = useRef<any>(null);
  const buttonRefs = {
    source: useRef<any>(null),
    audio: useRef<any>(null),
    subtitles: useRef<any>(null),
  };
  const tracks = useTrackChoices(detail);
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
      const chosenTrack =
        tracks.audioIndex !== undefined || tracks.subtitleIndex !== undefined;
      // Track numbers belong to one source, so a chosen track names its
      // source rather than trusting the server to pick the same one.
      const mediaSourceId =
        tracks.pickedSourceId ??
        rememberedSourceFor(detail, stored) ??
        (chosenTrack ? tracks.source?.Id : undefined);
      if (stored && !mediaSourceId) {
        // The movie no longer has that version; let the default play.
        await clearVersionPick(detail.id).catch(() => undefined);
      }
      onPlay?.(detail, {
        ...(mediaSourceId ? {mediaSourceId} : {}),
        ...(tracks.audioIndex !== undefined
          ? {audioStreamIndex: tracks.audioIndex}
          : {}),
        ...(tracks.subtitleIndex !== undefined
          ? {subtitleStreamIndex: tracks.subtitleIndex}
          : {}),
        ...(fromStart ? {fromStart: true} : {}),
      });
    },
    [
      detail,
      onPlay,
      tracks.pickedSourceId,
      tracks.source,
      tracks.audioIndex,
      tracks.subtitleIndex,
    ],
  );

  const closePicker = () => {
    if (picker) {
      focusAfterOpen(buttonRefs[picker]);
    }
    setPicker(null);
  };

  // A pick sets the choice and leaves the page as it was; Play plays with it.
  const pickSource = async (mediaSourceId: string) => {
    // Written first, so Watch Together plays the pick as well.
    await writeVersionPick(detail.id, mediaSourceId);
    tracks.pickSource(mediaSourceId);
    closePicker();
  };
  const pickAudio = (id: string) => {
    tracks.setAudioIndex(Number(id));
    closePicker();
  };
  const pickSubtitles = (id: string) => {
    tracks.setSubtitleIndex(Number(id));
    closePicker();
  };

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
          overviewLines={3}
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
          sourceRef={buttonRefs.source}
          audioRef={buttonRefs.audio}
          subtitlesRef={buttonRefs.subtitles}
          showAudio={tracks.hasAudioChoice}
          showSubtitles={tracks.hasSubtitles}
          onPlay={() => play(false)}
          onPlayFromStart={() => play(true)}
          onToggleWatched={() =>
            run(detail.isPlayed ? 'markUnwatched' : 'markWatched', detail)
          }
          onToggleFavorite={() =>
            run(detail.isFavorite ? 'unfavorite' : 'favorite', detail)
          }
          onTrailer={(url) => Linking.openURL(url)}
          onSource={() => setPicker('source')}
          onAudio={() => setPicker('audio')}
          onSubtitles={() => setPicker('subtitles')}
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
      {picker === 'source' ? (
        <VersionPicker
          title={t('detail.sourcePickerTitle')}
          options={versionOptions(detail)}
          onPick={pickSource}
          onClose={closePicker}
        />
      ) : null}
      {picker === 'audio' ? (
        <VersionPicker
          title={t('detail.audioPickerTitle')}
          options={audioOptions(tracks.source, tracks.audioIndex)}
          onPick={pickAudio}
          onClose={closePicker}
          testIDPrefix="audio-option-"
        />
      ) : null}
      {picker === 'subtitles' ? (
        <VersionPicker
          title={t('detail.subtitlesPickerTitle')}
          options={subtitleOptions(tracks.source, tracks.subtitleIndex)}
          onPick={pickSubtitles}
          onClose={closePicker}
          testIDPrefix="subtitle-option-"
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
  content: {gap: 8, paddingBottom: 24, paddingHorizontal: 28, paddingTop: 20},
  director: {color: colors.text.secondary, fontSize: 11},
});
