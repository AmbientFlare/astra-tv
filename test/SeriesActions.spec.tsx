import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {useKeplerBackHandler} from '@amazon-devices/react-native-kepler';
import {SeriesActions} from '../src/screens/SeriesScreen/SeriesActions';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const mockFocus = jest.fn();

jest.mock(
  'react-native/Libraries/Components/Touchable/TouchableOpacity',
  () => {
    const MockReact = require('react');
    const {View} = require('react-native');
    return {
      __esModule: true,
      default: MockReact.forwardRef((props: any, ref: any) => {
        MockReact.useImperativeHandle(ref, () => ({
          requestTVFocus: () => mockFocus(props.testID),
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

const MINUTE = 600_000_000;
const nextUp = (extra: Partial<JellyfinMediaItem> = {}) =>
  ({
    id: 'e5',
    name: 'Sample Episode',
    type: 'Episode',
    parentIndexNumber: 2,
    indexNumber: 5,
    runTimeTicks: 40 * MINUTE,
    ...extra,
  } as JellyfinMediaItem);

const setup = (
  extra: Partial<React.ComponentProps<typeof SeriesActions>> = {},
) => {
  const handlers = {
    onResume: jest.fn(),
    onRandom: jest.fn(),
    onShuffle: jest.fn(),
    onMarkSeason: jest.fn(),
    onFavorite: jest.fn(),
    onTrailer: jest.fn(),
  };
  const view = render(
    <SeriesActions
      nextUp={nextUp()}
      seasonNumber={2}
      seasonPlayed={false}
      isFavorite={false}
      {...handlers}
      {...extra}
    />,
  );
  return {view, ...handlers};
};

beforeEach(() => {
  jest.useFakeTimers();
  mockFocus.mockClear();
  (useKeplerBackHandler as jest.Mock).mockReturnValue({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
  });
});
afterEach(() => jest.useRealTimers());

const flush = () =>
  act(() => {
    jest.advanceTimersByTime(200);
  });

describe('SeriesActions', () => {
  it('labels the pill with the next episode', () => {
    const resume = setup({
      nextUp: nextUp({resumePositionTicks: 10 * MINUTE}),
    });
    expect(resume.view.getByText('Resume S2 · E5')).toBeTruthy();
    expect(resume.view.getByText('30m left')).toBeTruthy();
    resume.view.unmount();

    const start = setup({
      nextUp: nextUp({parentIndexNumber: 1, indexNumber: 1}),
    });
    expect(start.view.getByText('Play S1 · E1')).toBeTruthy();
    fireEvent.press(start.view.getByTestId('resume-pill'));
    expect(start.onResume).toHaveBeenCalledTimes(1);
  });

  it('dice, shuffle and heart call their handlers', () => {
    const {view, onRandom, onShuffle, onFavorite} = setup();
    fireEvent.press(view.getByLabelText('Random episode'));
    fireEvent.press(view.getByLabelText('Shuffle series'));
    fireEvent.press(view.getByLabelText('Add to Favorites'));
    expect(onRandom).toHaveBeenCalledTimes(1);
    expect(onShuffle).toHaveBeenCalledTimes(1);
    expect(onFavorite).toHaveBeenCalledTimes(1);
  });

  it('cancel in the confirm dialog changes nothing and refocuses the button', () => {
    const {view, onMarkSeason} = setup();
    fireEvent.press(view.getByTestId('series-season-button'));
    expect(view.getByText('Mark season 2 as watched?')).toBeTruthy();
    flush();
    expect(mockFocus).toHaveBeenCalledWith('confirm-cancel');

    mockFocus.mockClear();
    fireEvent.press(view.getByTestId('confirm-cancel'));
    flush();
    expect(view.queryByTestId('confirm-dialog')).toBeNull();
    expect(onMarkSeason).not.toHaveBeenCalled();
    expect(mockFocus).toHaveBeenCalledWith('series-season-button');
  });

  it('confirm marks the season and calls onMarkSeason', () => {
    const {view, onMarkSeason} = setup();
    fireEvent.press(view.getByTestId('series-season-button'));
    fireEvent.press(view.getByTestId('confirm-confirm'));
    expect(onMarkSeason).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('a watched season asks about unwatched', () => {
    const {view} = setup({seasonPlayed: true});
    fireEvent.press(view.getByTestId('series-season-button'));
    expect(view.getByText('Mark season 2 as unwatched?')).toBeTruthy();
  });

  it('Trailer only with a trailer', () => {
    const none = setup();
    expect(none.view.queryByLabelText('Trailer')).toBeNull();
    none.view.unmount();

    const {view, onTrailer} = setup({trailerUrl: 'https://example.com/t'});
    fireEvent.press(view.getByLabelText('Trailer'));
    expect(onTrailer).toHaveBeenCalledWith('https://example.com/t');
  });
});
