import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {describeDeviceModel, readDeviceModel} from '../../services/deviceModel';
import {QrCode} from '../../components/QrCode';
import {
  APP_VERSION,
  BUILD_DATE,
  BUILD_NUMBER,
  KOFI_URL,
} from '../../config/app';
import {releaseHighlights} from '../../config/releaseNotes';
import {t} from '../../i18n';
import {Page} from './widgets';
import {colors} from '../../theme';

const EASTER_EGG_TEXT =
  'For Kimberly — whose love of Star Trek started all of this.';

// Both About codes are version 3 (29 modules plus the quiet zone, 37 in all),
// so 148 gives whole 4-pixel modules.
const QR_SIZE = 148;

export const AboutPage = ({onBack}: {onBack: () => void}) => (
  <Page title={t('settings.about')} onBack={onBack} wide>
    <View style={styles.about}>
      <View style={styles.column}>
        <Text style={styles.aboutText}>Astra {APP_VERSION}</Text>
        <Text style={styles.aboutText}>
          {t('about.build', {build: BUILD_NUMBER})}
        </Text>
        <Text style={styles.aboutText}>
          {t('about.buildDate', {date: BUILD_DATE})}
        </Text>
        {readDeviceModel().model ? (
          <Text style={styles.aboutText} testID="about-device">
            {t('about.device', {
              device: describeDeviceModel(readDeviceModel()),
            })}
          </Text>
        ) : null}
        <Text style={styles.aboutText}>{t('about.license')}</Text>
        <Text style={styles.aboutText}>{t('about.openSource')}</Text>
        <Text style={styles.aboutText}>{t('about.compatible')}</Text>
        <Text style={styles.aboutText}>{t('about.support')}</Text>
        <Text style={styles.aboutText}>{t('about.website')}</Text>
        <Text style={styles.aboutText}>{t('about.source')}</Text>
        <View style={styles.qrRow}>
          <View style={styles.qrImage}>
            <QrCode size={QR_SIZE} testID="about-kofi-qr" value={KOFI_URL} />
          </View>
          <Image
            source={require('../../assets/source-qr.png')}
            style={styles.qrImage}
          />
        </View>
      </View>
      <View style={[styles.column, styles.releaseNotes]}>
        <Text style={styles.releaseNotesTitle}>
          {t('about.whatsNewIn', {version: APP_VERSION})}
        </Text>
        {releaseHighlights().map((highlight) => (
          <Text key={highlight.slice(0, 24)} style={styles.releaseNotesText}>
            {`\u2022 ${highlight}`}
          </Text>
        ))}
        <Text style={styles.easterEgg}>{EASTER_EGG_TEXT}</Text>
      </View>
    </View>
  </Page>
);

const styles = StyleSheet.create({
  // Two columns, so everything fits on one screen: the page has nothing to
  // focus below Back, so the remote cannot scroll it.
  about: {
    backgroundColor: colors.surface.card,
    borderRadius: 4,
    flexDirection: 'row',
    gap: 20,
    padding: 11,
  },
  column: {
    flex: 1,
  },
  aboutText: {
    color: colors.text.body,
    fontSize: 11,
    marginBottom: 5,
  },
  releaseNotes: {
    borderLeftColor: colors.border.subtle,
    borderLeftWidth: 0.5,
    paddingLeft: 20,
  },
  releaseNotesTitle: {
    color: colors.text.accentSoft,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
  },
  releaseNotesText: {
    color: colors.text.body,
    fontSize: 10,
    lineHeight: 14,
    marginBottom: 4,
  },
  easterEgg: {
    color: colors.text.muted,
    fontSize: 9.5,
    fontStyle: 'italic',
    marginTop: 8,
    opacity: 0.58,
  },
  qrRow: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 5,
  },
  qrImage: {
    width: QR_SIZE,
    height: QR_SIZE,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
