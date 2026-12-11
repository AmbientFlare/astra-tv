// Each language's strings are loaded only when that language is in use, so a
// launch in English never builds the other five tables.

type I18n = typeof import('../src/i18n');

const OTHER_LOCALES = ['de', 'es', 'fr', 'it', 'pt'] as const;

const loadI18n = (partial: Partial<Record<string, object>> = {}) => {
  const evaluated: string[] = [];
  let i18n!: I18n;
  jest.isolateModules(() => {
    for (const locale of OTHER_LOCALES) {
      jest.doMock(`../src/i18n/locales/${locale}`, () => {
        evaluated.push(locale);
        const actual = jest.requireActual(`../src/i18n/locales/${locale}`);
        return partial[locale] ? {[locale]: partial[locale]} : actual;
      });
    }
    i18n = require('../src/i18n');
  });
  return {i18n, evaluated};
};

afterEach(() => {
  for (const locale of OTHER_LOCALES) {
    jest.dontMock(`../src/i18n/locales/${locale}`);
  }
});

it('builds no other language when the app runs in English', () => {
  const {i18n, evaluated} = loadI18n();
  expect(i18n.t('common.back')).toBe('Back');
  expect(i18n.isLocale('de')).toBe(true);
  expect(i18n.isLocale('xx')).toBe(false);
  expect(i18n.LANGUAGES).toHaveLength(6);
  expect(evaluated).toEqual([]);
});

it('builds only the chosen language, once', () => {
  const {i18n, evaluated} = loadI18n();
  i18n.setActiveLocale('de');
  expect(i18n.t('common.back')).toBe('Zurück');
  expect(i18n.t('common.cancel')).toBe('Abbrechen');
  expect(evaluated).toEqual(['de']);
});

it('falls back to English for a string the language lacks', () => {
  const {i18n} = loadI18n({fr: {'common.back': 'Retour'}});
  i18n.setActiveLocale('fr');
  expect(i18n.t('common.back')).toBe('Retour');
  expect(i18n.t('common.cancel')).toBe('Cancel');
});
