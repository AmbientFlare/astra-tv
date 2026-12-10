import React from 'react';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {t} from '../../i18n';
import {colors} from '../../theme';
import type {CardFocusTarget} from '../HomeScreen/HomeCard';
import {CardMap, ResultCard} from './ResultCards';

interface SearchIdlePaneProps {
  recent: string[];
  latest: JellyfinMediaItem[];
  cards: CardMap;
  /** The pane's first focusable, where Right from the letters lands. */
  firstRef: (node: CardFocusTarget | null) => void;
  onPickRecent(term: string): void;
  onClearRecent(): void;
  onSelectItem(item: JellyfinMediaItem): void;
  onMenuItem(item: JellyfinMediaItem, target: CardFocusTarget | null): void;
}

const separator = () => <View style={styles.gap} />;

/** Before anything is typed: recent searches as pills, then what is new. */
export const SearchIdlePane = ({
  recent,
  latest,
  cards,
  firstRef,
  onPickRecent,
  onClearRecent,
  onSelectItem,
  onMenuItem,
}: SearchIdlePaneProps) => (
  <ScrollView contentContainerStyle={styles.content} testID="search-idle">
    {recent.length > 0 ? (
      <View style={styles.section}>
        <Text style={styles.heading}>{t('search.recent')}</Text>
        <View style={styles.pills}>
          {recent.map((term, index) => (
            <FocusableItem
              focusRef={index === 0 ? firstRef : undefined}
              key={term}
              onPress={() => onPickRecent(term)}
              style={styles.pill}
              testID={`search-recent-${term}`}>
              <Text numberOfLines={1} style={styles.pillText}>
                {term}
              </Text>
            </FocusableItem>
          ))}
          <FocusableItem
            onPress={onClearRecent}
            style={styles.pill}
            testID="search-recent-clear">
            <Text style={styles.pillText}>{t('search.clearRecent')}</Text>
          </FocusableItem>
        </View>
      </View>
    ) : null}
    {latest.length > 0 ? (
      <View style={styles.section}>
        <Text style={styles.heading}>{t('search.recentlyAdded')}</Text>
        <FlatList
          contentContainerStyle={styles.list}
          data={latest}
          horizontal
          ItemSeparatorComponent={separator}
          keyExtractor={(item) => item.id}
          renderItem={({item, index}) => (
            <ResultCard
              cards={cards}
              firstRef={
                index === 0 && recent.length === 0 ? firstRef : undefined
              }
              item={item}
              onMenu={onMenuItem}
              onSelect={onSelectItem}
            />
          )}
          showsHorizontalScrollIndicator={false}
        />
      </View>
    ) : null}
  </ScrollView>
);

const styles = StyleSheet.create({
  content: {gap: 20, paddingBottom: 32},
  section: {gap: 8},
  heading: {color: colors.text.primary, fontSize: 18, fontWeight: '700'},
  pills: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  pill: {
    backgroundColor: colors.surface.control,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    maxWidth: 280,
    paddingHorizontal: 18,
  },
  pillText: {color: colors.text.primary, fontSize: 16, fontWeight: '600'},
  list: {paddingVertical: 6},
  gap: {width: 12},
});
