import React, {useState} from 'react';
import {Text, TextInput} from 'react-native';
import {
  configureManualTelemetry,
  telemetryStatus,
} from '../../services/telemetry';
import {t, type MessageKey} from '../../i18n';
import {MenuRow, Page} from './widgets';
import {colors} from '../../theme';

const statusReasonKey = (reason: string): MessageKey => {
  const keys: Record<string, MessageKey> = {
    'not-initialized': 'settings.statusNotInitialized',
    disabled: 'settings.statusDisabled',
    'manual-off': 'settings.statusManualOff',
    'not-configured': 'settings.statusNotConfigured',
    'initialization-failed': 'settings.statusInitializationFailed',
    'manual-gate': 'settings.statusManualGate',
  };
  return keys[reason] ?? 'settings.statusUnknown';
};

export const TelemetryPage = ({onBack}: {onBack: () => void}) => {
  const [telemetryPhrase, setTelemetryPhrase] = useState('');
  const [telemetryMessage, setTelemetryMessage] = useState('');

  const status = telemetryStatus();
  return (
    <Page title={t('settings.developerTelemetry')} onBack={onBack}>
      <Text style={{color: colors.text.primary, fontSize: 11}}>
        {t('settings.developerTelemetryHint')}
      </Text>
      <TextInput
        testID="telemetry-phrase"
        value={telemetryPhrase}
        onChangeText={setTelemetryPhrase}
        placeholder={t('settings.operatorPhrase')}
        placeholderTextColor={colors.text.secondary}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        style={{
          color: colors.text.primary,
          borderColor: colors.border.control,
          borderWidth: 0.5,
          padding: 8,
          fontSize: 12,
        }}
      />
      <MenuRow
        title={t('settings.enableTelemetry')}
        onPress={() => {
          void configureManualTelemetry(telemetryPhrase).then((enabled) => {
            setTelemetryPhrase('');
            setTelemetryMessage(
              enabled
                ? t('settings.telemetryEnabled')
                : t('settings.telemetryEnableFailed'),
            );
          });
        }}
      />
      <MenuRow
        title={t('settings.disableTelemetry')}
        onPress={() => {
          void configureManualTelemetry('').then(() =>
            setTelemetryMessage(t('settings.telemetryStopped')),
          );
        }}
      />
      <Text style={{color: colors.text.primary, fontSize: 11}}>
        {telemetryMessage ||
          (status.armed
            ? t('settings.telemetryEnabled')
            : t(statusReasonKey(status.reason), {value: status.reason}))}
      </Text>
    </Page>
  );
};
