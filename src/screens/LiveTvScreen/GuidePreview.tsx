import React from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {AstraStage} from '@astra/home-native';
import type {StageItemLike} from '@astra/home-native';
import {
  formatClockTime,
  LiveTvChannel,
  LiveTvProgram,
} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';
import {colors} from '../../theme';

export interface GuidePreviewProps {
  channel: LiveTvChannel | null;
  program: LiveTvProgram | null;
  now: number;
  loading?: boolean;
  accent?: string;
}

/** Preview strip for the currently focused guide programme. */
export const GuidePreview = ({
  channel,
  program,
  now,
  loading = false,
  accent = colors.fill.accent,
}: GuidePreviewProps) => {
  const title = program?.episodeTitle || program?.name || t('liveTv.noGuide');
  const time = program
    ? `${formatClockTime(program.startTime)} – ${formatClockTime(
        program.endTime,
      )}`
    : '';
  const item: StageItemLike | null = program
    ? {
        id: program.id,
        title,
        year: time,
        badges: [],
        spoilerMasked: false,
      }
    : null;
  const live = Boolean(
    program && program.startTime <= now && now < program.endTime,
  );
  const upcoming = Boolean(program && program.startTime > now);

  return (
    <View style={styles.preview} testID="guide-preview">
      <AstraStage
        item={item}
        prefetchUrls={[]}
        variant="strip"
        accent={accent}
        notice={null}
      />
      <View style={styles.details}>
        <View style={styles.heading}>
          <Text style={styles.channel} numberOfLines={1}>
            {channel
              ? [channel.number, channel.name].filter(Boolean).join(' · ')
              : ''}
          </Text>
          {live || upcoming ? (
            <View style={[styles.pill, live && styles.livePill]}>
              <Text style={styles.pillText}>
                {live ? t('liveTv.live') : 'NEW'}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.time} numberOfLines={1}>
          {time}
        </Text>
        {loading ? (
          <ActivityIndicator size="small" style={styles.loading} />
        ) : (
          <Text style={styles.synopsis} numberOfLines={2}>
            {program?.overview ?? ''}
          </Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  preview: {
    height: 119,
    overflow: 'hidden',
  },
  details: {
    height: 79,
    paddingHorizontal: 12,
    paddingTop: 3,
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  channel: {
    color: colors.text.muted,
    flex: 1,
    fontSize: 9,
    fontWeight: '700',
  },
  pill: {
    backgroundColor: colors.surface.control,
    borderRadius: 3,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  livePill: {
    backgroundColor: colors.fill.live,
  },
  pillText: {
    color: colors.text.primary,
    fontSize: 8,
    fontWeight: '900',
  },
  time: {
    color: colors.text.secondary,
    fontSize: 9,
    marginTop: 1,
  },
  synopsis: {
    color: colors.text.body,
    fontSize: 9,
    lineHeight: 12,
    marginTop: 2,
  },
  loading: {
    alignSelf: 'flex-start',
    marginTop: 5,
  },
});
