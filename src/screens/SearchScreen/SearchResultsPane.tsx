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
    const onFocus = () => keep.lead(category);
    if (category === 'people') {
      const person = entry as JellyfinPerson;
      return (
        <PersonCard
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
          onFocus={onFocus}
          onSelect={(picked) => onSelectChannel(picked, channels)}
        />
      );
    }
    return (
      <ResultCard
        cards={cards}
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
              <TVFocusGuideView trapFocusRight>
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
              </TVFocusGuideView>
            </View>
          );
        })}
      </ScrollView>
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  guide: {flex: 1},
  content: {gap: 12, paddingBottom: 24},
  row: {gap: 6},
  heading: {color: colors.text.primary, fontSize: 13, fontWeight: '700'},
  list: {paddingVertical: 4},
  gap: {width: 10},
  status: {color: colors.text.secondary, fontSize: 13},
  errorRow: {alignItems: 'center', flexDirection: 'row', gap: 10},
  error: {color: colors.text.error, fontSize: 13},
  retry: {
    backgroundColor: colors.surface.control,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  retryText: {color: colors.text.primary, fontSize: 12, fontWeight: '600'},
});
