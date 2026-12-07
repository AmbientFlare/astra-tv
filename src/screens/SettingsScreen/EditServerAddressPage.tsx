import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {TVTextInput} from '../../components/TVTextInput';
import {t} from '../../i18n';
import {verifyServerAddress} from '../../services/jellyfin';
import {normalizeServerUrl} from '../../services/serverUrl';
import {changeServerAddress} from '../../services/storage';
import type {ServerProfile} from '../../services/storage';
import {colors} from '../../theme';
import {MenuRow, Page} from './widgets';
import {styles as shared} from './styles';

/**
 * Change a saved server's address without removing it. The new address is
 * tested first, using a saved sign-in to make sure it is the same server, and
 * the server keeps its name, accounts and sign-ins.
 */
export const EditServerAddressPage = ({
  accounts,
  onBack,
  onSaved,
  serverName,
  serverUrl,
}: {
  accounts: ServerProfile[];
  onBack: () => void;
  onSaved: (newUrl: string, profiles: ServerProfile[]) => void;
  serverName: string;
  serverUrl: string;
}) => {
  const [address, setAddress] = useState(serverUrl);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{error: boolean; text: string}>();

  const testAndSave = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setMessage({error: false, text: t('settings.addressTesting')});
    try {
      const token = accounts.find((a) => a.accessToken)?.accessToken;
      const verified = await verifyServerAddress(address, token);
      if (normalizeServerUrl(verified) === normalizeServerUrl(serverUrl)) {
        setMessage({error: false, text: t('settings.addressUnchanged')});
        return;
      }
      const profiles = await changeServerAddress(serverUrl, verified);
      setMessage({
        error: false,
        text: t('settings.addressSaved', {address: verified}),
      });
      onSaved(verified, profiles);
    } catch (error) {
      setMessage({
        error: true,
        text:
          error instanceof Error && error.message
            ? error.message
            : t('setup.unreachable'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page
      title={t('settings.changeAddress')}
      subtitle={serverName}
      onBack={onBack}>
      <Text style={shared.description}>{t('settings.changeAddressHint')}</Text>
      <View style={styles.field}>
        <TVTextInput
          autoCapitalize="none"
          autoCorrect={false}
          auxOptions={`title:${t('setup.serverUrl')}`}
          inputMode="url"
          inputStyle={styles.inputText}
          keyboardType="url"
          onChangeText={setAddress}
          placeholder="https://jellyfin.example.com"
          placeholderTextColor={colors.text.faint}
          style={styles.input}
          testID="edit-server-address-input"
          value={address}
        />
      </View>
      <MenuRow
        icon="✓"
        title={t('settings.testAndSave')}
        subtitle={t('settings.testAndSaveHint')}
        onPress={() => {
          testAndSave().catch(() => undefined);
        }}
      />
      {message ? (
        <Text
          style={[styles.message, message.error && styles.error]}
          testID="edit-server-address-message">
          {message.text}
        </Text>
      ) : null}
    </Page>
  );
};

const styles = StyleSheet.create({
  field: {
    marginBottom: 14,
    marginTop: 10,
  },
  input: {
    backgroundColor: colors.surface.card,
    borderRadius: 8,
    minHeight: 64,
    paddingHorizontal: 18,
  },
  inputText: {
    color: colors.text.primary,
    fontSize: 24,
  },
  message: {
    color: colors.text.primary,
    fontSize: 22,
    marginTop: 14,
  },
  error: {
    color: colors.text.warning,
  },
});
