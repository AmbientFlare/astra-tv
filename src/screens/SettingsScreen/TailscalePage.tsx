import React, {useEffect, useState} from 'react';
import {TailscaleSignIn} from '../../components/TailscaleSignIn';
import {t} from '../../i18n';
import {
  connectTailnet,
  getTailnetEnabled,
  setTailnetEnabled,
} from '../../services/tailnet';
import {DangerRow, Page, ToggleRow} from './widgets';

export const TailscalePage = ({
  onBack,
  onSignOut,
}: {
  onBack: () => void;
  /** Ask before signing this TV out of its tailnet. */
  onSignOut: () => void;
}) => {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let mounted = true;
    getTailnetEnabled().then((value) => {
      if (!mounted) {
        return;
      }
      setEnabled(value);
      // Opening this page is asking to connect: start now, so a TV that is not
      // signed in shows its code here rather than waiting for a server.
      if (value) {
        connectTailnet().catch(() => undefined);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <Page title={t('settings.tailscale')} onBack={onBack}>
      <ToggleRow
        title={t('tailscale.enable')}
        subtitle={t('tailscale.enableHint')}
        value={enabled}
        onToggle={() => {
          const next = !enabled;
          setEnabled(next);
          setTailnetEnabled(next).catch(() => undefined);
        }}
      />
      <TailscaleSignIn enabled={enabled} />
      {enabled ? (
        <DangerRow
          title={t('tailscale.signOut')}
          subtitle={t('tailscale.signOutHint')}
          onPress={onSignOut}
        />
      ) : null}
    </Page>
  );
};
