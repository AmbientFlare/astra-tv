import React, {useMemo} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {DetailHeader} from '../../components/detail/DetailHeader';
import {qualityBadges} from '../../components/detail/qualityBadges';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {episodeInfoParts, episodeLabel, seriesInfoParts} from './seriesModel';

/** Room for the taller of the two layouts, so the page below never jumps. */
const TOP_HEIGHT = 380;

interface SeriesTopProps {
  series: JellyfinMediaItem;
  seasonCount: number;
  /** The focused episode; its details replace the series' while it is set. */
  episode?: JellyfinMediaItem | null;
}

/** The series' logo and facts, or the focused episode's under a small logo. */
export const SeriesTop = ({series, seasonCount, episode}: SeriesTopProps) => {
  const badges = useMemo(
    () => (episode ? qualityBadges(episode) : []),
    [episode],
  );
  if (!episode) {
    return (
      <View style={styles.top} testID="series-top">
        <DetailHeader
          item={series}
          infoParts={seriesInfoParts(series, seasonCount)}
          badges={[]}
          overviewLines={2}
        />
      </View>
    );
  }
  return (
    <View style={styles.top} testID="series-top">
      <DetailHeader
        item={{
          name: series.name,
          logoUrl: series.logoUrl,
          communityRating: episode.communityRating,
          overview: episode.overview,
        }}
        logoSize="small"
        heading={
          <View>
            <Text style={styles.label} testID="series-top-episode-label">
              {episodeLabel(episode)}
            </Text>
            <Text
              numberOfLines={1}
              style={styles.name}
              testID="series-top-episode-name">
              {episode.name}
            </Text>
          </View>
        }
        infoParts={episodeInfoParts(episode, new Date())}
        badges={badges}
        overviewLines={3}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  top: {height: TOP_HEIGHT, justifyContent: 'flex-end'},
  label: {color: colors.text.secondary, fontSize: 20, fontWeight: '700'},
  name: {color: colors.text.primary, fontSize: 32, fontWeight: '700'},
});
