import React from 'react';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import type {JellyfinMediaItem, JellyfinPerson} from '../../services/jellyfin';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {useKeepInView} from '../../components/detail/useKeepInView';
import type {CardFocusTarget} from '../HomeScreen/HomeCard';
import {
  CardMap,
  ChannelCard,
  PersonCard,
  ResultCard,
  rowHeader,
} from './ResultCards';
import type {SearchCategory, SearchResults} from './searchModel';

const categoryLabels = {
  movies: 'search.category.movies',
  shows: 'search.category.shows',
  episodes: 'search.category.episodes',
  people: 'search.category.people',
  channels: 'search.category.channels',
  other: 'search.category.other',
} as const;

interface SearchResultsPaneProps {
  /** The term as typed, trimmed. */
  term: string;
  results: SearchResults;
  loading: boolean;
  errorText: string | null;
  hasLiveTv: boolean;
  cards: CardMap;
  /** The pane's first focusable, where Right from the letters lands. */
  firstRef: (node: CardFocusTarget | null) => void;
  onRetry(): void;
  onSelectItem(item: JellyfinMediaItem): void;
  onSelectPerson(person: JellyfinPerson): void;
  onSelectChannel(channel: LiveTvChannel, channels: LiveTvChannel[]): void;
  onMenuItem(item: JellyfinMediaItem, target: CardFocusTarget | null): void;
}

const separator = () => <View style={styles.gap} />;

/** A row per category, each headed by its name and count. */
export const SearchResultsPane = ({
  term,
  results,
  loading,
  errorText,
  hasLiveTv,
  cards,
  firstRef,
  onRetry,
  onSelectItem,
  onSelectPerson,
  onSelectChannel,
  onMenuItem,
}: SearchResultsPaneProps) => {
  const rows = errorText
    ? []
    : results.rows.filter((row) => hasLiveTv || row.category !== 'channels');
  const settled = !loading && !errorText && results.term === term;
  // The pane does not follow focus on the device, so a row that takes focus
  // is brought to the top, with the next row showing below it.
  const keep = useKeepInView();
  const renderCell = (
    category: SearchCategory,
    entry: unknown,
    index: number,
    channels: LiveTvChannel[],
  ) => {
    const first = index === 0 ? firstRef : undefined;
    const onFocus = () => keep.lead(category);
    if (category === 'people') {
      const person = entry as JellyfinPerson;
      return (
        <PersonCard
          firstRef={first}
          onFocus={onFocus}
          onSelect={onSelectPerson}
          person={person}
        />
      );
    }
    if (category === 'channels') {
      const channel = entry as LiveTvChannel;
      return (
        <ChannelCard
          channel={channel}
          firstRef={first}
          onFocus={onFocus}
          onSelect={(picked) => onSelectChannel(picked, channels)}
        />
      );
    }
    return (
      <ResultCard
        cards={cards}
        firstRef={first}
        item={entry as JellyfinMediaItem}
        onFocus={onFocus}
        onMenu={onMenuItem}
        onSelect={onSelectItem}
      />
    );
  };
  return (
    // Down from the last row stays here rather than landing on a key.
    <TVFocusGuideView
      style={styles.guide}
      testID="search-results-guide"
      trapFocusDown>
      <ScrollView
        ref={keep.scrollRef}
        {...keep.scrollProps}
        contentContainerStyle={styles.content}
        testID="search-results">
        {loading ? (
          <Text style={styles.status}>{t('search.searching')}</Text>
        ) : null}
        {errorText ? (
          <View style={styles.errorRow} testID="search-error">
            <Text style={styles.error}>{errorText}</Text>
            <FocusableItem
              focusRef={firstRef}
              onPress={onRetry}
              style={styles.retry}
              testID="search-retry">
              <Text style={styles.retryText}>{t('common.retry')}</Text>
            </FocusableItem>
          </View>
        ) : null}
        {settled && rows.length === 0 ? (
          <Text style={styles.status} testID="search-empty">
            {t('search.noResultsFor', {term})}
          </Text>
        ) : null}
        {rows.map((row, rowIndex) => {
          const channels =
            row.category === 'channels' ? (row.items as LiveTvChannel[]) : [];
          return (
            <View
              key={row.category}
              onLayout={keep.layout(row.category)}
              style={styles.row}
              testID={`search-row-${row.category}`}>
              <Text style={styles.heading}>
                {rowHeader(categoryLabels[row.category], row.items.length)}
              </Text>
              <FlatList
                contentContainerStyle={styles.list}
                data={row.items}
                horizontal
                ItemSeparatorComponent={separator}
                keyExtractor={(entry) => (entry as {id: string}).id}
                renderItem={({item: entry, index}) =>
                  renderCell(
                    row.category,
                    entry,
                    rowIndex === 0 ? index : -1,
                    channels,
                  )
                }
                showsHorizontalScrollIndicator={false}
              />
            </View>
          );
        })}
      </ScrollView>
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  guide: {flex: 1},
  content: {gap: 24, paddingBottom: 48},
  row: {gap: 12},
  heading: {color: colors.text.primary, fontSize: 24, fontWeight: '700'},
  list: {paddingVertical: 8},
  gap: {width: 16},
  status: {color: colors.text.secondary, fontSize: 24},
  errorRow: {alignItems: 'center', flexDirection: 'row', gap: 20},
  error: {color: colors.text.error, fontSize: 24},
  retry: {
    backgroundColor: colors.surface.control,
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  retryText: {color: colors.text.primary, fontSize: 22, fontWeight: '600'},
});
