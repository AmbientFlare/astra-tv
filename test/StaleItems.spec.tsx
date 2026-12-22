/**
 * Regression tests for items that vanish server-side.
 *
 * A library scan that misses a change leaves the app holding an id the server
 * no longer knows. The screens turn that into an error state with a way out
 * (see the "gone" cases in MovieScreen.spec and SeriesScreen.spec); what
 * counts as "missing" is decided here.
 */
import {
  isMissingItemError,
  ServerResponseError,
} from '../src/services/jellyfin';

describe('isMissingItemError', () => {
  it('recognises the statuses a removed item produces', () => {
    expect(isMissingItemError(new ServerResponseError('gone', 404))).toBe(true);
    expect(isMissingItemError(new ServerResponseError('bad id', 400))).toBe(
      true,
    );
  });

  it('leaves other failures to report themselves', () => {
    expect(isMissingItemError(new ServerResponseError('denied', 401))).toBe(
      false,
    );
    expect(isMissingItemError(new ServerResponseError('broken', 500))).toBe(
      false,
    );
    expect(isMissingItemError(new Error('network down'))).toBe(false);
  });
});
