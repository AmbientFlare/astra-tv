import React, {useState} from 'react';
import {Text, TextInput} from 'react-native';
import {
  configureManualTelemetry,
  telemetryStatus,
} from '../../services/telemetry';
import {MenuRow, Page} from './widgets';
import {colors} from '../../theme';

/**
 * Operator-only. Telemetry is off for everyone until the operator phrase is
 * entered on a test device, and it stays off on a build made without the
 * operator configuration.
 */
export const TelemetryPage = ({onBack}: {onBack: () => void}) => {
  const [telemetryPhrase, setTelemetryPhrase] = useState('');
  const [telemetryMessage, setTelemetryMessage] = useState('');

  const status = telemetryStatus();
  return (
    <Page title="Developer telemetry" onBack={onBack}>
      <Text style={{color: colors.text.primary, fontSize: 11}}>
        Off by default. Enabling sends viewing diagnostics to the configured
        operator collector. Enter the operator phrase only on your own test
        device. Logs contain private viewing information.
      </Text>
      <TextInput
        testID="telemetry-phrase"
        value={telemetryPhrase}
        onChangeText={setTelemetryPhrase}
        placeholder="Operator phrase"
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
        title="Enable on this device"
        onPress={() => {
          void configureManualTelemetry(telemetryPhrase).then((enabled) => {
            setTelemetryPhrase('');
            setTelemetryMessage(
              enabled
                ? 'Enabled on this device.'
                : 'Not enabled: check phrase and build configuration.',
            );
          });
        }}
      />
      <MenuRow
        title="Disable telemetry"
        onPress={() => {
          void configureManualTelemetry('').then(() =>
            setTelemetryMessage('Telemetry stopped.'),
          );
        }}
      />
      <Text style={{color: colors.text.primary, fontSize: 11}}>
        {telemetryMessage || telemetryStatus().reason}
      </Text>
    </Page>
  );
};
