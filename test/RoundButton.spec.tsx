import React from 'react';
import {render} from '@testing-library/react-native';

import {RoundButton} from '../src/components/RoundButton';

describe('RoundButton', () => {
  it('label hidden until focused', () => {
    const screen = render(
      <RoundButton icon="+" label="Add to list" onPress={jest.fn()} />,
    );
    expect(screen.queryByText('Add to list')).toBeNull();

    screen.rerender(
      <RoundButton focused icon="+" label="Add to list" onPress={jest.fn()} />,
    );
    expect(screen.getByText('Add to list')).toBeTruthy();
  });
});
