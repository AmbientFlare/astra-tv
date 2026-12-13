/**
 * The page description the native AstraOnboarding view draws: one record per
 * line, fields separated by tabs. The view counts focus over the `choice`,
 * `field` and `button` records in the order they appear, so that order
 * matches the dispatcher's `choiceCount`.
 *
 *   header \t <title> \t <subtitle> \t <step label>
 *   choice \t <label> \t <detail> \t <badge> \t <selected 0|1>
 *   field  \t <label> \t <value> \t <masked 0|1>
 *   side   \t text    \t <paragraph>
 *   side   \t caption \t <sample text> \t <size dp> \t <#RRGGBB> \t <shadow|background>
 *   side   \t accent  \t <#RRGGBB>
 *   side   \t code    \t <Quick Connect code>
 *   side   \t qr      \t <url> \t <modules per side> \t <row-major 0/1 modules>
 *   side   \t status  \t <text> \t <error|busy|info>
 *   button \t <label> \t <primary 0|1>
 *
 * `selected` marks the current answer (a library: shown on Home). On the
 * accent page a choice's badge is its colour, drawn as a swatch. On the row
 * pages (subtitleLook, watching) a choice is a setting and its detail is the
 * value Left and Right change. A page with no `side` records is drawn as one
 * centred column.
 */
import {LANGUAGES, t} from '../../i18n';
import type {MessageKey} from '../../i18n';
import {encodeQr} from '../../services/qr';
import type {AccentColorId} from '../../services/storage/appearance';
import {accentHex} from '../../theme';
import {
  subtitleColors,
  subtitleSizes,
} from '../PlayerScreen/ExternalSubtitleOverlay';
import {
  audioLanguageOptions,
  labelForSkip,
  subtitleAppearanceOptions,
  subtitleColorOptions,
  subtitleModeOptions,
  subtitleSizeOptions,
} from '../SettingsScreen/options';
import {
  ACCENT_CHOICES,
  SUBTITLE_MODES,
  VIDEO_CARD_CHOICES,
  pagesFor,
} from './flow';
import type {OnboardingPage, OnboardingState} from './flow';

/**
 * What the page shows that the flow state does not hold. The screen owns it.
 * `password` is only measured: the model carries one dot per character.
 */
export interface OnboardingExtra {
  /** The connected server's name (sign-in pages). */
  serverName?: string;
  /** Text typed on the address page; falls back to `state.serverUrl`. */
  address?: string;
  username?: string;
  password?: string;
  quickConnectCode?: string;
  /** false: the server has Quick Connect off. */
  quickConnectEnabled?: boolean;
  /** Tailscale approval link, shown as a QR code. */
  tailscaleUrl?: string;
  /** Discovery is running (server page). */
  searching?: boolean;
  /** A progress line, such as "Connecting…". */
  busy?: string;
  /** The last failure on this page. Wins over `busy`. */
  error?: string;
  /** A caution, such as an http:// server; shown when nothing else is. */
  warning?: string;
  /** Video card page: what Astra measured on this server. */
  videoCardNote?: string;
}

// Never let a server-supplied label introduce another native record.
const record = (...fields: (string | number | undefined)[]) =>
  fields.map((f) => String(f ?? '').replace(/[\r\n\t]/g, ' ')).join('\t');

const flag = (on: boolean) => (on ? 1 : 0);
const header = (title: string, subtitle: string, step: string) =>
  record('header', title, subtitle, step);
const choice = (label: string, detail = '', badge = '', selected = false) =>
  record('choice', label, detail, badge, flag(selected));
const field = (label: string, value: string, masked = false) =>
  record('field', label, value, flag(masked));
const button = (label: string, primary = true) =>
  record('button', label, flag(primary));
const text = (paragraph: string) => record('side', 'text', paragraph);
const status = (line: string, tone: 'error' | 'busy' | 'info') =>
  record('side', 'status', line, tone);

const ACCENT_LABELS: Record<AccentColorId, MessageKey> = {
  astra_violet: 'settings.accentViolet',
  emerald: 'settings.accentEmerald',
  amber: 'settings.accentAmber',
  jellyfin_blue: 'settings.accentBlue',
};

// Sub-pages count as the step they belong to.
const STEP_OF: Partial<Record<OnboardingPage, OnboardingPage>> = {
  address: 'server',
  quickConnect: 'signInMethod',
  password: 'signInMethod',
};
const NOT_STEPS: OnboardingPage[] = [
  'welcome',
  'done',
  'address',
  'quickConnect',
  'password',
];
const SERVER_QUESTIONS: OnboardingPage[] = ['videoCard', 'sound', 'libraries'];

