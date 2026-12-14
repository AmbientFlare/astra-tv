import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import {en, MessageKey, Messages} from './locales/en';

export type Locale = 'en' | 'de' | 'es' | 'fr' | 'it' | 'pt';
export type {MessageKey};

// Each language is listed under its own name, so someone who does not read
// English can still find theirs on the first screen.
export const LANGUAGES: ReadonlyArray<{locale: Locale; name: string}> = [
  {locale: 'en', name: 'English'},
  {locale: 'de', name: 'Deutsch'},
  {locale: 'es', name: 'Español'},
  {locale: 'fr', name: 'Français'},
  {locale: 'it', name: 'Italiano'},
  {locale: 'pt', name: 'Português'},
];

// Only the language in use is loaded: each table holds some 800 strings, and
// building all six was work every launch paid for on a slow stick. English is
// always there, as the fallback for any string a language lacks.
const loaders: Record<Locale, () => Messages> = {
  en: () => en,
  de: () => require('./locales/de').de,
  es: () => require('./locales/es').es,
  fr: () => require('./locales/fr').fr,
  it: () => require('./locales/it').it,
  pt: () => require('./locales/pt').pt,
};
const catalogs: Partial<Record<Locale, Messages>> = {};
const catalog = (locale: Locale): Messages =>
  (catalogs[locale] ??= loaders[locale]());

// BCP 47 tags for date and time formatting. Portuguese is Brazilian because
// Brazil is the only Portuguese-speaking Fire TV market.
const LOCALE_TAGS: Record<Locale, string> = {
  en: 'en-US',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
  it: 'it-IT',
  pt: 'pt-BR',
};

const LANGUAGE_KEY = 'astra.language.v1';

let currentLocale: Locale = 'en';

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && value in LOCALE_TAGS;

// The Fire TV's own language, for preselecting a choice. Never throws.
export const systemLocale = (): Locale => {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale;
    const language = tag.slice(0, 2).toLowerCase();
    return isLocale(language) ? language : 'en';
  } catch {
    return 'en';
  }
};

export const getLocale = (): Locale => currentLocale;

export const getLocaleTag = (): string => LOCALE_TAGS[currentLocale];

// Text is read through t() at render time, so the app shell remounts the
// navigator after calling this rather than every screen subscribing.
export const setActiveLocale = (locale: Locale): void => {
  currentLocale = locale;
};

export type MessageParams = Record<string, string | number>;

const interpolate = (template: string, params?: MessageParams): string =>
  params
    ? template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in params ? String(params[name]) : match,
      )
    : template;

export const t = (key: MessageKey, params?: MessageParams): string =>
  interpolate(catalog(currentLocale)[key] ?? en[key], params);

// Keys that come in `.one` / `.other` pairs, named without the suffix.
export type PluralKey = {
  [K in MessageKey]: K extends `${infer Base}.one` ? Base : never;
}[MessageKey];

// French and Brazilian Portuguese treat zero as singular; the other four use
// the singular for exactly one.
const isSingular = (count: number): boolean =>
  currentLocale === 'fr' || currentLocale === 'pt'
    ? Math.abs(count) < 2
    : count === 1;

export const tn = (
  key: PluralKey,
  count: number,
  params?: MessageParams,
): string =>
  t(`${key}.${isSingular(count) ? 'one' : 'other'}` as MessageKey, {
    count,
    ...params,
  });

export const readStoredLocale = async (): Promise<Locale | null> => {
  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
};

export const storeLocale = async (locale: Locale): Promise<void> => {
  await AsyncStorage.setItem(LANGUAGE_KEY, locale);
};

export {LanguageContext, useChangeLanguage} from './LanguageContext';
