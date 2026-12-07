import React, {useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';

import {FocusableItem} from '../../components/FocusableItem';
import {
  VideoTranscodeCapability,
  updateServerCapabilities,
} from '../../services/serverCapabilities';
import {writePlaybackPreferences} from '../../services/storage';
import {
  CapabilityChoice,
  audioChannelChoices,
  videoTranscodeChoices,
} from './questions';
import {t} from '../../i18n';
import {colors} from '../../theme';

interface ServerCapabilitiesScreenProps {
  onDone: () => void;
  serverId: string;
  serverName: string;
}

type Step = 'video' | 'audio';

/**
 * The questions Astra cannot answer for itself, asked once per server.
 *
 * Everything the device can measure is measured instead of asked -- HDR
 * support comes from the `media.hdr` probe and bandwidth from the player's own
 * estimate, both of which beat a guess made with a remote control. What is
 * left is the two facts that live outside the device: what the server can do,
 * and what the room is plugged into.
 */
export const ServerCapabilitiesScreen = ({
  onDone,
  serverId,
  serverName,
}: ServerCapabilitiesScreenProps) => {
  const [step, setStep] = useState<Step>('video');
  const [saving, setSaving] = useState(false);

  const chooseVideo = (value: VideoTranscodeCapability) => {
    void updateServerCapabilities(serverId, {
      videoTranscode: value,
      // "I don't know" is an answer, but it is not a claim, so it stays
      // sourced as a default and detection may overwrite it without ever
      // counting as a contradiction worth reporting.
      videoTranscodeSource: value === 'unknown' ? 'default' : 'stated',
      // A storage failure must not strand anyone on the first question, so
      // the step advances either way; the fallback path still discovers an
      // unusable server on its own.
    }).catch(() => undefined);
    setStep('audio');
  };

  const chooseAudio = (value: 2 | 6) => {
    if (saving) {
      return;
    }
    setSaving(true);
    void Promise.all([
      updateServerCapabilities(serverId, {
        maxAudioChannels: value,
        maxAudioChannelsSource: 'stated',
        interviewCompleted: true,
      }),
      // Applied to the live profile as well as remembered against this
      // server, so the choice takes effect without waiting for a reconnect.
      writePlaybackPreferences({maxAudioChannels: value}),
    ])
      .catch(() => undefined)
      .finally(onDone);
  };

  const question =
    step === 'video'
      ? {
          title: t('capabilities.videoTitle'),
          body: t('capabilities.videoBody', {name: serverName}),
        }
      : {
          title: t('capabilities.audioTitle'),
          body: t('capabilities.audioBody'),
        };

  const renderChoice = <Value,>(
    choice: CapabilityChoice<Value>,
    index: number,
    onSelect: (value: Value) => void,
  ) => (
    <FocusableItem
      hasTVPreferredFocus={index === 0}
      key={String(choice.value)}
      onPress={() => onSelect(choice.value)}
      style={styles.choice}
      testID={`capability-choice-${String(choice.value)}`}>
      <Text style={styles.choiceLabel}>{choice.label}</Text>
      <Text style={styles.choiceDetail}>{choice.detail}</Text>
    </FocusableItem>
  );

  return (
    <View style={styles.screen} testID="server-capabilities-screen">
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.step}>
          {t('capabilities.stepOf', {step: step === 'video' ? 1 : 2, total: 2})}
        </Text>
        <Text style={styles.title}>{question.title}</Text>
        <Text style={styles.body}>{question.body}</Text>
        <TVFocusGuideView style={styles.choices}>
          {step === 'video'
            ? videoTranscodeChoices().map((choice, index) =>
                renderChoice(choice, index, chooseVideo),
              )
            : audioChannelChoices().map((choice, index) =>
                renderChoice(choice, index, chooseAudio),
              )}
        </TVFocusGuideView>
        <Text style={styles.footnote}>{t('capabilities.footnote')}</Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.surface.screen,
    flex: 1,
  },
  content: {
    paddingHorizontal: 32,
    paddingVertical: 24,
  },
  step: {
    color: colors.text.muted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  title: {
    color: colors.text.primary,
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 5,
  },
  body: {
    color: colors.text.secondary,
    fontSize: 10.5,
    lineHeight: 14.5,
    marginBottom: 14,
    maxWidth: 450,
  },
  choices: {
    gap: 6,
  },
  choice: {
    backgroundColor: colors.surface.control,
    borderRadius: 5,
    justifyContent: 'center',
    maxWidth: 450,
    minHeight: 44,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  choiceLabel: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  choiceDetail: {
    color: colors.text.secondary,
    fontSize: 9,
    lineHeight: 12,
    marginTop: 2,
  },
  footnote: {
    color: colors.text.muted,
    fontSize: 8.5,
    lineHeight: 11.5,
    marginTop: 14,
    maxWidth: 450,
  },
});
