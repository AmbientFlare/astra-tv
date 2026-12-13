import React from 'react';
import {ScrollView, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import {styles} from './styles';

export const Page = ({
  children,
  onBack,
  subtitle,
  title,
  wide,
}: React.PropsWithChildren<{
  onBack?: () => void;
  subtitle?: string;
  title: string;
  /** Use the full screen width, for pages read rather than navigated. */
  wide?: boolean;
}>) => (
  <ScrollView style={styles.screen} testID="settings-screen">
    <Text style={styles.title}>{title}</Text>
    {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    <FocusableItem
      onPress={onBack}
      style={styles.backButton}
      testID="settings-back-button">
      <Text style={styles.backText}>{t('common.back')}</Text>
    </FocusableItem>
    <View style={wide ? styles.wideGroup : styles.group}>{children}</View>
  </ScrollView>
);

export const SwitchMark = ({value}: {value: boolean}) => (
  <View
    accessibilityLabel={t(value ? 'settings.on' : 'settings.off')}
    style={[styles.track, value && styles.trackOn]}>
    <View style={styles.knob} />
  </View>
);

export const MenuRow = ({
  checked,
  danger,
  onPress,
  preferred,
  subtitle,
  title,
}: {
  checked?: boolean;
  danger?: boolean;
  onPress?: () => void;
  preferred?: boolean;
  subtitle?: string;
  title: string;
}) => (
  <FocusableItem
    focus={danger ? 'danger' : undefined}
    hasTVPreferredFocus={preferred}
    onPress={onPress}
    style={styles.menuRow}
    testID={`settings-${title}`}>
    {checked !== undefined ? <SwitchMark value={checked} /> : null}
    <View style={styles.rowCopy}>
      <Text style={styles.rowText}>{title}</Text>
      {subtitle ? <Text style={styles.rowValue}>{subtitle}</Text> : null}
    </View>
  </FocusableItem>
);

export const DangerRow = (props: Parameters<typeof MenuRow>[0]) => (
  <MenuRow {...props} danger />
);

export const ToggleRow = ({
  onToggle,
  subtitle,
  title,
  value,
}: {
  onToggle: () => void;
  subtitle?: string;
  title: string;
  value: boolean;
}) => (
  <FocusableItem
    onPress={onToggle}
    style={styles.menuRow}
    testID={`settings-toggle-${title}`}>
    <SwitchMark value={value} />
    <View style={styles.rowCopy}>
      <Text style={styles.rowText}>{title}</Text>
      {subtitle ? <Text style={styles.rowValue}>{subtitle}</Text> : null}
    </View>
  </FocusableItem>
);

export const ConfirmDialog = ({
  body,
  onCancel,
  onConfirm,
  title,
}: {
  body: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}) => (
  <View style={styles.confirmOverlay}>
    <View style={styles.confirmDialog}>
      <Text style={styles.confirmTitle}>{title}</Text>
      <Text style={styles.confirmBody}>{body}</Text>
      <TVFocusGuideView style={styles.confirmActions}>
        <FocusableItem
          hasTVPreferredFocus
          onPress={onCancel}
          style={styles.confirmButton}>
          <Text style={styles.backText}>{t('common.cancel')}</Text>
        </FocusableItem>
        <FocusableItem
          focus="danger"
          onPress={onConfirm}
          style={[styles.confirmButton, styles.dangerButton]}>
          <Text style={styles.backText}>{t('common.confirm')}</Text>
        </FocusableItem>
      </TVFocusGuideView>
    </View>
  </View>
);
