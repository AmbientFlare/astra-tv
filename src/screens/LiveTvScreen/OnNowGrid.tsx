import React from 'react';
import {FlashList} from '@shopify/flash-list';
import {StyleSheet, View} from 'react-native';
import {HomeCard} from '../HomeScreen/HomeCard';
import {colors} from '../../theme';
import {
  programProgress,
  type OnNowProgram,
} from '../../services/jellyfin/liveTv';
import {endsLabel} from './onNow';

interface Props {
  programs: OnNowProgram[];
  now: number;
  onNeedMore?: () => void;
  onSelect(program: OnNowProgram): void;
}

export const OnNowGrid = ({programs, now, onSelect, onNeedMore}: Props) => (
  <FlashList
    data={programs}
    onEndReached={onNeedMore}
    keyExtractor={(program) => program.id}
    numColumns={4}
    contentContainerStyle={styles.content}
    renderItem={({item}) => (
      <View style={styles.cell}>
        <HomeCard
          id={`on-now:${item.id}`}
          shape="channel"
          title={item.name || item.episodeTitle || item.channel.name}
          subtitle={`${item.channel.name} · ${endsLabel(item)}`}
          imageUrl={item.imageUrl ?? item.channel.imageUrl}
          accent={colors.fill.accent}
          cornerPill={item.channel.number}
          progress={programProgress(item, now)}
          onPress={() => onSelect(item)}
        />
      </View>
    )}
    showsVerticalScrollIndicator={false}
  />
);

const styles = StyleSheet.create({
  content: {paddingBottom: 12},
  cell: {flex: 1, marginBottom: 10, marginRight: 10},
});
