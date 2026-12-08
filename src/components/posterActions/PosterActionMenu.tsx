import React, {useEffect, useRef, useState} from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';

import {colors} from '../../theme';
import type {PosterAction, PosterActionId} from './actions';

/** The poster's place on screen, in dp. */
export interface PosterAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PosterActionMenuProps {
  actions: PosterAction[];
  anchor: PosterAnchor;
  onSelect: (id: PosterActionId) => void;
  onClose: () => void;
}

const PANEL_WIDTH = 250;
const GAP = 16;
const MARGIN = 24;
const ROW_HEIGHT = 56;
const PANEL_PADDING = 16;

/**
 * The action list beside a focused poster, over a dimmed screen. The caller
 * draws the poster again above the scrim. Back closes it.
 */
export const PosterActionMenu = ({
  actions,
  anchor,
  onClose,
  onSelect,
}: PosterActionMenuProps) => {
  const keplerBackHandler = useKeplerBackHandler();
  const {height: screenHeight, width: screenWidth} = useWindowDimensions();
  const firstRef = useRef<any>(null);
  const [focusedId, setFocusedId] = useState<PosterActionId | null>(null);

  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose();
        return true;
      },
    );

    return () => subscription.remove();
  }, [keplerBackHandler, onClose]);

  // The poster behind the menu still holds focus when it opens, and
  // hasTVPreferredFocus alone does not take it.
  useEffect(() => {
    const timer = setTimeout(() => firstRef.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);

  const right = anchor.x + anchor.width + GAP;
  const left = Math.max(
    MARGIN,
    right + PANEL_WIDTH <= screenWidth ? right : anchor.x - GAP - PANEL_WIDTH,
  );
  const panelHeight = actions.length * ROW_HEIGHT + PANEL_PADDING;
  const top = Math.max(
    MARGIN,
    Math.min(anchor.y, screenHeight - MARGIN - panelHeight),
  );

  return (
    <View style={styles.scrim} testID="poster-action-scrim">
      <TVFocusGuideView
        autoFocus
        style={[styles.panel, {left, top}]}
        testID="poster-action-menu"
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp>
        {actions.map((action, index) => {
          const focused = focusedId === action.id;

          return (
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={1}
              hasTVPreferredFocus={index === 0}
              key={action.id}
              ref={index === 0 ? firstRef : undefined}
              onBlur={() => setFocusedId(null)}
              onFocus={() => setFocusedId(action.id)}
              onPress={() => onSelect(action.id)}
              style={[styles.row, focused && styles.rowFocused]}
              testID={`poster-action-${action.id}`}>
              <Text
                numberOfLines={1}
                style={[styles.label, focused && styles.labelFocused]}>
                {action.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim.dim,
  },
  panel: {
    backgroundColor: colors.surface.glass,
    borderRadius: 14,
    paddingVertical: 8,
    position: 'absolute',
    width: PANEL_WIDTH,
  },
  row: {
    borderRadius: 28,
    justifyContent: 'center',
    marginHorizontal: 8,
    minHeight: 56,
    paddingHorizontal: 16,
  },
  rowFocused: {backgroundColor: colors.surface.pill},
  label: {color: colors.text.body, fontSize: 22},
  labelFocused: {color: colors.text.onAccent, fontWeight: '700'},
});