/** "Step 3 of 9" over the pages this flow will actually show. */
const stepLabel = (page: OnboardingPage, s: OnboardingState): string => {
  const steps = pagesFor(s.flow).filter(
    (p) =>
      !NOT_STEPS.includes(p) &&
      !(p === 'tailscaleSignIn' && !s.useTailscale) &&
      !(p === 'subtitleLook' && s.subtitleMode === 'alwaysOff') &&
      !(
        s.flow === 'pickServer' &&
        s.serverSetupDone &&
        SERVER_QUESTIONS.includes(p)
      ),
  );
  const at = steps.indexOf(STEP_OF[page] ?? page);
  return at < 0
    ? ''
    : t('capabilities.stepOf', {step: at + 1, total: steps.length});
};

const captionSample = (s: OnboardingState) =>
  record(
    'side',
    'caption',
    t('settings.subtitlePreview'),
    (subtitleSizes[s.subtitleSize] ?? subtitleSizes.medium).fontSize,
    subtitleColors[s.subtitleColor] ?? subtitleColors.white,
    s.subtitleAppearance,
  );

const qr = (url: string) => {
  const {modules} = encodeQr(url);
  const bits = modules.map((row) => row.map((d) => (d ? 1 : 0)).join(''));
  return record('side', 'qr', url, modules.length, bits.join(''));
};

const labelOf = <V>(options: Array<{label: string; value: V}>, value: V) =>
  options.find((o) => o.value === value)?.label ?? '';

