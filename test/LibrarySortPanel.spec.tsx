import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';

import {SortPanel} from '../src/screens/LibraryScreen/SortPanel';

const mockBackListeners: Array<() => boolean> = [];

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useKeplerBackHandler: () => ({
      addEventListener: (_event: string, listener: () => boolean) => {
        mockBackListeners.push(listener);
        return {remove: jest.fn()};
      },
    }),
  };
});

const mockRequestFocus = jest.fn();

jest.mock(
  'react-native/Libraries/Components/Touchable/TouchableOpacity',
  () => {
    const MockReact = require('react');
    const {View} = require('react-native');
    return {
      __esModule: true,
      default: MockReact.forwardRef((props: any, ref: any) => {
        MockReact.useImperativeHandle(ref, () => ({
          requestTVFocus: mockRequestFocus,
        }));
        return MockReact.createElement(
          View,
          {...props, accessible: true},
          props.children,
        );
      }),
    };
  },
);

const setup = (sort: any = 'name', ascending = true, view: any = 'posters') => {
  const onChange = jest.fn();
  const view_ = render(
    <SortPanel
      ascending={ascending}
      onChange={onChange}
      onClose={jest.fn()}
      sort={sort}
      view={view}
    />,
  );
  return {...view_, onChange};
};

describe('SortPanel', () => {
  beforeEach(() => {
    mockBackListeners.length = 0;
    mockRequestFocus.mockClear();
  });

  it('picking Rating keeps the order', () => {
    const {getByTestId, onChange} = setup('name', false);
    fireEvent.press(getByTestId('sort-rating'));
    expect(onChange).toHaveBeenCalledWith({
      sort: 'rating',
      ascending: false,
      view: 'posters',
    });
  });

  it('Random hides the order choice', () => {
    expect(setup('name').queryByTestId('sort-ascending')).not.toBeNull();
    const random = setup('random');
    expect(random.queryAllByTestId('sort-ascending')).toHaveLength(0);
    expect(random.queryAllByTestId('sort-descending')).toHaveLength(0);
  });

  it('Backdrops sets view', () => {
    const {getByTestId, onChange} = setup();
    fireEvent.press(getByTestId('view-backdrops'));
    expect(onChange).toHaveBeenCalledWith({
      sort: 'name',
      ascending: true,
      view: 'backdrops',
    });
  });

  it('the Display rows sit under a Display heading', () => {
    const {getByText} = setup();
    expect(getByText('Display')).toBeTruthy();
  });

  it('Back closes the panel', () => {
    const onClose = jest.fn();
    render(
      <SortPanel
        ascending
        onChange={jest.fn()}
        onClose={onClose}
        sort="name"
        view="posters"
      />,
    );
    act(() => {
      mockBackListeners[mockBackListeners.length - 1]();
    });
    expect(onClose).toHaveBeenCalled();
  });
});
