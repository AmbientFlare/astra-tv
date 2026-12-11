import React from 'react';
import {ActivityIndicator, Text, View} from 'react-native';

import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import {episodeLabel} from './playbackPolicy';
import {styles} from './styles';
import type {EndPrompt} from './types';
import {colors, FOCUS_BORDER_WIDTH, focusStyles} from '../../theme';

/**
 * The panels the player draws over the video. Each one only displays what it
 * is given; none of them touches playback. They take no focus and no keys:
 * the overlay's dispatcher owns both, and the panel highlights the button at
 * `focusIndex`.
 */

/** A button that only shows whether it holds the dispatcher's focus. */
const PanelButton = ({
  children,
  focused,
  testID,
}: React.PropsWithChildren<{focused: boolean; testID?: string}>) => (
  <View
    style={[
      styles.button,
      {borderColor: 'transparent', borderWidth: FOCUS_BORDER_WIDTH},
      focused && focusStyles.control,
    ]}
    testID={testID}>
    {children}
  </View>
);

export const SleepNotice = () => (
  <View style={styles.sleepNotice} testID="player-sleep-notice">
    <Text style={styles.settingsTitle}>{t('player.sleepEnded')}</Text>
    <Text style={styles.startupText}>{t('player.sleepResume')}</Text>
  </View>
);

interface StartupPanelProps {
  /** Why playback could not start, or null while it is still starting. */
  error: string | null;
  /** Which button the dispatcher has focused: 0 Retry, 1 Back; -1 none. */
  focusIndex?: number;
  itemType?: string;
  title: string;
}

export const StartupPanel = ({
  error,
  focusIndex = -1,
  itemType,
  title,
}: StartupPanelProps) => (
  <View style={styles.startupOverlay} testID="player-startup-state">
    <Text numberOfLines={1} style={styles.startupTitle}>
      {title}
    </Text>
    {error === null ? (
      <View style={styles.startupRow}>
        <ActivityIndicator color={colors.text.accent} size="large" />
        <Text style={styles.startupText}>{t('player.startingPlayback')}</Text>
      </View>
    ) : (
      <>
        <Text style={styles.startupText}>
          {itemType === 'Episode'
            ? t('player.couldNotStartEpisode')
            : itemType === 'Movie'
            ? t('player.couldNotStartMovie')
            : t('player.couldNotStartItem')}
        </Text>
        <Text style={styles.startupDetail}>{error}</Text>
        <View style={styles.startupButtons}>
          <PanelButton focused={focusIndex === 0} testID="player-startup-retry">
            <Text style={styles.buttonText}>{t('common.retry')}</Text>
          </PanelButton>
          <PanelButton focused={focusIndex === 1} testID="player-startup-back">
            <Text style={styles.buttonText}>{t('common.back')}</Text>
          </PanelButton>
        </View>
      </>
    )}
  </View>
);

/** "Next Episode" before an episode; "Up next" before anything else. */
const nextLabel = (nextIsEpisode: boolean) =>
  nextIsEpisode ? t('detail.nextEpisode') : t('player.upNext');

interface ExitConfirmProps {
  /** 0 Stay, 1 Leave; -1 none. */
  focusIndex?: number;
}

export const ExitConfirm = ({focusIndex = -1}: ExitConfirmProps) => (
  <View style={styles.exitOverlay} testID="player-exit-confirm">
    <Text style={styles.exitTitle}>{t('player.stopConfirm')}</Text>
    <View style={styles.exitButtons}>
      <PanelButton focused={focusIndex === 0} testID="player-exit-stay">
        <Text style={styles.buttonText}>{t('player.stay')}</Text>
      </PanelButton>
      <PanelButton focused={focusIndex === 1} testID="player-exit-leave">
        <Text style={styles.buttonText}>{t('player.leave')}</Text>
      </PanelButton>
    </View>
  </View>
);

interface CreditsPromptProps {
  /** 0 Skip credits, 1 Next episode; -1 none. */
  focusIndex?: number;
  /** False when what plays next is not an episode, as in a shuffle. */
  nextIsEpisode?: boolean;
  /** False when there is no next episode to offer. */
  hasNext?: boolean;
}

export const CreditsPrompt = ({
  focusIndex = -1,
  hasNext = false,
  nextIsEpisode = true,
}: CreditsPromptProps) => (
  <View style={styles.promptCard} testID="player-credits-prompt">
    <Text style={styles.promptTitle}>{t('player.credits')}</Text>
    <View style={styles.exitButtons}>
      <PanelButton focused={focusIndex === 0} testID="player-skip-credits">
        <Text style={styles.buttonText}>{t('player.skipCredits')}</Text>
      </PanelButton>
      {hasNext ? (
        <PanelButton focused={focusIndex === 1} testID="player-next-episode">
          <Text style={styles.buttonText}>{nextLabel(nextIsEpisode)}</Text>
        </PanelButton>
      ) : null}
    </View>
  </View>
);

interface EndOfEpisodePromptProps {
  /** 0 Play now or Next episode, 1 Cancel or Done; -1 none. */
  focusIndex?: number;
  nextEpisode: JellyfinMediaItem;
  prompt: EndPrompt;
}

export const EndOfEpisodePrompt = ({
  focusIndex = -1,
  nextEpisode,
  prompt,
}: EndOfEpisodePromptProps) => {
  const countdown = prompt.kind === 'countdown';
  const episode = nextEpisode.type === 'Episode';
  return (
    <View style={styles.exitOverlay} testID="player-end-prompt">
      <Text style={styles.exitTitle}>
        {countdown ? t('player.upNext') : t('player.continueWatching')}
      </Text>
      <Text numberOfLines={1} style={styles.promptSubtitle}>
        {episodeLabel(nextEpisode)}
      </Text>
      <Text style={styles.promptHint}>
        {prompt.kind === 'countdown'
          ? t('player.playingIn', {seconds: prompt.remainingSeconds})
          : episode
          ? t('player.pressNextEpisode')
          : t('player.pressUpNext')}
      </Text>
      <View style={styles.exitButtons}>
        <PanelButton
          focused={focusIndex === 0}
          testID={
            countdown ? 'player-up-next-play' : 'player-continue-watching'
          }>
          <Text style={styles.buttonText}>
            {countdown ? t('player.playNow') : nextLabel(episode)}
          </Text>
        </PanelButton>
        <PanelButton
          focused={focusIndex === 1}
          testID={countdown ? 'player-up-next-cancel' : 'player-finished-done'}>
          <Text style={styles.buttonText}>
            {countdown ? t('common.cancel') : t('player.done')}
          </Text>
        </PanelButton>
      </View>
    </View>
  );
};
