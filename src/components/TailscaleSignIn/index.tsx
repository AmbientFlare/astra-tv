import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {QrCode} from '../QrCode';
import {t} from '../../i18n';
import {
  TAILNET_DEVICE_NAME,
  TailnetStatus,
  tailnetStatus,
} from '../../services/tailnet';
import {colors} from '../../theme';

// Large enough to scan from the couch: a sign-in link is a version 3 or 4
// code, so this gives modules of 9 to 10 physical pixels.
const QR_SIZE = 180;
const POLL_MS = 1500;

export const describeTailnet = (status: TailnetStatus | null): string => {
  switch (status?.state) {
    case 1:
      return t('tailscale.starting');
    case 2:
      return t('tailscale.connected', {ip: status.ip});
    case 3:
      return t('tailscale.approve');
    case -1:
      return t('tailscale.failed', {error: status.error});
    default:
      return t('tailscale.idle');
  }
};

/**
 * Tailscale's connection state, with a code to scan while this TV waits for
 * sign-in. Polls the tunnel while shown.
 */
export const TailscaleSignIn = ({
  enabled,
  onConnected,
  showHowTo = true,
}: {
  enabled: boolean;
  /** Explain how to add a server; off where the screen already says it. */
  showHowTo?: boolean;
  /** Called once when the tunnel reaches connected. */
  onConnected?: () => void;
}) => {
  const [status, setStatus] = useState<TailnetStatus | null>(tailnetStatus);
  const connectedRef = useRef(onConnected);
  connectedRef.current = onConnected;

  useEffect(() => {
    const timer = setInterval(() => setStatus(tailnetStatus()), POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const connected = enabled && status?.state === 2;
  useEffect(() => {
    if (connected) {
      connectedRef.current?.();
    }
  }, [connected]);

  const waiting = enabled && status?.state === 3 && status.authUrl !== '';

  return (
    <View style={styles.card}>
      <Text style={styles.status} testID="tailscale-status">
        {enabled ? describeTailnet(status) : t('tailscale.off')}
      </Text>
      {waiting ? (
        <View style={styles.approval}>
          <View style={styles.qr}>
            <QrCode
              size={QR_SIZE}
              testID="tailscale-qr"
              value={status.authUrl}
            />
          </View>
          <View style={styles.approvalCopy}>
            <Text style={styles.scan}>{t('tailscale.scan')}</Text>
            <Text style={styles.description}>
              {t('tailscale.orVisit', {url: status.authUrl})}
            </Text>
          </View>
        </View>
      ) : null}
      <Text style={styles.description}>
        {t('tailscale.device', {name: TAILNET_DEVICE_NAME})}
      </Text>
      {showHowTo ? (
        <Text style={styles.description}>{t('tailscale.howTo')}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface.card,
    borderRadius: 4,
    marginTop: 3,
    padding: 11,
  },
  status: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  approval: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    marginBottom: 9,
  },
  qr: {
    borderRadius: 4,
    height: QR_SIZE,
    overflow: 'hidden',
    width: QR_SIZE,
  },
  approvalCopy: {
    flex: 1,
  },
  scan: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 7,
  },
  description: {
    color: colors.text.secondary,
    fontSize: 11,
    marginBottom: 9,
  },
});
