import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import {colors} from '../../theme';

export interface PanelAction<Key extends string> {
  key: Key;
  label: string;
}

interface Props<Key extends string> {
  actions: PanelAction<Key>[];
  meta?: string;
  /** Resolves once the server has the change; rejects if it refused. */
  onAction: (key: Key) => Promise<void>;
  onClose: () => void;
  overview?: string;
  /** A line in red above the buttons, such as what is set to record. */
  status?: string;
  /** Prefix for the panel's test ids: `${testID}` and `${testID}-${key}`. */
  testID: string;
  title: string;
}

/**
 * A pop-up over the Live TV screen with a row of choices. Focus stays inside
 * it, and Back closes it.
 */
export const ActionPanel = <Key extends string>({
  actions,
  meta,
  onAction,
  onClose,
  overview,
  status,
  testID,
  title,
}: Props<Key>) => {
  const keplerBackHandler = useKeplerBackHandler();
  const firstRef = useRef<any>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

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

  // Whatever opened the panel still holds focus when it appears.
  useEffect(() => {
    const timer = setTimeout(() => firstRef.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);

  const run = async (key: Key) => {
    if (busy) {
      return;
    }

    setBusy(true);
    setFailed(false);

    try {
      await onAction(key);
    } catch {
      setFailed(true);
    }

    setBusy(false);
  };

  return (
    <View style={styles.overlay} testID={testID}>
      <TVFocusGuideView
        autoFocus
        style={styles.dialog}
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp>
        <Text numberOfLines={2} style={styles.title}>
          {title}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={styles.meta}>
            {meta}
          </Text>
        ) : null}
        {overview ? (
          <Text numberOfLines={3} style={styles.overview}>
            {overview}
          </Text>
        ) : null}
        <Text style={styles.status}>{status ?? ''}</Text>
        <TVFocusGuideView style={styles.buttons}>
          {actions.map((action, index) => (
            <PanelButton
              focusRef={index === 0 ? firstRef : undefined}
              key={action.key}
              label={action.label}
              onPress={() => run(action.key)}
              testID={`${testID}-${action.key}`}
            />
          ))}
        </TVFocusGuideView>
        {failed ? (
          <Text style={styles.error}>{t('liveTv.record.failed')}</Text>
        ) : null}
      </TVFocusGuideView>
    </View>
  );
};

const PanelButton = ({
  focusRef,
  label,
  onPress,
  testID,
}: {
  focusRef?: React.MutableRefObject<any>;
  label: string;
  onPress: () => void;
  testID: string;
}) => {
  return (
    <FocusableItem
      focusRef={focusRef}
      hasTVPreferredFocus={Boolean(focusRef)}
      onPress={onPress}
      style={styles.button}
      testID={testID}>
      <Text style={styles.buttonText}>{label}</Text>
    </FocusableItem>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.scrim.strong,
    justifyContent: 'center',
  },
  dialog: {
    backgroundColor: colors.surface.sunken,
    borderRadius: 6,
    padding: 18,
    width: 410,
  },
  title: {color: colors.text.primary, fontSize: 16, fontWeight: '700'},
  meta: {color: colors.text.muted, fontSize: 9, marginTop: 4},
  overview: {color: colors.text.secondary, fontSize: 9, marginTop: 7},
  status: {
    color: colors.text.live,
    fontSize: 9,
    fontWeight: '600',
    marginTop: 7,
  },
  buttons: {flexDirection: 'row', gap: 8, marginTop: 9},
  button: {
    backgroundColor: colors.surface.raised,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  buttonText: {color: colors.text.primary, fontSize: 10, fontWeight: '600'},
  error: {color: colors.text.error, fontSize: 9, marginTop: 7},
});