/** The lines one page sends, header first. */
const pageRecords = (
  page: OnboardingPage,
  s: OnboardingState,
  x: OnboardingExtra,
): string[] => {
  const step = stepLabel(page, s);
  const serverName = x.serverName || t('setup.yourServer');
  switch (page) {
    case 'welcome':
      return [
        header(t('onboarding.welcomeTitle'), t('onboarding.welcomeBody'), ''),
        button(t('onboarding.getStarted')),
      ];
    case 'language':
      return [
        header(
          t('onboarding.languageTitle'),
          t('onboarding.languageBody'),
          step,
        ),
        ...LANGUAGES.map((l) => choice(l.name, '', '', l.locale === s.locale)),
      ];
    case 'tailscale':
      return [
        header(t('onboarding.tailscaleTitle'), '', step),
        choice(
          t('onboarding.yes'),
          t('onboarding.tailscaleYesDetail'),
          '',
          s.useTailscale,
        ),
        choice(
          t('onboarding.no'),
          t('onboarding.tailscaleNoDetail'),
          '',
          !s.useTailscale,
        ),
        text(t('onboarding.tailscaleBody')),
      ];
    case 'tailscaleSignIn':
      return [
        header(
          t('setup.tailscaleTitle'),
          x.tailscaleUrl ? t('tailscale.scan') : t('tailscale.enableHint'),
          step,
        ),
        button(t('setup.tailscaleButton')),
        ...(x.tailscaleUrl
          ? [
              qr(x.tailscaleUrl),
              text(t('tailscale.orVisit', {url: x.tailscaleUrl})),
            ]
          : [text(t('onboarding.tailscaleBody'))]),
        ...statusLines(x),
      ];
    case 'server': {
      const found = s.servers.map((server) =>
        choice(
          server.name,
          server.address,
          server.via === 'saved'
            ? t('onboarding.viaSaved')
            : server.via === 'tailnet'
            ? t('onboarding.viaTailnet')
            : t('onboarding.viaNetwork'),
        ),
      );
      const searching = x.searching
        ? [status(t('setup.scanningForServers'), 'busy')]
        : s.servers.length === 0
        ? [status(t('setup.noServersFound'), 'info')]
        : [];
      return [
        header(t('setup.findServerTitle'), t('onboarding.serverBody'), step),
        ...found,
        choice(t('onboarding.typeAddress'), t('setup.serverAddressHint')),
        choice(t('setup.scanAgain')),
        ...(x.error ? statusLines(x) : searching),
      ];
    }
    case 'address':
      return [
        header(t('setup.serverAddress'), t('setup.serverAddressHint'), step),
        field(t('setup.serverUrl'), x.address ?? s.serverUrl),
        button(t('setup.connect')),
        ...statusLines(x),
      ];
    case 'signInMethod': {
      const quick = x.quickConnectEnabled !== false;
      return [
        header(
          t('setup.connectedTo', {name: serverName}),
          t('setup.chooseSignIn'),
          step,
        ),
        choice(
          t('setup.quickConnectLabel'),
          quick ? t('setup.quickConnectHint') : t('onboarding.quickConnectOff'),
          quick ? t('setup.recommended') : '',
        ),
        choice(t('setup.passwordMethodLabel'), t('setup.passwordMethodHint')),
        ...statusLines(x),
      ];
    }
    case 'quickConnect':
      return [
        header(t('setup.codeTitle'), '', step),
        record('side', 'code', x.quickConnectCode ?? ''),
        text(t('setup.codeStep1')),
        text(t('setup.codeStep2')),
        text(t('setup.codeStep3')),
        // The waiting line holds the status row, so a caution goes beside.
        ...(x.warning ? [text(x.warning)] : []),
        ...statusLines({busy: t('setup.waitingApproval'), ...x}),
      ];
    case 'password':
      return [
        header(
          t('setup.passwordMethodTitle'),
          t('setup.enterAccountOn', {name: serverName}),
          step,
        ),
        field(t('setup.username'), x.username ?? ''),
        field(t('setup.password'), '•'.repeat((x.password ?? '').length), true),
        button(t('setup.signIn')),
        ...statusLines(x),
      ];
    case 'videoCard':
      return [
        header(t('onboarding.videoCardTitle'), '', step),
        ...VIDEO_CARD_CHOICES.map((value) =>
          value === 'hardware'
            ? choice(
                t('onboarding.yes'),
                t('onboarding.videoCardYesDetail'),
                '',
                s.videoTranscode === value,
              )
            : choice(
                t('onboarding.videoCardNo'),
                t('onboarding.videoCardNoDetail'),
                '',
                s.videoTranscode === value,
              ),
        ),
        text(t('onboarding.videoCardBody')),
        ...(x.videoCardNote ? [status(x.videoCardNote, 'info')] : []),
      ];
    case 'sound':
      return [
        header(t('capabilities.audioTitle'), '', step),
        choice(
          t('capabilities.stereoLabel'),
          t('capabilities.stereoDetail'),
          '',
          s.maxAudioChannels === 2,
        ),
        choice(
          t('capabilities.surroundLabel'),
          t('capabilities.surroundDetail'),
          '',
          s.maxAudioChannels === 6,
        ),
        text(t('capabilities.audioBody')),
      ];
    case 'subtitles': {
      const options = subtitleModeOptions();
      return [
        header(t('onboarding.subtitlesTitle'), '', step),
        ...SUBTITLE_MODES.map((mode) =>
          choice(labelOf(options, mode), '', '', s.subtitleMode === mode),
        ),
        captionSample(s),
        text(t('settings.subtitleModeNote')),
      ];
    }
    case 'subtitleLook':
      return [
        header(
          t('onboarding.subtitleLookTitle'),
          t('onboarding.subtitleLookBody'),
          step,
        ),
        choice(
          t('settings.subtitleSize'),
          labelOf(subtitleSizeOptions(), s.subtitleSize),
        ),
        choice(
          t('settings.subtitleColor'),
          labelOf(subtitleColorOptions(), s.subtitleColor),
        ),
        choice(
          t('settings.subtitleStyle'),
          labelOf(subtitleAppearanceOptions(), s.subtitleAppearance),
        ),
        captionSample(s),
      ];
    case 'audioLanguage':
      return [
        header(t('onboarding.audioLanguageTitle'), '', step),
        ...audioLanguageOptions().map((o) =>
          choice(o.label, '', '', o.value === s.audioLanguage),
        ),
        text(t('settings.audioLanguageHint')),
      ];
    case 'accent':
      return [
        header(t('onboarding.accentTitle'), t('onboarding.accentBody'), step),
        ...ACCENT_CHOICES.map((id) =>
          choice(t(ACCENT_LABELS[id]), '', accentHex(id), s.accentColor === id),
        ),
        record('side', 'accent', accentHex(s.accentColor)),
      ];
    case 'watching':
      return [
        header(t('onboarding.watchingTitle'), '', step),
        choice(
          t('settings.nextEpisodeAutoplay'),
          s.nextEpisodeAutoplay ? t('settings.on') : t('settings.off'),
        ),
        choice(t('settings.skipIntro'), labelForSkip(s.skipIntroCredits)),
      ];
    case 'libraries':
      return [
        header(t('onboarding.librariesTitle'), '', step),
        ...s.libraries.map((library) =>
          choice(
            library.name,
            '',
            '',
            !s.homeHiddenLibraries.includes(library.id),
          ),
        ),
        button(t('onboarding.done')),
        text(t('onboarding.librariesBody')),
      ];
    case 'done':
      return [header(t('onboarding.doneTitle'), t('onboarding.doneBody'), '')];
  }
};

function statusLines(x: OnboardingExtra): string[] {
  if (x.error) return [status(x.error, 'error')];
  if (x.busy) return [status(x.busy, 'busy')];
  if (x.warning) return [status(x.warning, 'info')];
  return [];
}

/**
 * The model string for one page. `extra` carries what the screen holds
 * outside the flow state (typed text, codes, links, progress and errors).
 */
export const encodeOnboarding = (
  page: OnboardingPage,
  s: OnboardingState,
  extra: OnboardingExtra = {},
): string => pageRecords(page, s, extra).join('\n');
