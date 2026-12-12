import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraSettingsNative from './AstraSettingsSpec';
export interface AstraSettingsProps {
  model: string;
  palette: string;
  section: number;
  focusRow: number;
  style?: StyleProp<ViewStyle>;
}
const Base = ({
  model,
  palette,
  section,
  focusRow,
  style,
}: AstraSettingsProps) => (
  <AstraSettingsNative
    model={model}
    palette={palette}
    section={section}
    focusRow={focusRow}
    focusable={false}
    pointerEvents="none"
    style={style}
  />
);
export const AstraSettings = React.memo(Base);
