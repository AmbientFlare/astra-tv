import {libraryCard} from '../src/screens/LibraryScreen/libraryCard';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const item = (extra: Partial<JellyfinMediaItem>) =>
  ({
    id: 'x',
    name: 'Sample Title',
    type: 'Movie',
    ...extra,
  } as JellyfinMediaItem);

describe('libraryCard', () => {
  it('a show with 4 unplayed shows a 4 badge', () => {
    const card = libraryCard(
      item({type: 'Series', unplayedItemCount: 4}),
      'posters',
    );
    expect(card.countPill).toBe('4');
  });

  it('a watched movie shows the check mark', () => {
    expect(libraryCard(item({isPlayed: true}), 'posters').countPill).toBe('✓');
  });

  it('a movie not yet watched has no badge', () => {
    expect(libraryCard(item({}), 'posters').countPill).toBeUndefined();
  });

  it('a fully watched show shows the check mark rather than a 0', () => {
    const card = libraryCard(
      item({type: 'Series', unplayedItemCount: 0, isPlayed: true}),
      'posters',
    );
    expect(card.countPill).toBe('✓');
  });

  it('subtitle is the year', () => {
    expect(libraryCard(item({productionYear: 1999}), 'posters').subtitle).toBe(
      '1999',
    );
  });

  it('posters use the poster art and backdrops the backdrop art', () => {
    const art = {
      imageUrl: 'https://img/poster',
      backdropUrl: 'https://img/wide',
    };
    expect(libraryCard(item(art), 'posters')).toMatchObject({
      shape: 'poster',
      imageUrl: 'https://img/poster',
    });
    expect(libraryCard(item(art), 'backdrops')).toMatchObject({
      shape: 'landscape',
      imageUrl: 'https://img/wide',
    });
    expect(
      libraryCard(item({imageUrl: 'https://img/poster'}), 'backdrops').imageUrl,
    ).toBe('https://img/poster');
  });
});
