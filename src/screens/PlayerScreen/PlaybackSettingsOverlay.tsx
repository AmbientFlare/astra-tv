import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import type {JellyfinStreamInfo} from '../../services/jellyfin';
import {SLEEP_TIMER_MINUTES, SleepTimerChoice} from '../../services/sleepTimer';
import {t} from '../../i18n';
import {colors, focusStyles} from '../../theme';

// Only track selection lives in-player; quality/speed/chapters were removed
// deliberately — chapters ride the FF/RW keys, and quality is meant to be
// configured outside the playback window.
//
// It only displays: the overlay's dispatcher owns focus and keys, and the row
// at `focusColumn` and `focusRow` (the order optionsModel lists them in) is
// drawn focused.
export const PlaybackSettingsOverlay = ({
  focusColumn = -1,
  focusRow = -1,
  isEpisode = false,
  selectedAudioIndex,
  selectedSubtitleIndex,
  showStats,
  showTraces,
  sleepMinutesLeft,
  sleepTimer = null,
  streamInfo,
}: {
  /** Column of the focused row (0 Audio .. 3 Diagnostics); -1 for none. */
  focusColumn?: number;
  /** Row within that column. */
  focusRow?: number;
  isEpisode?: boolean;
  selectedAudioIndex?: number;
  selectedSubtitleIndex?: number;
  showStats: boolean;
  showTraces: boolean;
  sleepMinutesLeft?: number;
  sleepTimer?: SleepTimerChoice;
  streamInfo: JellyfinStreamInfo;
}) => (
  <View style={styles.settingsOverlay} testID="player-settings-overlay">
    <Text style={styles.settingsTitle}>{t('player.options')}</Text>
    <Text style={styles.settingsStreamInfo}>
      {[
        streamInfo.width && streamInfo.height
          ? `${streamInfo.width}x${streamInfo.height}`
          : undefined,
        streamInfo.bitrate
          ? `${(streamInfo.bitrate / 1000000).toFixed(1)} Mbps`
          : undefined,
        streamInfo.playMethod,
      ]
        .filter(Boolean)
        .join('  •  ')}
    </Text>
    <View style={styles.settingsGrid}>
      <SettingsColumn title={t('media.audio')}>
        {streamInfo.audioTracks.length ? (
          streamInfo.audioTracks.map((track, row) => (
            <SettingsButton
              key={track.id}
              focused={focusColumn === 0 && focusRow === row}
              label={track.title}
              selected={track.index === selectedAudioIndex}
            />
          ))
        ) : (
          <Text style={styles.settingsEmpty}>{t('player.defaultAudio')}</Text>
        )}
      </SettingsColumn>
      <SettingsColumn title={t('player.subtitles')}>
        <SettingsButton
          focused={focusColumn === 1 && focusRow === 0}
          label={t('player.off')}
          selected={selectedSubtitleIndex === undefined}
        />
        {streamInfo.subtitleTracks.map((track, row) => (
          <SettingsButton
            key={track.id}
            focused={focusColumn === 1 && focusRow === row + 1}
            // A release with twenty tracks mixes formats Astra draws itself
            // with picture-based ones the server has to paint into the video.
            // Those cost very different things to pick, and nothing in the
            // track title says which is which, so the badge does.
            badge={
              track.burnInRequired
                ? {label: t('player.reloads'), tone: 'reload'}
                : {label: t('player.instant'), tone: 'instant'}
            }
            label={track.title}
            selected={track.index === selectedSubtitleIndex}
          />
        ))}
        <Text style={styles.settingsHint}>{t('player.subtitleBadgeHint')}</Text>
      </SettingsColumn>
      {
        <SettingsColumn title={t('player.sleepTimer')}>
          <SettingsButton
            focused={focusColumn === 2 && focusRow === 0}
            label={t('player.off')}
            selected={sleepTimer === null}
          />
          {SLEEP_TIMER_MINUTES.map((minutes, row) => (
            <SettingsButton
              key={minutes}
              focused={focusColumn === 2 && focusRow === row + 1}
              label={t('player.sleepMinutes', {minutes})}
              selected={sleepTimer === minutes}
            />
          ))}
          <SettingsButton
            focused={
              focusColumn === 2 && focusRow === SLEEP_TIMER_MINUTES.length + 1
            }
            label={
              isEpisode
                ? t('player.sleepEndOfEpisode')
                : t('player.sleepEndOfVideo')
            }
            selected={sleepTimer === 'endOfItem'}
          />
          <Text style={styles.settingsHint}>
            {sleepMinutesLeft !== undefined
              ? t('player.sleepPausesIn', {minutes: sleepMinutesLeft})
              : sleepTimer === 'endOfItem'
              ? t('player.sleepPausesAtEnd')
              : t('player.sleepHint')}
          </Text>
        </SettingsColumn>
      }
      <SettingsColumn title={t('player.diagnostics')}>
        <SettingsButton
          focused={focusColumn === 3 && focusRow === 0}
          label={`${t('settings.statsForNerds')}: ${
            showStats ? t('player.on') : t('player.off')
          }`}
          selected={showStats}
        />
        <SettingsButton
          focused={focusColumn === 3 && focusRow === 1}
          label={`${t('settings.statsWithLogs')}: ${
            showTraces ? t('player.on') : t('player.off')
          }`}
          selected={showTraces}
        />
        <Text style={styles.settingsHint}>{t('player.diagnosticsHint')}</Text>
      </SettingsColumn>
    </View>
  </View>
);

