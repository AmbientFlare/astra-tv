import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {ResumePill} from '../src/components/detail/ResumePill';

const MINUTE = 600_000_000;
const movie = (resumeMinutes?: number) => ({
  id: 'f1',
  name: 'Sample Film',
  type: 'Movie',
  runTimeTicks: 90 * MINUTE,
  resumePositionTicks: resumeMinutes ? resumeMinutes * MINUTE : undefined,
});

describe('ResumePill', () => {
  it('90 min movie at 60 min shows "30m left" and a progress bar', () => {
    const view = render(<ResumePill item={movie(60)} onPress={jest.fn()} />);
    expect(view.getByText('Resume')).toBeTruthy();
    expect(view.getByText('30m left')).toBeTruthy();
    const bar = view.getByTestId('resume-progress');
    expect(bar.props.style).toMatchObject({height: 4});
    expect(
      StyleSheet.flatten(view.getByTestId('resume-progress-fill').props.style),
    ).toMatchObject({width: '67%'});
  });

  it('no progress shows Play and no bar', () => {
    const view = render(<ResumePill item={movie()} onPress={jest.fn()} />);
    expect(view.getByText('Play')).toBeTruthy();
    expect(view.queryByTestId('resume-progress')).toBeNull();
    expect(view.queryByText(/left/)).toBeNull();
  });

  it('turns white with dark text when focused, and presses', () => {
    const onPress = jest.fn();
    const view = render(<ResumePill item={movie()} onPress={onPress} />);
    const pill = view.getByTestId('resume-pill');
    fireEvent(pill, 'focus');
    expect(view.getByTestId('resume-pill').props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({backgroundColor: '#ffffff'}),
      ]),
    );
    expect(view.getByText('Play').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({color: '#0b0d10'})]),
    );
    fireEvent.press(pill);
    expect(onPress).toHaveBeenCalled();
  });
});
