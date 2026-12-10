import React from 'react';
import {StyleSheet} from 'react-native';
import {render} from '@testing-library/react-native';
import {RoundButton} from '../src/components/RoundButton';
import {ResumePill} from '../src/components/detail/ResumePill';
import {DetailHeader} from '../src/components/detail/DetailHeader';
import {CastRow} from '../src/components/detail/CastRow';
import {SIMILAR_CARD_SIZE} from '../src/components/detail/SimilarRow';

// The movie and series pages fit on one 960x540 screen: title, overview,
// buttons, cast and More Like This, at the scale of other TV apps (about
// 11 dp text) rather than sized for across a large room.
const flat = (node: {props: {style?: unknown}}) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, number>;

describe('detail page scale', () => {
  it('round buttons are about 36 dp', () => {
    const screen = render(
      <RoundButton icon="✓" label="Watched" onPress={jest.fn()} testID="b" />,
    );
    expect(flat(screen.getByTestId('b')).height).toBeLessThanOrEqual(36);
  });

  it('the play pill is about 32 dp tall', () => {
    const screen = render(
      <ResumePill item={{}} onPress={jest.fn()} />,
    );
    expect(
      flat(screen.getByTestId('resume-pill')).minHeight,
    ).toBeLessThanOrEqual(32);
  });

  it('the overview is small body text', () => {
    const screen = render(
      <DetailHeader
        badges={[]}
        infoParts={['2020']}
        item={{name: 'Sample', overview: 'Words.'}}
        overviewLines={3}
      />,
    );
    expect(
      flat(screen.getByTestId('detail-overview')).fontSize,
    ).toBeLessThanOrEqual(12);
    expect(
      flat(screen.getByTestId('detail-title')).fontSize,
    ).toBeLessThanOrEqual(32);
  });

  it('cast photos are about 56 dp', () => {
    const screen = render(
      <CastRow
        onSelectPerson={jest.fn()}
        people={[
          {id: 'p1', name: 'Ada Example', type: 'Actor', imageUrl: 'x.jpg'},
        ]}
      />,
    );
    expect(
      flat(screen.getByTestId('cast-photo-p1')).height,
    ).toBeLessThanOrEqual(56);
  });

  it('More Like This posters are about 76x114', () => {
    expect(SIMILAR_CARD_SIZE.height).toBeLessThanOrEqual(115);
  });
});