const SettingsColumn = ({
  children,
  title,
}: React.PropsWithChildren<{title: string}>) => (
  <View style={styles.settingsColumn}>
    <Text style={styles.settingsHeading}>{title}</Text>
    <ScrollView
      showsVerticalScrollIndicator={true}
      style={styles.settingsColumnScroller}>
      {children}
    </ScrollView>
  </View>
);

const SettingsButton = ({
  badge,
  focused = false,
  label,
  selected = false,
}: {
  badge?: {label: string; tone: 'instant' | 'reload'};
  focused?: boolean;
  label: string;
  selected?: boolean;
}) => (
  <View
    style={[
      styles.settingsButton,
      selected && styles.settingsButtonSelected,
      focused && focusStyles.control,
    ]}>
    <View style={[styles.radioCircle, selected && styles.radioCircleSelected]}>
      {selected ? <View style={styles.radioDot} /> : null}
    </View>
    <Text numberOfLines={1} style={styles.settingsButtonText}>
      {label}
    </Text>
    {badge ? (
      <Text
        style={[
          styles.settingsButtonBadge,
          badge.tone === 'instant'
            ? styles.settingsButtonBadgeInstant
            : styles.settingsButtonBadgeReload,
        ]}>
        {badge.label}
      </Text>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  settingsOverlay: {
    position: 'absolute',
    top: 22,
    left: 26,
    right: 26,
    maxHeight: 335,
    borderRadius: 4,
    backgroundColor: colors.scrim.panel,
    padding: 12,
  },
  settingsTitle: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  settingsStreamInfo: {
    color: colors.text.success,
    fontSize: 11,
    marginBottom: 8,
  },
  settingsGrid: {
    flexDirection: 'row',
    gap: 9,
  },
  settingsColumn: {
    flex: 1,
    marginBottom: 9,
  },
  settingsColumnScroller: {
    maxHeight: 275,
  },
  settingsHeading: {
    color: colors.text.accentSoft,
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 4,
  },
  settingsButton: {
    alignItems: 'center',
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    flexDirection: 'row',
    minHeight: 22,
    marginBottom: 4,
    paddingHorizontal: 6,
  },
  settingsButtonSelected: {
    backgroundColor: colors.surface.selected,
  },
  settingsButtonText: {
    color: colors.text.primary,
    flexShrink: 1,
    fontSize: 9,
    fontWeight: '700',
  },
  settingsButtonBadge: {
    borderRadius: 2,
    fontSize: 6.5,
    fontWeight: '700',
    marginLeft: 'auto',
    overflow: 'hidden',
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  settingsButtonBadgeInstant: {
    backgroundColor: colors.surface.success,
    color: colors.text.success,
  },
  settingsButtonBadgeReload: {
    backgroundColor: colors.surface.danger,
    color: colors.text.error,
  },
  radioCircle: {
    alignItems: 'center',
    borderColor: colors.border.control,
    borderRadius: 4.5,
    borderWidth: 1,
    height: 9,
    justifyContent: 'center',
    marginRight: 4.5,
    width: 9,
  },
  radioCircleSelected: {
    borderColor: colors.border.focus,
  },
  radioDot: {
    backgroundColor: colors.fill.accent,
    borderRadius: 2,
    height: 4,
    width: 4,
  },
  settingsEmpty: {
    color: colors.text.secondary,
    fontSize: 9,
  },
  settingsHint: {
    color: colors.text.secondary,
    fontSize: 8,
    lineHeight: 11,
  },
});
