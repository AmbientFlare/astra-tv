import {dedupeItems} from '../src/services/jellyfin/dedupe';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const item = (
  id: string,
  extra: Partial<JellyfinMediaItem> = {},
): JellyfinMediaItem => ({id, name: 'Sample Film', type: 'Movie', ...extra});

describe('dedupeItems', () => {
  it('keeps one of two items sharing a provider id', () => {
    const out = dedupeItems([
      item('a', {providerIds: {Tmdb: '42'}}),
      item('b', {name: 'Sample Film (copy)', providerIds: {tmdb: '42'}}),
    ]);
    expect(out.map((i) => i.id)).toEqual(['a']);
  });

  it("keeps the local copy over a remote one, in the first one's place", () => {
    const out = dedupeItems([
      item('x', {name: 'Other', productionYear: 2001}),
      item('remote', {locationType: 'Remote', providerIds: {Imdb: 'tt1'}}),
      item('local', {locationType: 'FileSystem', providerIds: {Imdb: 'tt1'}}),
    ]);
    expect(out.map((i) => i.id)).toEqual(['x', 'local']);
  });

  it('matches by name and year when provider ids are missing', () => {
    const out = dedupeItems([
      item('a', {productionYear: 2010}),
      item('b', {name: ' sample film ', productionYear: 2010}),
      item('c', {productionYear: 2011}),
    ]);
    expect(out.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('never merges a movie with a series of the same name', () => {
    const out = dedupeItems([
      item('m', {productionYear: 2010}),
      item('s', {type: 'Series', productionYear: 2010}),
    ]);
    expect(out).toHaveLength(2);
  });

  it('leaves episodes alone', () => {
    const out = dedupeItems([
      item('e1', {type: 'Episode', name: 'Pilot', productionYear: 2010}),
      item('e2', {type: 'Episode', name: 'Pilot', productionYear: 2010}),
    ]);
    expect(out).toHaveLength(2);
  });

  it('drops a repeated id', () => {
    expect(dedupeItems([item('a'), item('a')])).toHaveLength(1);
  });

  it('drops items already shown before', () => {
    const shown = [item('a', {providerIds: {Tvdb: '7'}})];
    const out = dedupeItems(
      [item('b', {providerIds: {Tvdb: '7'}}), item('c', {name: 'New'})],
      shown,
    );
    expect(out.map((i) => i.id)).toEqual(['c']);
  });
});
