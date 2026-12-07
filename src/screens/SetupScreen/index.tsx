import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Keyboard, StyleSheet, Text, View} from 'react-native';
import {TextInput, TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {TailscaleSignIn} from '../../components/TailscaleSignIn';
import {TVTextInput} from '../../components/TVTextInput';
import {
  DEV_PASSWORD,
  DEV_SERVER_URL,
  DEV_USERNAME,
} from '../../config/devCredentials';
import {
  authenticate,
  authenticateWithQuickConnect,
  connect,
  DiscoveredServer,
  discoverServers,
  initiateQuickConnect,
  isQuickConnectEnabled,
  JellyfinAuthResult,
  JellyfinServerInfo,
  pollQuickConnect,
} from '../../services/jellyfin';
import {getLocalSubnetPrefixes} from '../../services/network';
import {
  ServerProfile,
  ServerType,
  upsertServerProfile,
} from '../../services/storage';
import {cleartextMediaMessage, isCleartextUrl} from '../../services/serverUrl';
import {
  connectTailnet,
  tailnetAvailable,
  tailnetNeedsSignIn,
} from '../../services/tailnet';
import {t} from '../../i18n';
import {
  countUsage,
  setupFailKind,
} from '../../services/telemetry/playbackStats';
import {colors} from '../../theme';

const serverTypes: ServerType[] = ['jellyfin', 'emby'];
type WizardStep =
  | 'serverType'
  | 'server'
  | 'tailscale'
  | 'authMethod'
  | 'code'
  | 'password';

const QUICK_CONNECT_POLL_MS = 3000;

interface SetupScreenProps {
  onConnected?: (profile: ServerProfile) => void;
}

export const SetupScreen = ({onConnected}: SetupScreenProps) => {
  const [step, setStep] = useState<WizardStep>('serverType');
  const [serverUrl, setServerUrl] = useState(DEV_SERVER_URL);
  const [username, setUsername] = useState(DEV_USERNAME);
  const [password, setPassword] = useState(DEV_PASSWORD);
  const [serverType, setServerType] = useState<ServerType>('jellyfin');
  const [focusedInput, setFocusedInput] = useState<string | null>(null);
  const [discoveredServers, setDiscoveredServers] = useState<
    DiscoveredServer[]
  >([]);
  const [isScanning, setScanning] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  // Not an error: the server is reachable, but media will not play from it.
  const [warningText, setWarningText] = useState<string | null>(null);
  const [serverInfo, setServerInfo] = useState<JellyfinServerInfo | null>(null);
  const [quickConnectEnabled, setQuickConnectEnabled] = useState(false);
  const [quickConnectCode, setQuickConnectCode] = useState<string | null>(null);
  const quickConnectSecret = useRef<string | null>(null);
  const serverUrlInputRef = useRef<TextInput>(null);
  const usernameInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  // Connect to the typed server as soon as Tailscale signs in.
  const connectAfterSignIn = useRef(false);

  const dismissTextInput = useCallback(() => {
    serverUrlInputRef.current?.blur?.();
    usernameInputRef.current?.blur?.();
    passwordInputRef.current?.blur?.();
    Keyboard.dismiss();
  }, []);

  useEffect(() => dismissTextInput, [dismissTextInput]);

  useEffect(() => {
    countUsage(`setup.step.${step}`);
  }, [step]);

  const changeStep = useCallback(
    (nextStep: WizardStep) => {
      dismissTextInput();
      setStep(nextStep);
    },
    [dismissTextInput],
  );

  const scanForServers = useCallback(async () => {
    setScanning(true);
    setErrorText(null);

    try {
      const servers = await discoverServers({
        subnetPrefixes: await getLocalSubnetPrefixes(),
        timeoutMs: 180,
      });
      setDiscoveredServers(servers);
    } catch (error) {
      setErrorText(
        error instanceof Error ? error.message : t('setup.discoveryFailed'),
      );
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const scan = async () => {
      const servers = await discoverServers({
        subnetPrefixes: await getLocalSubnetPrefixes(),
        timeoutMs: 180,
      });

      if (mounted) {
        setDiscoveredServers(servers);
      }
    };

    const timeout = setTimeout(() => {
      scan().catch(() => undefined);
    }, 1500);

    return () => {
      mounted = false;
      clearTimeout(timeout);
    };
  }, []);

  const inputStyle = (id: string) => [
    styles.input,
    focusedInput === id && styles.inputFocused,
  ];

  const handleInputFocus = (id: string) => {
    console.info(`[Astra] Setup focus: ${id}`);
    setFocusedInput(id);
  };

  const saveProfile = useCallback(
    async (authResult: JellyfinAuthResult, info: JellyfinServerInfo) => {
      // Persist the URL that actually answered during connect(), not the raw
      // input — the scheme may have been resolved from http to https.
      const profile: ServerProfile = {
        // Server id + user id, so each user on a server is its own profile
        // and adding a second user doesn't overwrite the first.
        id: `${info.id || info.baseUrl}:${authResult.userId}`,
        name: info.name,
        serverUrl: info.baseUrl,
        serverType,
        username: authResult.username ?? username.trim(),
        userId: authResult.userId,
        accessToken: authResult.accessToken,
        lastUsed: Date.now(),
      };

      await upsertServerProfile(profile);
      countUsage('setup.connected');
      dismissTextInput();
      onConnected?.(profile);
    },
    [dismissTextInput, onConnected, serverType, username],
  );

  const handleServerConnect = async () => {
    if (isBusy) {
      return;
    }

    setErrorText(null);

    // A server only reachable over Tailscale cannot answer until this TV has
    // signed in to the tailnet, so sign in first and then carry on.
    if (tailnetNeedsSignIn(serverUrl)) {
      connectAfterSignIn.current = true;
      await connectTailnet();
      changeStep('tailscale');
      return;
    }

    setBusy(true);

    try {
      const info = await connect(serverUrl);
      setServerInfo(info);
      setWarningText(
        isCleartextUrl(info.baseUrl) ? cleartextMediaMessage() : null,
      );
      const enabled =
        serverType === 'jellyfin' &&
        (await isQuickConnectEnabled(info.baseUrl));
      setQuickConnectEnabled(enabled);
      changeStep(enabled ? 'authMethod' : 'password');
    } catch (error) {
      countUsage(`setup.fail.connect.${setupFailKind(error)}`);
      setErrorText(
        error instanceof Error ? error.message : t('setup.unreachable'),
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSignIn = async () => {
    if (isBusy) {
      return;
    }

    setBusy(true);
    setErrorText(null);

    try {
      dismissTextInput();
      const info = serverInfo ?? (await connect(serverUrl));
      const authResult = await authenticate(info.baseUrl, username, password);
      await saveProfile(authResult, info);
    } catch (error) {
      countUsage(`setup.fail.signIn.${setupFailKind(error)}`);
      setErrorText(
        error instanceof Error ? error.message : t('setup.signInFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const startQuickConnect = async () => {
    if (isBusy) {
      return;
    }

    setBusy(true);
    setErrorText(null);

    try {
      const {code, secret} = await initiateQuickConnect(
        serverInfo?.baseUrl ?? serverUrl,
      );
      quickConnectSecret.current = secret;
      setQuickConnectCode(code);
      changeStep('code');
    } catch (error) {
      countUsage(`setup.fail.quickConnect.${setupFailKind(error)}`);
      setErrorText(
        error instanceof Error
          ? error.message
          : t('setup.quickConnectStartFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const cancelQuickConnect = () => {
    quickConnectSecret.current = null;
    setQuickConnectCode(null);
    setErrorText(null);
    changeStep('authMethod');
  };

  useEffect(() => {
    if (step !== 'code' || !quickConnectSecret.current) {
      return;
    }

    let active = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let consecutivePollErrors = 0;

    const scheduleNextCheck = (check: () => Promise<void>) => {
      if (active) {
        timeout = setTimeout(check, QUICK_CONNECT_POLL_MS);
      }
    };

    const checkApproval = async () => {
      const secret = quickConnectSecret.current;
      if (!active || !secret) {
        return;
      }

      let approved = false;
      try {
        approved = await pollQuickConnect(
          serverInfo?.baseUrl ?? serverUrl,
          secret,
        );
        consecutivePollErrors = 0;
      } catch {
        consecutivePollErrors += 1;
        if (consecutivePollErrors < 3) {
          scheduleNextCheck(checkApproval);
          return;
        }

        if (active) {
          quickConnectSecret.current = null;
          setErrorText(t('setup.quickConnectExpired'));
          changeStep('authMethod');
        }
        return;
      }

      if (!approved || !active) {
        scheduleNextCheck(checkApproval);
        return;
      }

      setBusy(true);
      try {
        const info = serverInfo ?? (await connect(serverUrl));
        const authResult = await authenticateWithQuickConnect(
          info.baseUrl,
          secret,
        );
        quickConnectSecret.current = null;
        await saveProfile(authResult, info);
      } catch (error) {
        countUsage(`setup.fail.quickConnect.${setupFailKind(error)}`);
        if (active) {
          quickConnectSecret.current = null;
          setBusy(false);
          setErrorText(
            error instanceof Error
              ? error.message
              : t('setup.quickConnectFailed'),
          );
          changeStep('authMethod');
        }
      }
    };

    timeout = setTimeout(checkApproval, QUICK_CONNECT_POLL_MS);

    return () => {
      active = false;
      if (timeout) {
        clearTimeout(timeout);
      }
    };
  }, [changeStep, saveProfile, serverInfo, serverUrl, step]);

  const backButton = (label: string, onPress: () => void) => (
    <FocusableItem
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.backButton}
      testID="setup-back-button">
      <Text style={styles.backText}>{label}</Text>
    </FocusableItem>
  );

  const renderStep = () => {
    if (step === 'serverType') {
      return (
        <>
          <Text style={styles.stepTitle}>{t('setup.serverTypeTitle')}</Text>
          <Text style={styles.stepSubtitle}>
            {t('setup.serverTypeSubtitle')}
          </Text>
          <View style={styles.segmentedControl}>
            {serverTypes.map((type, index) => {
              const isComingSoon = type === 'emby';

              return (
                <FocusableItem
                  accessibilityLabel={
                    isComingSoon ? t('setup.embyComingSoonLabel') : 'Jellyfin'
                  }
                  disabled={isComingSoon}
                  hasTVPreferredFocus={index === 0}
                  key={type}
                  onPress={
                    isComingSoon
                      ? undefined
                      : () => {
                          setServerType(type);
                          setErrorText(null);
                          changeStep('server');
                        }
                  }
                  style={[
                    styles.segment,
                    styles.segmentBorder,
                    serverType === type && styles.segmentSelected,
                    isComingSoon && styles.segmentDisabled,
                  ]}
                  testID={`setup-server-type-${type}`}>
                  <Text
                    style={[
                      styles.segmentText,
                      isComingSoon && styles.segmentTextDisabled,
                    ]}>
                    {type === 'jellyfin' ? 'Jellyfin' : 'Emby'}
                  </Text>
                  <Text
                    style={[
                      styles.segmentHint,
                      isComingSoon && styles.segmentHintDisabled,
                    ]}>
                    {isComingSoon
                      ? t('setup.comingSoon')
                      : t('setup.pressSelect')}
                  </Text>
                </FocusableItem>
              );
            })}
          </View>
        </>
      );
    }

    if (step === 'server') {
      return (
        <>
          <Text style={styles.stepTitle}>{t('setup.findServerTitle')}</Text>
          <View style={styles.discoveryArea}>
            <Text style={styles.discoveryTitle}>
              {isScanning
                ? t('setup.scanningForServers')
                : t('setup.foundOnNetwork')}
            </Text>
            {!isScanning && discoveredServers.length === 0 ? (
              <Text style={styles.helperText}>{t('setup.noServersFound')}</Text>
            ) : null}
            {discoveredServers.map((server) => (
              <FocusableItem
                accessibilityLabel={server.name}
                key={server.address}
                onPress={() => setServerUrl(server.address)}
                style={styles.discoveredServer}
                testID={`setup-discovered-server-${server.id}`}>
                <Text style={styles.discoveredName}>{server.name}</Text>
                <Text style={styles.discoveredAddress}>{server.address}</Text>
              </FocusableItem>
            ))}
            <View style={styles.discoveryActions}>
              <FocusableItem
                disabled={isScanning}
                onPress={scanForServers}
                style={styles.scanButton}
                testID="setup-scan-button">
                <Text style={styles.scanText}>
                  {isScanning ? t('setup.scanning') : t('setup.scanAgain')}
                </Text>
              </FocusableItem>
              {tailnetAvailable() ? (
                <FocusableItem
                  accessibilityLabel={t('setup.tailscaleButton')}
                  onPress={async () => {
                    setErrorText(null);
                    connectAfterSignIn.current = false;
                    await connectTailnet().catch(() => undefined);
                    changeStep('tailscale');
                  }}
                  style={[styles.scanButton, styles.tailscaleButton]}
                  testID="setup-tailscale-button">
                  <Text style={styles.scanText}>
                    {t('setup.tailscaleButton')}
                  </Text>
                </FocusableItem>
              ) : null}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{t('setup.serverAddress')}</Text>
            <TVTextInput
              autoCapitalize="none"
              autoComplete="url"
              autoCorrect={false}
              auxOptions={`title:${t('setup.serverUrl')}`}
              focusStrategy="native"
              inputStyle={styles.inputText}
              inputMode="url"
              keyboardType="url"
              onBlur={() => setFocusedInput(null)}
              onChangeText={setServerUrl}
              onFocus={() => handleInputFocus('serverUrl')}
              placeholder="https://jellyfin.example.com"
              placeholderTextColor={colors.text.faint}
              textContentType="URL"
              style={inputStyle('serverUrl')}
              testID="setup-server-url-input"
              value={serverUrl}
              ref={serverUrlInputRef}
            />
            <Text style={styles.helperText}>
              {t('setup.serverAddressHint')}
            </Text>
          </View>

          <View style={styles.buttonRow}>
            {backButton(t('common.back'), () => {
              setErrorText(null);
              changeStep('serverType');
            })}
            <FocusableItem
              accessibilityLabel={t('setup.connect')}
              disabled={isBusy}
              focus="outline"
              focusedStyle={styles.connectFocused}
              onPress={handleServerConnect}
              style={styles.connectButton}
              testID="setup-connect-button">
              <Text style={styles.connectText}>
                {isBusy ? t('setup.connecting') : t('setup.connect')}
              </Text>
            </FocusableItem>
          </View>
        </>
      );
    }

    if (step === 'tailscale') {
      const backToServer = () => {
        connectAfterSignIn.current = false;
        changeStep('server');
      };
      return (
        <>
          <Text style={styles.stepTitle}>{t('setup.tailscaleTitle')}</Text>
          <Text style={styles.stepSubtitle}>
            {t('setup.tailscaleSubtitle')}
          </Text>
          <TailscaleSignIn
            enabled
            showHowTo={false}
            onConnected={() => {
              if (connectAfterSignIn.current) {
                connectAfterSignIn.current = false;
                changeStep('server');
                handleServerConnect();
              }
            }}
          />
          <View style={styles.buttonRow}>
            {backButton(t('common.back'), backToServer)}
            <FocusableItem
              accessibilityLabel={t('setup.tailscaleContinue')}
              focus="outline"
              focusedStyle={styles.connectFocused}
              hasTVPreferredFocus
              onPress={backToServer}
              style={styles.connectButton}
              testID="setup-tailscale-continue">
              <Text style={styles.connectText}>
                {t('setup.tailscaleContinue')}
              </Text>
            </FocusableItem>
          </View>
        </>
      );
    }

    if (step === 'authMethod') {
      return (
        <>
          <Text style={styles.stepTitle}>
            {t('setup.connectedTo', {
              name: serverInfo?.name ?? t('setup.yourServer'),
            })}
          </Text>
          <Text style={styles.stepSubtitle}>{t('setup.chooseSignIn')}</Text>
          <View style={styles.methodRow}>
            <FocusableItem
              accessibilityLabel={t('setup.quickConnectLabel')}
              disabled={isBusy}
              hasTVPreferredFocus={true}
              onPress={startQuickConnect}
              style={[styles.methodButton, styles.methodRecommended]}
              testID="setup-method-code">
              <Text style={styles.methodBadge}>{t('setup.recommended')}</Text>
              <Text style={styles.methodTitle}>Quick Connect</Text>
              <Text style={styles.methodHint}>
                {t('setup.quickConnectHint')}
              </Text>
            </FocusableItem>
            <FocusableItem
              accessibilityLabel={t('setup.passwordMethodLabel')}
              disabled={isBusy}
              onPress={() => {
                setErrorText(null);
                changeStep('password');
              }}
              style={styles.methodButton}
              testID="setup-method-password">
              <Text style={styles.methodTitle}>
                {t('setup.passwordMethodTitle')}
              </Text>
              <Text style={styles.methodHint}>
                {t('setup.passwordMethodHint')}
              </Text>
            </FocusableItem>
          </View>
          {backButton(t('common.back'), () => {
            setErrorText(null);
            changeStep('server');
          })}
        </>
      );
    }

    if (step === 'code') {
      return (
        <>
          <Text style={styles.stepTitle}>{t('setup.codeTitle')}</Text>
          <View style={styles.codeInstructions}>
            <Text style={styles.codeStep}>{t('setup.codeStep1')}</Text>
            <Text style={styles.codeStep}>{t('setup.codeStep2')}</Text>
            <Text style={styles.codeStep}>{t('setup.codeStep3')}</Text>
          </View>
          <View style={styles.codeBox}>
            <Text style={styles.codeBoxLabel}>{t('setup.yourCode')}</Text>
            <Text style={styles.code} testID="setup-quickconnect-code">
              {quickConnectCode ?? '------'}
            </Text>
            <Text style={styles.waitingText}>
              {isBusy
                ? t('setup.signingInEllipsis')
                : t('setup.waitingApproval')}
            </Text>
          </View>
          {backButton(t('common.cancel'), cancelQuickConnect)}
        </>
      );
    }

    return (
      <>
        <Text style={styles.stepTitle}>{t('setup.signIn')}</Text>
        <Text style={styles.stepSubtitle}>
          {t('setup.enterAccountOn', {
            name: serverInfo?.name ?? t('setup.theServer'),
          })}
        </Text>
        <View style={styles.field}>
          <Text style={styles.label}>{t('setup.username')}</Text>
          <TVTextInput
            autoCapitalize="none"
            autoComplete="username"
            autoCorrect={false}
            auxOptions={`title:${t('setup.username')}`}
            focusStrategy="press"
            inputStyle={styles.inputText}
            inputMode="email"
            keyboardType="email-address"
            onBlur={() => setFocusedInput(null)}
            onChangeText={setUsername}
            onFocus={() => handleInputFocus('username')}
            placeholder={t('setup.usernamePlaceholder')}
            placeholderTextColor={colors.text.faint}
            textContentType="username"
            style={inputStyle('username')}
            testID="setup-username-input"
            value={username}
            ref={usernameInputRef}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>{t('setup.password')}</Text>
          <TVTextInput
            autoComplete="password"
            auxOptions={`title:${t('setup.password')};password:true`}
            focusStrategy="press"
            inputStyle={styles.inputText}
            inputMode="text"
            keyboardType="default"
            onBlur={() => setFocusedInput(null)}
            onChangeText={setPassword}
            onFocus={() => handleInputFocus('password')}
            placeholder={t('setup.password')}
            placeholderTextColor={colors.text.faint}
            secureTextEntry={true}
            textContentType="password"
            style={inputStyle('password')}
            testID="setup-password-input"
            value={password}
            ref={passwordInputRef}
          />
        </View>
        <View style={styles.buttonRow}>
          {backButton(t('common.back'), () => {
            setErrorText(null);
            changeStep(quickConnectEnabled ? 'authMethod' : 'server');
          })}
          <FocusableItem
            accessibilityLabel={t('setup.signIn')}
            disabled={isBusy}
            focus="outline"
            focusedStyle={styles.connectFocused}
            onPress={handlePasswordSignIn}
            style={styles.connectButton}
            testID="setup-signin-button">
            <Text style={styles.connectText}>
              {isBusy ? t('setup.signingIn') : t('setup.signIn')}
            </Text>
          </FocusableItem>
        </View>
      </>
    );
  };

  return (
    <View style={styles.screen} testID="setup-screen">
      {/* The sign-in code needs the room. */}
      {step === 'tailscale' ? null : (
        <View style={styles.header}>
          <Text style={styles.logo}>Astra</Text>
          <Text style={styles.subtitle}>{t('setup.headerSubtitle')}</Text>
        </View>
      )}

      <TVFocusGuideView style={styles.form}>
        {renderStep()}
        {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
        {warningText ? (
          <Text style={styles.warningText}>{warningText}</Text>
        ) : null}
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    paddingHorizontal: 72,
    paddingVertical: 38,
  },
  header: {
    marginBottom: 18,
  },
  logo: {
    color: colors.text.primary,
    fontSize: 41,
    fontWeight: '800',
    letterSpacing: 0,
  },
  subtitle: {
    color: colors.text.secondary,
    fontSize: 15,
    marginTop: 4,
  },
  form: {
    width: 420,
  },
  stepTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  stepSubtitle: {
    color: colors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 13,
    maxWidth: 420,
  },
  discoveryArea: {
    marginBottom: 11,
  },
  discoveryTitle: {
    color: colors.text.body,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 5,
  },
  discoveredServer: {
    width: 420,
    minHeight: 36,
    borderRadius: 4,
    backgroundColor: colors.surface.card,
    justifyContent: 'center',
    marginBottom: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  discoveryActions: {
    flexDirection: 'row',
    gap: 7,
  },
  tailscaleButton: {
    width: 160,
  },
  scanButton: {
    width: 90,
    height: 24,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  discoveredName: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  discoveredAddress: {
    color: colors.text.secondary,
    fontSize: 11,
    marginTop: 2,
  },
  field: {
    marginBottom: 11,
  },
  label: {
    color: colors.text.body,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  input: {
    width: 420,
    height: 34,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border.subtle,
    backgroundColor: colors.surface.card,
    paddingHorizontal: 12,
  },
  inputText: {
    color: colors.text.primary,
    fontSize: 14,
  },
  inputFocused: {
    borderColor: colors.border.focus,
    backgroundColor: colors.surface.selected,
  },
  helperText: {
    color: colors.text.muted,
    fontSize: 11,
    marginTop: 4,
  },
  segmentedControl: {
    flexDirection: 'row',
    gap: 8,
  },
  segment: {
    width: 125,
    height: 50,
    borderRadius: 4,
    backgroundColor: colors.surface.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBorder: {
    borderColor: colors.border.hairline,
    borderWidth: 0.5,
  },
  segmentSelected: {
    backgroundColor: colors.surface.raised,
    borderColor: colors.border.selected,
    borderWidth: 1,
  },
  segmentDisabled: {
    backgroundColor: colors.surface.sunken,
    borderColor: colors.border.disabled,
    opacity: 0.55,
  },
  segmentText: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  segmentTextDisabled: {
    color: colors.text.faint,
  },
  segmentHint: {
    color: colors.text.muted,
    fontSize: 9,
    marginTop: 3,
  },
  segmentHintDisabled: {
    color: colors.text.faint,
  },
  buttonRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  backButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.control,
    borderRadius: 4,
    height: 34,
    justifyContent: 'center',
    marginTop: 4,
    width: 90,
  },
  backText: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  methodRow: {
    flexDirection: 'row',
    gap: 11,
    marginBottom: 13,
  },
  methodButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.card,
    borderColor: colors.border.hairline,
    borderRadius: 6,
    borderWidth: 0.5,
    justifyContent: 'center',
    minHeight: 95,
    paddingHorizontal: 10,
    paddingVertical: 10,
    width: 195,
  },
  methodRecommended: {
    borderColor: colors.border.focus,
    borderWidth: 1,
  },
  methodBadge: {
    color: colors.text.accent,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.75,
    marginBottom: 4,
  },
  methodTitle: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  methodHint: {
    color: colors.text.muted,
    fontSize: 10.5,
    lineHeight: 14,
    marginTop: 5,
    textAlign: 'center',
  },
  codeInstructions: {
    marginBottom: 10,
  },
  codeStep: {
    color: colors.text.body,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 5,
  },
  codeBox: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.surface.card,
    borderColor: colors.border.focus,
    borderRadius: 6,
    borderWidth: 1,
    marginBottom: 11,
    minWidth: 230,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  codeBoxLabel: {
    color: colors.text.secondary,
    fontSize: 11,
    fontWeight: '700',
  },
  code: {
    color: colors.text.primary,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 5,
    marginVertical: 4,
  },
  waitingText: {
    color: colors.text.success,
    fontSize: 11,
  },
  connectButton: {
    width: 140,
    height: 34,
    borderRadius: 4,
    backgroundColor: colors.fill.positive,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  connectFocused: {
    backgroundColor: colors.fill.positiveFocus,
  },
  connectText: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  warningText: {
    color: colors.text.warning,
    fontSize: 8.5,
    lineHeight: 12,
    marginTop: 5,
  },
  errorText: {
    color: colors.text.error,
    fontSize: 12,
    marginTop: 9,
  },
});
