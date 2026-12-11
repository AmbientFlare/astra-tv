import React, {useCallback, useEffect, useState} from 'react';
import {AppState} from 'react-native';
import {startCrashCapture, telemetryAppState} from './services/telemetry';
import {afterLaunch} from './services/startup/afterLaunch';
import {startDiagnostics} from './services/startup/diagnostics';
import {RootNavigator} from './navigation';
import {startTailnetIfEnabled} from './services/tailnet';
import {LanguageContext, Locale, setActiveLocale, storeLocale} from './i18n';

export const App = () => {
  // The navigator is keyed on this, so a language change remounts every
  // screen and they re-read their text. This returns the user to Home.
  const [generation, setGeneration] = useState(0);
  const changeLanguage = useCallback((next: Locale) => {
    setActiveLocale(next);
    storeLocale(next)
      .catch(() => undefined)
      .then(() => setGeneration((value) => value + 1));
  }, []);

  useEffect(() => {
    // Before anything talks to the server: a tailnet server is only reachable through it.
    startTailnetIfEnabled().catch(() => undefined);
    // Crash capture starts now, so a crash during launch is still kept: it
    // stores the tail and holds launch events, and sends nothing.
    startCrashCapture().catch(() => undefined);
    // The rest of telemetry, crash reports and the capability probes wait
    // until the first screen has drawn: nothing on it depends on them.
    const cancelDiagnostics = afterLaunch(startDiagnostics);
    const subscription = AppState.addEventListener('change', (state) =>
      telemetryAppState(state === 'active'),
    );
    return () => {
      cancelDiagnostics();
      subscription.remove();
    };
  }, []);
  return (
    <LanguageContext.Provider value={changeLanguage}>
      <RootNavigator key={generation} />
    </LanguageContext.Provider>
  );
};
