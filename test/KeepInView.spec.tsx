import React from 'react';
import {Text} from 'react-native';
import {act, render} from '@testing-library/react-native';

import {
  scrollToReveal,
  useKeepInView,
} from '../src/components/detail/useKeepInView';

describe('scrollToReveal', () => {
  const view = {offset: 0, viewport: 540};

  it('leaves a section that is already on screen', () => {
    expect(scrollToReveal({y: 300, height: 60}, view, 16)).toBeNull();
  });

  it('scrolls down until a lower section ends just above the bottom', () => {
    expect(scrollToReveal({y: 440, height: 200}, view, 16)).toBe(116);
  });

  it('scrolls up until a higher section starts just below the top', () => {
    expect(
      scrollToReveal({y: 200, height: 60}, {offset: 400, viewport: 540}, 16),
    ).toBe(184);
  });

  it('never scrolls above the page', () => {
    expect(
      scrollToReveal({y: 8, height: 60}, {offset: 100, viewport: 540}, 16),
    ).toBe(0);
  });

  it('shows the start of a section taller than the screen', () => {
    expect(scrollToReveal({y: 600, height: 700}, view, 16)).toBe(584);
  });
});

describe('useKeepInView', () => {
  const setup = () => {
    const scrollTo = jest.fn();
    let keep!: ReturnType<typeof useKeepInView>;
    const Probe = () => {
      keep = useKeepInView();
      return <Text>probe</Text>;
    };
    render(<Probe />);
    (keep.scrollRef as {current: unknown}).current = {scrollTo};
    act(() => {
      keep.scrollProps.onLayout({
        nativeEvent: {layout: {x: 0, y: 0, width: 960, height: 540}},
      } as never);
      keep.layout('episodes')({
        nativeEvent: {layout: {x: 0, y: 440, width: 900, height: 200}},
      } as never);
    });
    return {keep, scrollTo};
  };

  it('scrolls a section that gets focus into view', () => {
    const {keep, scrollTo} = setup();

    act(() => keep.reveal('episodes'));

    expect(scrollTo).toHaveBeenCalledWith({y: 116, animated: true});
  });

  // A row brought to the top leaves room for the next one to peek in, which
  // the device needs before Down can reach it.
  it('brings a section to the top of the screen', () => {
    const {keep, scrollTo} = setup();

    act(() => keep.lead('episodes'));

    expect(scrollTo).toHaveBeenCalledWith({y: 424, animated: true});
  });

  it('leaves a section already at the top where it is', () => {
    const {keep, scrollTo} = setup();
    act(() => {
      keep.scrollProps.onScroll({
        nativeEvent: {contentOffset: {x: 0, y: 424}},
      } as never);
    });

    act(() => keep.lead('episodes'));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('goes back to the top', () => {
    const {keep, scrollTo} = setup();
    act(() => {
      keep.scrollProps.onScroll({
        nativeEvent: {contentOffset: {x: 0, y: 116}},
      } as never);
    });

    act(() => keep.top());

    expect(scrollTo).toHaveBeenCalledWith({y: 0, animated: true});
  });

  // The device places a held poster's pop-up from the page's last reported
  // scroll position; a throttled page can skip the report where it stops.
  it('reports every scroll step, so the page never stops unreported', () => {
    const {keep} = setup();

    expect(keep.scrollProps.scrollEventThrottle).toBe(0);
  });

  it('does nothing for a section it has not measured', () => {
    const {keep, scrollTo} = setup();

    act(() => keep.reveal('cast'));

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
