import React, {useEffect, useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {
  formatClockTime,
  getChannelSchedule,
  LiveTvChannel,
  LiveTvProgram,
  LiveTvSession,
  programProgress,
} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';
import {colors} from '../../theme';

interface Props {
  /** From the channel list when there is one; shown until the guide answers. */
  channel?: LiveTvChannel;
  channelId: string;
  name: string;
  session: LiveTvSession;
  /** Up and Down change channel, so say so. */
  showChannelHint: boolean;
}

const CLOCK_TICK_MS = 30_000;

/**
 * The live player's info bar: which channel this is, what is on, how far in,
 * and what comes next. It takes the place of the seek bar, which a live
 * channel does not have.
 */
export const LiveChannelBanner = ({
  channel,
  channelId,
  name,
  session,
  showChannelHint,
}: Props) => {
  const [schedule, setSchedule] = useState<{
    current?: LiveTvProgram;
    next?: LiveTvProgram;
  }>({current: channel?.current, next: channel?.next});
  const [now, setNow] = useState(() => Date.now());
  const currentEnd = schedule.current?.endTime;
  // Fetch again once the programme on screen has ended.
  const stale = currentEnd !== undefined && currentEnd <= now;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;

    getChannelSchedule(session, channelId)
      .then((result) => {
        if (active) {
          setSchedule(result);
        }
      })
      .catch((error) => {
        console.warn('[Astra] Unable to load the channel guide:', error);
      });

    return () => {
      active = false;
    };
  }, [channelId, session, stale]);

  const {current, next} = schedule;

  return (
    <View style={styles.banner} testID="live-channel-banner">
      <View style={styles.channelRow}>
        {channel?.imageUrl ? (
          <Image
            resizeMode="contain"
            source={{uri: channel.imageUrl}}
            style={styles.logo}
          />
        ) : null}
        {channel?.number ? (
          <Text style={styles.number}>{channel.number}</Text>
        ) : null}
        <Text numberOfLines={1} style={styles.channelName}>
          {name}
        </Text>
        <View style={styles.liveBadge}>
          <Text style={styles.liveText}>{t('liveTv.live')}</Text>
        </View>
      </View>
      {current ? (
        <>
          <Text numberOfLines={1} style={styles.programme}>
            {[current.name, current.episodeTitle].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.progressRow}>
            <Text style={styles.time}>
              {formatClockTime(current.startTime)}
            </Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.round(
                      programProgress(current, now) * 100,
                    )}%`,
                  },
                ]}
                testID="live-channel-progress"
              />
            </View>
            <Text style={styles.time}>{formatClockTime(current.endTime)}</Text>
          </View>
        </>
      ) : (
        <Text style={styles.programme}>{t('liveTv.noGuide')}</Text>
      )}
      <View style={styles.footer}>
        <Text numberOfLines={1} style={styles.next}>
          {next
            ? `${t('liveTv.nextAt', {
                time: formatClockTime(next.startTime),
              })}  ${next.name}`
            : ''}
        </Text>
        {showChannelHint ? (
          <Text style={styles.hint}>{t('liveTv.changeChannelHint')}</Text>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.scrim.strong,
    bottom: 0,
    left: 0,
    paddingBottom: 22,
    paddingHorizontal: 36,
    paddingTop: 14,
    position: 'absolute',
    right: 0,
  },
  channelName: {
    color: colors.text.primary,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  channelRow: {alignItems: 'center', flexDirection: 'row'},
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  hint: {color: colors.text.muted, fontSize: 10, marginLeft: 12},
  liveBadge: {
    backgroundColor: colors.fill.badge,
    borderRadius: 2,
    marginLeft: 9,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  liveText: {color: colors.text.primary, fontSize: 9, fontWeight: '800'},
  logo: {height: 28, marginRight: 9, width: 48},
  next: {color: colors.text.secondary, flexShrink: 1, fontSize: 11},
  number: {
    color: colors.text.secondary,
    fontSize: 15,
    fontWeight: '700',
    marginRight: 8,
  },
  programme: {
    color: colors.text.body,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 6,
  },
  progressFill: {
    backgroundColor: colors.fill.accent,
    borderRadius: 1.5,
    height: 3,
  },
  progressRow: {alignItems: 'center', flexDirection: 'row', marginTop: 5},
  progressTrack: {
    backgroundColor: colors.fill.track,
    borderRadius: 1.5,
    flex: 1,
    height: 3,
    marginHorizontal: 7,
    overflow: 'hidden',
  },
  time: {color: colors.text.secondary, fontSize: 10},
});
