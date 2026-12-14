import React, {useState} from 'react';
import {StyleSheet, Text} from 'react-native';
import {
  AstraCardArt,
  type AstraCardArtProps,
  AstraPressTarget,
  type AstraPressTargetRef,
  cardImageUrl,
} from '@astra/home-native';
import {audioIdleGate} from '../../services/audioIdleGate';
import {colors} from '../../theme';

import {metric, validationBuild} from '../../services/telemetry/metrics';

const diagnostics: Pick<
  AstraCardArtProps,
  'diagnosticsEnabled' | 'onCardMetrics'
> = validationBuild
  ? {
      diagnosticsEnabled: true,
      onCardMetrics: (event) => metric('card.summary', {...event.nativeEvent}),
    }
  : {};

export const CARD_SIZES = {
  landscape: {width: 176, height: 99},
  poster: {width: 100, height: 150},
  channel: {width: 176, height: 99},
  square: {width: 150, height: 150},
} as const;

export const CARD_GAP = 8;

type CardShape = keyof typeof CARD_SIZES;
export type CardFocusTarget = AstraPressTargetRef & {
  /** Present on the press target; measures the card for the pop-up. */
  measureInWindow?(
    callback: (x: number, y: number, width: number, height: number) => void,
  ): void;
};

interface HomeCardProps {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  /** Scales the native artwork and focus target for dense library grids. */
  imageScale?: number;
  /** Text size of the title and subtitle, where a screen needs them larger. */
  captionSize?: number;
  captionGap?: number;
  shape: CardShape;
  accent: string;
  progress?: number;
  cornerPill?: string;
  countPill?: string;
  blurred?: boolean;
  preferredFocus?: boolean;
  focusRef?: React.Ref<CardFocusTarget>;
  testID?: string;
  onFocus?(): void;
  onBlur?(): void;
  onPress(): void;
  onLongPress?(): void;
}

/** Focus, caption and accessibility in React Native, with native art. */
export const HomeCard = React.memo(function HomeCardView({
  id,
  title,
  subtitle,
  imageUrl,
  imageScale = 1,
  captionSize,
  captionGap,
  shape,
  accent,
  progress,
  cornerPill,
  countPill,
  blurred,
  preferredFocus,
  focusRef,
  testID,
  onFocus,
  onBlur,
  onPress,
  onLongPress,
}: HomeCardProps) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const width = Math.round(CARD_SIZES[shape].width * imageScale);
  const height = Math.round(CARD_SIZES[shape].height * imageScale);
  return (
    <AstraPressTarget
      ref={focusRef}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      hasTVPreferredFocus={preferredFocus}
      onBlur={() => {
        setFocusedId(null);
        onBlur?.();
      }}
      onFocus={() => {
        setFocusedId(id);
        onFocus?.();
      }}
      onPress={() => {
        if (!audioIdleGate.consumeInput()) {
          onPress();
        }
      }}
      onLongPress={
        onLongPress
          ? () => {
              if (!audioIdleGate.consumeInput()) {
                onLongPress();
              }
            }
          : undefined
      }
      style={{width}}
      testID={testID ?? `home-card-${id}`}>
      <AstraCardArt
        {...diagnostics}
        width={width}
        height={height}
        focused={focusedId === id}
        imageUrl={imageUrl ? cardImageUrl(imageUrl, width, height) : undefined}
        accent={accent}
        placeholderColor={colors.surface.card}
        cornerPill={cornerPill}
        countPill={countPill}
        progress={progress}
        blurred={blurred}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.title,
          captionSize ? {fontSize: captionSize} : null,
          captionGap !== undefined ? {marginTop: captionGap} : null,
        ]}>
        {title}
      </Text>
      {subtitle ? (
        <Text
          numberOfLines={1}
          style={[
            styles.subtitle,
            captionSize ? {fontSize: captionSize} : null,
          ]}>
          {subtitle}
        </Text>
      ) : null}
    </AstraPressTarget>
  );
});

const styles = StyleSheet.create({
  title: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  subtitle: {color: colors.text.secondary, fontSize: 11},
});
