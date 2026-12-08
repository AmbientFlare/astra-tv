import {useCallback, useEffect, useMemo, useState} from 'react';
import type {JellyfinLibrary} from '../../services/jellyfin';
import {searchChannels, searchPeople} from '../../services/jellyfin/search';
import type {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';
import {
  applyKey,
  combineSearch,
  createSearchRunner,
  SEARCH_DEBOUNCE_MS,
  SearchResults,
} from './searchModel';
import {searchMedia} from './searchMedia';

/** The term, what the server found for it, and how that search is going. */
export const useSearchState = (
  serverProfile: ServerProfile,
  libraries: JellyfinLibrary[],
  hiddenLibraryIds: readonly string[],
  hasLiveTv: boolean,
) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>({term: '', rows: []});
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const session = useMemo(
    () => ({
      serverUrl: serverProfile.serverUrl,
      accessToken: serverProfile.accessToken,
      userId: serverProfile.userId,
    }),
    [serverProfile],
  );
  // One runner per set of inputs: it is what drops a slower, older search.
  const runner = useMemo(
    () =>
      createSearchRunner(async (term) => {
        const settled = await Promise.allSettled([
          searchMedia(session, term, libraries, hiddenLibraryIds),
          searchPeople(
            session.serverUrl,
            session.accessToken,
            session.userId,
            term,
          ),
          ...(hasLiveTv ? [searchChannels(session, term)] : []),
        ]);
        const combined = combineSearch(settled);
        return {...combined, term};
      }),
    [hasLiveTv, hiddenLibraryIds, libraries, session],
  );

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults({term, rows: []});
      setErrorText(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      setErrorText(null);
      try {
        const response = await runner.run(term);
        if (active && response !== 'stale') setResults(response);
      } catch {
        if (active) setErrorText(t('search.failed'));
      } finally {
        if (active) setLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, revision, runner]);

  const pressKey = useCallback(
    (key: string) => setQuery((current) => applyKey(current, key)),
    [],
  );
  const retry = useCallback(() => setRevision((value) => value + 1), []);

  return {query, setQuery, results, loading, errorText, pressKey, retry};
};
