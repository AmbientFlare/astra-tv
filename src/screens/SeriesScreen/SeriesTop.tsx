import React, {useMemo} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {DetailHeader} from '../../components/detail/DetailHeader';
import {qualityBadges} from '../../components/detail/qualityBadges';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {episodeInfoParts, episodeLabel, seriesInfoParts} from './seriesModel';

/**
 * Room for the taller of the two layouts, so the page below never jumps.
 * With the buttons and seasons under it, the episodes start on the first
 * screen; once they are scrolled into view, the lower part of this block
 * stays showing, which is where an episode's details sit.
 */
const TOP_HEIGHT = 260;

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
          <View style={styles.heading}>
            <Text style={styles.label} testID="series-top-episode-label">
              {episodeLabel(episode)}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.name, styles.nameFill]}
              testID="series-top-episode-name">
              {episode.name}
            </Text>
          </View>
        }
        infoParts={episodeInfoParts(episode, new Date())}
        badges={badges}
        overviewLines={2}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  top: {height: TOP_HEIGHT, justifyContent: 'flex-end'},
  // The episode's number and name share a line, so its details fit in the
  // part of this block left showing while the episodes are in view.
  heading: {alignItems: 'baseline', flexDirection: 'row', gap: 12},
  label: {color: colors.text.secondary, fontSize: 20, fontWeight: '700'},
  name: {color: colors.text.primary, fontSize: 28, fontWeight: '700'},
  nameFill: {flexShrink: 1},
});
