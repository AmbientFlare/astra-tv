import React, {useEffect, useRef} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {
  SimilarRow,
  SIMILAR_CARD_SIZE,
} from '../../components/detail/SimilarRow';
import {LoadingOrError} from '../../components/LoadingOrError';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import {usePosterMenu} from '../../components/posterActions/usePosterMenu';
import {t} from '../../i18n';
import type {
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';
import {colors} from '../../theme';
import {PersonHeader} from './PersonHeader';
import {usePerson} from './usePerson';

interface PersonDetailScreenProps {
  hiddenLibraryIds: readonly string[];
  libraries: JellyfinLibrary[];
  onPlay?: (
    item: JellyfinMediaItem,
    options?: {mediaSourceId?: string; fromStart?: boolean},
  ) => void;
  /** Episodes arrive as their series, so one handler opens every title. */
  onSelectItem?: (item: JellyfinMediaItem) => void;
  personId: string;
  personName?: string;
  serverProfile: ServerProfile;
}

export const PersonDetailScreen = ({
  hiddenLibraryIds,
  libraries,
  onPlay,
  onSelectItem,
  personId,
  personName,
  serverProfile,
}: PersonDetailScreenProps) => {
  const {person, titles, state, retry} = usePerson({
    hiddenLibraryIds,
    libraries,
    personId,
    personName,
    serverProfile,
  });
  const bioRef = useRef<any>(null);
  const cards = useRef(new Map<string, any>());

  const posterMenu = usePosterMenu({
    serverProfile,
    play: (item, options) => onPlay?.(item, options),
    openItem: (item) => onSelectItem?.(item),
    focusCard: (_key, itemId) => cards.current.get(itemId)?.requestTVFocus?.(),
  });
  const titlesShown = posterMenu.patchItems(titles);

  // The page behind still holds focus when it opens, and
  // hasTVPreferredFocus alone does not take it. The first poster comes
  // first, the biography when there are no titles.
  const firstTitleId = titlesShown[0]?.id;
  useEffect(() => {
    if (state !== 'ready') {
      return undefined;
    }
    const timer = setTimeout(() => {
      const target =
        (firstTitleId && cards.current.get(firstTitleId)) || bioRef.current;
      target?.requestTVFocus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, [state, firstTitleId]);

  return (
    <View style={styles.screen} testID="person-detail-screen">
      <ScrollView contentContainerStyle={styles.content} testID="person-scroll">
        <PersonHeader fallbackName={personName} person={person} ref={bioRef} />
        <LoadingOrError
          errorText={state === 'error' ? t('person.loadFailed') : null}
          hasTVPreferredFocus={true}
          isLoading={state === 'loading' && !person}
          onRetry={retry}
          testID="person-status"
        />
        {state === 'ready' && titlesShown.length === 0 ? (
          <Text style={styles.empty} testID="person-empty">
            {t('person.noTitles')}
          </Text>
        ) : null}
        <SimilarRow
          cards={cards}
          heading={t('person.inLibrary')}
          items={titlesShown}
          onMenuItem={(item, target) =>
            posterMenu.openMenu('titles', item, target)
          }
          onSelectItem={(item) => onSelectItem?.(item)}
        />
      </ScrollView>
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
  empty: {color: colors.text.muted, fontSize: 11},
});
