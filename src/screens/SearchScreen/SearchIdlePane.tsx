import React from 'react';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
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
  onPickRecent,
  onClearRecent,
  onSelectItem,
  onMenuItem,
}: SearchIdlePaneProps) => (
  <ScrollView contentContainerStyle={styles.content} testID="search-idle">
    {recent.length > 0 ? (
      <View style={styles.section}>
        <Text style={styles.heading}>{t('search.recent')}</Text>
        <TVFocusGuideView style={styles.pills} trapFocusRight>
          {recent.map((term) => (
            <FocusableItem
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
        </TVFocusGuideView>
      </View>
    ) : null}
    {latest.length > 0 ? (
      <View style={styles.section}>
        <Text style={styles.heading}>{t('search.recentlyAdded')}</Text>
        <TVFocusGuideView trapFocusRight>
          <FlatList
            contentContainerStyle={styles.list}
            data={latest}
            horizontal
            ItemSeparatorComponent={separator}
            keyExtractor={(item) => item.id}
            renderItem={({item}) => (
              <ResultCard
                cards={cards}
                item={item}
                onMenu={onMenuItem}
                onSelect={onSelectItem}
              />
            )}
            showsHorizontalScrollIndicator={false}
          />
        </TVFocusGuideView>
      </View>
    ) : null}
  </ScrollView>
);

const styles = StyleSheet.create({
  content: {gap: 14, paddingBottom: 24},
  section: {gap: 6},
  heading: {color: colors.text.primary, fontSize: 13, fontWeight: '700'},
  pills: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  pill: {
    backgroundColor: colors.surface.control,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    maxWidth: 240,
    paddingHorizontal: 14,
  },
  pillText: {color: colors.text.primary, fontSize: 12, fontWeight: '600'},
  list: {paddingVertical: 4},
  gap: {width: 10},
});
