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
  useTVEventHandler,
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
  /** Where the layer holding the menu starts in the window. */
  origin?: {x: number; y: number};
  onSelect: (id: PosterActionId) => void;
  onClose: () => void;
}

const PANEL_WIDTH = 340;
const GAP = 16;
const MARGIN = 24;
const NO_OFFSET = {x: 0, y: 0};
const ROW_HEIGHT = 56;
const PANEL_PADDING = 16;
/** Select key-downs closer together than this are one held press. */
const REPEAT_GAP_MS = 250;

/**
 * The action list beside a focused poster, over a dimmed screen. The caller
 * draws the poster again above the scrim. Back closes it.
 */
export const PosterActionMenu = ({
  actions,
  anchor,
  origin = NO_OFFSET,
  onClose,
  onSelect,
}: PosterActionMenuProps) => {
  const keplerBackHandler = useKeplerBackHandler();
  const {height: screenHeight, width: screenWidth} = useWindowDimensions();
  const firstRef = useRef<any>(null);
  const [focusedId, setFocusedId] = useState<PosterActionId | null>(null);
  // A hold on Select opens the menu while the key is still down, and its
  // release would press the first row. A row takes a press only after a
  // Select key-down that is not part of a held press: one that comes a
  // moment after the last Select event, counting the opening as one.
  const lastSelectAt = useRef(Date.now());
  const freshSelect = useRef(false);

  useTVEventHandler((event?: {eventType?: string; eventKeyAction?: number}) => {
    const type = event?.eventType ?? '';
    const key = type.replace(/_up$/, '');
    if (key !== 'select' && key !== 'enter') return;
    const now = Date.now();
    const isUp = event?.eventKeyAction === 1 || type.endsWith('_up');
    if (!isUp && now - lastSelectAt.current >= REPEAT_GAP_MS) {
      freshSelect.current = true;
    }
    lastSelectAt.current = now;
  });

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
        style={[styles.panel, {left: left - origin.x, top: top - origin.y}]}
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
              onPress={() => {
                if (!freshSelect.current) return;
                freshSelect.current = false;
                onSelect(action.id);
              }}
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
