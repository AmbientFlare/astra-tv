import React from 'react';
import {render} from '@testing-library/react-native';
import {DetailHeader} from '../src/components/detail/DetailHeader';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const film: JellyfinMediaItem = {
  id: 'f1',
  name: 'Sample Film',
  type: 'Movie',
  communityRating: 7.84,
  genres: ['Drama', 'Mystery'],
  overview: 'Invented synopsis.',
};

const props = {
  infoParts: ['2019', '2h 14m', 'PG-13'],
  badges: ['4K', 'Atmos'],
  overviewLines: 4,
};

describe('DetailHeader', () => {
  it('shows the logo image when logoUrl is set, else the title text', () => {
    const withLogo = render(
      <DetailHeader
        item={{...film, logoUrl: 'https://x/Items/f1/Images/Logo'}}
        {...props}
      />,
    );
    expect(withLogo.getByTestId('detail-logo')).toBeTruthy();
    expect(withLogo.queryByTestId('detail-title')).toBeNull();

    const plain = render(<DetailHeader item={film} {...props} />);
    expect(plain.getByTestId('detail-title').props.children).toBe(
      'Sample Film',
    );
    expect(plain.queryByTestId('detail-logo')).toBeNull();
  });

  it('draws the info line with the star rating, genres and badges', () => {
    const view = render(<DetailHeader item={film} {...props} />);
    expect(view.getByTestId('detail-rating').props.children).toEqual([
      '★ ',
      '7.8',
    ]);
    expect(view.getByText('2019 · 2h 14m · PG-13')).toBeTruthy();
    expect(view.getByText('Drama · Mystery')).toBeTruthy();
    expect(view.getByText('4K')).toBeTruthy();
    expect(view.getByText('Atmos')).toBeTruthy();
    expect(view.getByTestId('detail-overview').props.numberOfLines).toBe(4);
  });

  it('leaves out the tagline row when there is none', () => {
    const none = render(<DetailHeader item={film} {...props} />);
    expect(none.queryByTestId('detail-tagline')).toBeNull();

    const some = render(
      <DetailHeader item={film} {...props} tagline="An invented line." />,
    );
    expect(some.getByTestId('detail-tagline').props.children).toBe(
      'An invented line.',
    );
  });
});
