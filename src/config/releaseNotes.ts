import {getLocale, Locale} from '../i18n';

/**
 * What changed in this release, in the words a viewer would use rather than
 * the words the code uses. This is the single source: the About page lists it,
 * and the one-time What's New notice shows it after an update. Rewrite the
 * list for every release with something to announce, and keep it to the handful of things somebody
 * would actually notice.
 *
 * Every release ships its notes in every interface language, and the viewer
 * sees the ones for the language they picked in Astra. The record is keyed by
 * Locale, so leaving a language out fails the build. Write English first,
 * then translate each bullet, using the on-screen names of menus as the
 * catalogues spell them (Settings → Playback is Einstellungen → Wiedergabe).
 */
export const RELEASE_HIGHLIGHTS: Readonly<Record<Locale, readonly string[]>> = {
  en: [
    'Explore the redesigned Home screen, libraries and player controls.',
    'Guided setup helps you choose sound, subtitles and which libraries appear on Home.',
    'Change the streaming bitrate directly in the player.',
  ],
  de: [
    'Entdecke die neue Startseite, die Bibliotheken und die Wiedergabesteuerung.',
    'Wähle bei der Einrichtung Ton, Untertitel und die Bibliotheken für die Startseite aus.',
    'Ändere die Streaming-Bitrate direkt im Player.',
  ],
  es: [
    'Explora el nuevo diseño de la pantalla de inicio, las bibliotecas y los controles de reproducción.',
    'La configuración guiada te ayuda a elegir el sonido, los subtítulos y las bibliotecas que aparecen en Inicio.',
    'Cambia la tasa de bits directamente en el reproductor.',
  ],
  fr: [
    'Découvrez la nouvelle présentation de l’accueil, des bibliothèques et des commandes de lecture.',
    'La configuration guidée vous aide à choisir le son, les sous-titres et les bibliothèques à afficher sur l’accueil.',
    'Modifiez le débit directement dans le lecteur.',
  ],
  it: [
    'Scopri il nuovo design della schermata Home, delle raccolte e dei controlli di riproduzione.',
    'La configurazione guidata ti aiuta a scegliere audio, sottotitoli e raccolte da mostrare nella Home.',
    'Modifica il bitrate direttamente nel lettore.',
  ],
  pt: [
    'Conheça o novo visual da tela inicial, das bibliotecas e dos controles de reprodução.',
    'A configuração guiada ajuda você a escolher o som, as legendas e as bibliotecas da tela inicial.',
    'Altere a taxa de bits diretamente no player.',
  ],
};

export const releaseHighlights = (): readonly string[] =>
  RELEASE_HIGHLIGHTS[getLocale()];

/**
 * One line per language, each written in that language, telling the viewer
 * Astra can be switched to it. The What's New notice lists the lines for every
 * language other than the one in use, because a household that updated from
 * an English-only version never saw the first-run picker. Set
 * `SHOW_LANGUAGE_LINES` to false once this has been announced, or keep it on
 * for the release that adds a new language (and add that language's line).
 */
export const SHOW_LANGUAGE_LINES = true;

export const LANGUAGE_LINES: Readonly<Record<Locale, string>> = {
  en: 'English: you can switch Astra to English under Settings → Language.',
  de:
    'Deutsch: Astra gibt es jetzt auf Deutsch. Stell es unter ' +
    'Einstellungen → Sprache ein.',
  es: 'Español: Astra ya está en español. Cámbialo en Ajustes → Idioma.',
  fr:
    'Français : Astra est maintenant en français. Changez la langue dans ' +
    'Paramètres → Langue.',
  it:
    'Italiano: Astra ora parla italiano. Cambia lingua in ' +
    'Impostazioni → Lingua.',
  pt:
    'Português: o Astra agora está em português. Mude em ' +
    'Configurações → Idioma.',
};

export const languageLines = (): string[] =>
  SHOW_LANGUAGE_LINES
    ? (Object.keys(LANGUAGE_LINES) as Locale[])
        .filter((locale) => locale !== getLocale())
        .map((locale) => LANGUAGE_LINES[locale])
    : [];

/**
 * The release these notes describe. A small patch leaves it alone: anyone who
 * already dismissed the notes is not shown them again, and the titles keep
 * naming the release the notes are about. Change both lines when the
 * highlights above are rewritten.
 */
export const NOTES_VERSION = '2.0.0';
const NOTES_BUILD = '20261221.02';

/**
 * Identity of the What's New notice, stored as
 * `AppStateConfig.acknowledgedNoticeId`.
 */
export const CURRENT_NOTICE_ID = `whats-new-${NOTES_VERSION}-${NOTES_BUILD}`;
