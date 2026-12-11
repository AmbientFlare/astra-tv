import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {PersonCard} from '../src/screens/SearchScreen/ResultCards';
import {colors} from '../src/theme';

describe('search person card', () => {
  it('a focused photo gets a white ring outside the picture', () => {
    const view = render(
      <PersonCard
        onSelect={jest.fn()}
        person={{
          id: 'p1',
          name: 'Ada Example',
          hasImage: true,
          imageUrl: 'http://x/a.jpg',
        }}
      />,
    );
    const ring = () =>
      StyleSheet.flatten(view.getByTestId('search-person-ring-p1').props.style);
    expect(ring().borderColor).toBe('transparent');
    fireEvent(view.getByTestId('search-person-p1'), 'focus');
    expect(ring().borderColor).toBe(colors.text.primary);
    expect(ring().borderWidth).toBeGreaterThanOrEqual(3);
  });
});
