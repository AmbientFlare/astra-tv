import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraOnboardingNative from './AstraOnboardingSpec';

/**
 * Every onboarding page, drawn natively from a page description. JS owns the
 * flow and the remote keys; this view only draws the page it is given and
 * animates between pages, focus moves and accent changes.
 */
export interface AstraOnboardingProps {
  model: string;
  palette: string;
  page: string;
  focus: number;
  direction: number;
  style?: StyleProp<ViewStyle>;
}

const Base = ({
  model,
  palette,
  page,
  focus,
  direction,
  style,
}: AstraOnboardingProps) => (
  <AstraOnboardingNative
    model={model}
    palette={palette}
    page={page}
    focus={focus}
    direction={direction}
    focusable={false}
    pointerEvents="none"
    style={style}
  />
);

export const AstraOnboarding = React.memo(Base);
