// The onboarding language page preselects the Fire TV's own language.

import {systemLocale} from '../src/i18n';

const mockLocale = (tag: string | Error) => {
  jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((() => {
    if (tag instanceof Error) {
      throw tag;
    }
    return {resolvedOptions: () => ({locale: tag})};
  }) as unknown as typeof Intl.DateTimeFormat);
};

afterEach(() => {
  jest.restoreAllMocks();
});

it('maps es-MX to es', () => {
  mockLocale('es-MX');
  expect(systemLocale()).toBe('es');
});

it('maps pt-BR to pt', () => {
  mockLocale('pt-BR');
  expect(systemLocale()).toBe('pt');
});

it('falls back to en for an unsupported language', () => {
  mockLocale('ja-JP');
  expect(systemLocale()).toBe('en');
});

it('falls back to en when the lookup throws', () => {
  mockLocale(new Error('no Intl'));
  expect(systemLocale()).toBe('en');
});
