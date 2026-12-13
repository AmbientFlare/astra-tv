import {
  GENRE_SESSION_LIMIT,
  genreSessions,
  resetGenreSessions,
  takeGenreSession,
} from '../src/screens/GenresScreen/genreData';

beforeEach(() => {
  resetGenreSessions();
});

describe('remembered Genres pages', () => {
  it('gives back the same session for the same key', () => {
    const first = takeGenreSession('server|user|*');
    first.focusedName = 'Sample Genre';
    expect(takeGenreSession('server|user|*')).toBe(first);
  });

  it('keeps no more than the limit, dropping the least recently used', () => {
    for (let i = 0; i < GENRE_SESSION_LIMIT; i += 1) {
      takeGenreSession(`key-${i}`);
    }
    // Using the oldest makes it the newest; key-1 is now the oldest.
    takeGenreSession('key-0');
    takeGenreSession('key-extra');

    expect(genreSessions.size).toBe(GENRE_SESSION_LIMIT);
    expect(genreSessions.has('key-0')).toBe(true);
    expect(genreSessions.has('key-1')).toBe(false);
    expect(genreSessions.has('key-extra')).toBe(true);
  });
});
