import {useEffect, useState} from 'react';

/**
 * Shortest search the grid sends. One letter matches most of a library, which
 * is a slower way to show what the unfiltered grid already shows.
 */
export const LIBRARY_SEARCH_MIN_LENGTH = 2;

/** Typing pause before the grid is searched, so each letter is not a request. */
const SEARCH_DEBOUNCE_MS = 400;

/** The search the grid should run for what is in the field, or '' for none. */
export const librarySearchTerm = (draft: string) => {
  const trimmed = draft.trim();
  return trimmed.length >= LIBRARY_SEARCH_MIN_LENGTH ? trimmed : '';
};

/**
 * The library's search: `draft` is what is in the field, `term` what the grid
 * is searched for, a moment after typing stops.
 */
export const useLibrarySearch = (restoredTerm: string) => {
  const [term, setTerm] = useState(restoredTerm);
  const [draft, setDraft] = useState(restoredTerm);

  useEffect(() => {
    const next = librarySearchTerm(draft);
    if (next === term) {
      return;
    }
    // Clearing the field shows the whole library at once; only typing waits.
    if (!next) {
      setTerm('');
      return;
    }
    const timeout = setTimeout(() => setTerm(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [draft, term]);

  return {
    term,
    draft,
    setDraft,
    /** Applies what is typed now, without waiting for the pause. */
    submit: () => setTerm(librarySearchTerm(draft)),
    clear: () => {
      setDraft('');
      setTerm('');
    },
  };
};
