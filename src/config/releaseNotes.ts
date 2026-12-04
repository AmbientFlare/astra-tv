import {APP_VERSION, BUILD_NUMBER} from './app';

import {getLocale, Locale} from '../i18n';

/**
 * What changed in this release, in the words a viewer would use rather than
 * the words the code uses. This is the single source: the About page lists it,
 * and the one-time What's New notice shows it after an update. Rewrite the
 * list on every version bump, and keep it to the handful of things somebody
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
    'The time of day at the top right of the player whenever the controls are up, including while paused.',
    'Next episode with the remote: with the controls up, an episode that has a next one shows ▼ Next Episode, and Down plays it.',
    'Fewer crashes when leaving the player and when playing very large 4K files.',
  ],
  de: [
    'Die Uhrzeit oben rechts im Player, sobald die Steuerung eingeblendet ist, auch beim Pausieren.',
    'Nächste Folge per Fernbedienung: Bei eingeblendeter Steuerung zeigt eine Folge mit Nachfolger ▼ Nächste Folge, und Runter spielt sie ab.',
    'Weniger Abstürze beim Verlassen des Players und bei sehr großen 4K-Dateien.',
  ],
  es: [
    'La hora en la esquina superior derecha del reproductor siempre que se ven los controles, también en pausa.',
    'Siguiente episodio con el mando: con los controles visibles, un episodio que tiene otro a continuación muestra ▼ Siguiente episodio, y Abajo lo reproduce.',
    'Menos cierres inesperados al salir del reproductor y con archivos 4K muy grandes.',
  ],
  fr: [
    'L’heure en haut à droite du lecteur dès que les commandes sont affichées, y compris en pause.',
    'Épisode suivant à la télécommande : commandes affichées, un épisode qui a une suite indique ▼ Épisode suivant, et Bas le lance.',
    'Moins de plantages en quittant le lecteur et avec les très gros fichiers 4K.',
  ],
  it: [
    'L’ora in alto a destra nel player ogni volta che i controlli sono visibili, anche in pausa.',
    'Episodio successivo dal telecomando: con i controlli visibili, un episodio che ne ha uno dopo mostra ▼ Episodio successivo, e Giù lo avvia.',
    'Meno arresti anomali quando si esce dal player e con file 4K molto grandi.',
  ],
  pt: [
    'A hora no canto superior direito do player sempre que os controles aparecem, inclusive em pausa.',
    'Próximo episódio pelo controle: com os controles visíveis, um episódio que tem continuação mostra ▼ Próximo episódio, e Baixo o reproduz.',
    'Menos travamentos ao sair do player e com arquivos 4K muito grandes.',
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
 * Identity of the What's New notice, stored as
 * `AppStateConfig.acknowledgedNoticeId`. The build number is part of it, so
 * every build shows the notice once — that is what test builds want, since a
 * rebuilt version is a different set of changes. Drop `BUILD_NUMBER` here to
 * go back to one prompt per released version.
 */
export const CURRENT_NOTICE_ID = `whats-new-${APP_VERSION}-${BUILD_NUMBER}`;
