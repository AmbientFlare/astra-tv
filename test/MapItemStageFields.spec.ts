import {mapItem} from '../src/services/jellyfin/shared';

describe('mapItem stage fields', () => {
  const base = 'https://h';

  it('maps the logo, series fanart, last played time and codec profile', () => {
    const item = mapItem(base, 'tok', {
      Id: 'e1',
      Type: 'Episode',
      ParentLogoItemId: 's1',
      ParentLogoImageTag: 'lt',
      ParentBackdropItemId: 's1',
      ParentBackdropImageTags: ['bt'],
      UserData: {LastPlayedDate: '2026-03-01T00:00:00Z'},
      MediaSources: [
        {MediaStreams: [{Type: 'Audio', Codec: 'dts', Profile: 'DTS-HD MA'}]},
      ],
    });
    expect(item.logoUrl).toContain('/Items/s1/Images/Logo');
    expect(item.seriesBackdropUrl).toContain('/Items/s1/Images/Backdrop/0');
    expect(item.lastPlayedDate).toBe('2026-03-01T00:00:00Z');
    expect(item.mediaStreams?.[0].profile).toBe('DTS-HD MA');
  });

  it('prefers the item’s own logo and leaves missing art undefined', () => {
    expect(
      mapItem(base, 'tok', {Id: 'm1', ImageTags: {Logo: 'own'}}).logoUrl,
    ).toContain('/Items/m1/Images/Logo');
    const bare = mapItem(base, 'tok', {Id: 'm2'});
    expect(bare.logoUrl).toBeUndefined();
    expect(bare.seriesBackdropUrl).toBeUndefined();
  });
});
