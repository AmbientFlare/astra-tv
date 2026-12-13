import React from 'react';
import {render} from '@testing-library/react-native';
import {
  AstraPlayerButtons,
  AstraPlayerChapters,
  AstraPlayerChrome,
  AstraSeekBar,
  BUTTONS_HEIGHT,
  CHAPTERS_HEIGHT,
  SEEKBAR_HEIGHT,
} from '@astra/home-native';

const nativeProps = (ui: React.ReactElement) =>
  render(ui).getByTestId('native-host').props;

const undefinedEntries = (props: Record<string, unknown>) =>
  Object.entries(props).filter(([k, v]) => k !== 'children' && v === undefined);

describe('<AstraPlayerChrome>', () => {
  it('sends empty strings for everything it was not given', () => {
    const props = nativeProps(
      <AstraPlayerChrome showTop={false} showBottom={false} palette="" />,
    );
    expect(props).toMatchObject({
      title: '',
      subtitle: '',
      statusText: '',
      holdKind: '',
      holdFillMs: 0,
      holdLabel: '',
      notice: '',
      palette: '',
      focusable: false,
    });
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('flattens the hold and the notice', () => {
    const props = nativeProps(
      <AstraPlayerChrome
        title="Invented Title"
        subtitle="S1 E2"
        statusText="Paused"
        showTop
        showBottom
        hold={{kind: 'next', fillMs: 1500, label: 'Next episode'}}
        notice="No next episode"
        palette="accent=#4CC9F0FF"
      />,
    );
    expect(props).toMatchObject({
      title: 'Invented Title',
      showTop: true,
      showBottom: true,
      holdKind: 'next',
      holdFillMs: 1500,
      holdLabel: 'Next episode',
      notice: 'No next episode',
      palette: 'accent=#4CC9F0FF',
    });
  });
});

describe('<AstraSeekBar>', () => {
  it('sends -1 for no preview and no buffer, and no thumbnail', () => {
    const props = nativeProps(
      <AstraSeekBar positionSec={10} durationSec={100} palette="" />,
    );
    expect(props).toMatchObject({
      positionSec: 10,
      durationSec: 100,
      previewSec: -1,
      bufferedSec: -1,
      chapterTicks: '',
      variant: 'full',
      focused: false,
      targetLabel: '',
      stepLabel: '',
      thumbUrl: '',
      thumbW: 0,
      releaseImages: false,
    });
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('flattens ticks and the thumbnail, and fixes the height', () => {
    const props = nativeProps(
      <AstraSeekBar
        positionSec={10}
        durationSec={100}
        previewSec={40}
        bufferedSec={60}
        chapterTicks={[0, 30.5, 70]}
        variant="peek"
        focused
        targetLabel="0:40"
        stepLabel="+30 s"
        thumb={{
          thumbUrl: 'sheet/0.jpg',
          thumbX: 320,
          thumbY: 180,
          thumbW: 320,
          thumbH: 180,
          thumbSheetW: 3200,
          thumbSheetH: 1800,
        }}
        releaseImages
        palette="accent=#4CC9F0FF"
      />,
    );
    expect(props).toMatchObject({
      previewSec: 40,
      bufferedSec: 60,
      chapterTicks: '0|30.5|70',
      variant: 'peek',
      focused: true,
      targetLabel: '0:40',
      stepLabel: '+30 s',
      thumbUrl: 'sheet/0.jpg',
      thumbX: 320,
      thumbSheetH: 1800,
      releaseImages: true,
    });
    expect(props.style).toEqual([undefined, {height: SEEKBAR_HEIGHT}]);
  });
});

describe('<AstraPlayerButtons>', () => {
  it('sends no focus, a playing icon and no step number by default', () => {
    const props = nativeProps(<AstraPlayerButtons buttons={[]} palette="" />);
    expect(props).toMatchObject({
      buttons: '',
      focusIndex: -1,
      paused: false,
      seekStepSec: 0,
      palette: '',
      focusable: false,
    });
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('encodes id and label, and fixes the height', () => {
    const props = nativeProps(
      <AstraPlayerButtons
        buttons={[
          {id: 'skipBack', label: 'Skip back'},
          {id: 'playPause', label: 'Play: now | later'},
          {id: 'options', label: 'Options'},
        ]}
        focusIndex={1}
        paused
        seekStepSec={30}
        palette="accent=#4CC9F0FF"
      />,
    );
    expect(props).toMatchObject({
      buttons: 'skipBack:Skip back|playPause:Play: now / later|options:Options',
      focusIndex: 1,
      paused: true,
      seekStepSec: 30,
      palette: 'accent=#4CC9F0FF',
    });
    expect(props.style).toEqual([undefined, {height: BUTTONS_HEIGHT}]);
  });
});

describe('<AstraPlayerChapters>', () => {
  it('sends no focus and no pictures by default', () => {
    const props = nativeProps(<AstraPlayerChapters chapters={[]} palette="" />);
    expect(props).toMatchObject({
      chapters: '',
      focusIndex: -1,
      pictures: '',
      releaseImages: false,
      palette: '',
      focusable: false,
    });
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('encodes name and start time, and fixes the height', () => {
    const props = nativeProps(
      <AstraPlayerChapters
        chapters={[
          {name: 'Opening', startLabel: '0:00'},
          {name: 'Part Two; the | sequel', startLabel: '1:02:03'},
        ]}
        focusIndex={1}
        pictures={'CP1\n-\nU|chapter/1.jpg'}
        releaseImages
        palette="accent=#4CC9F0FF"
      />,
    );
    expect(props).toMatchObject({
      chapters: '0:00;Opening|1:02:03;Part Two; the / sequel',
      focusIndex: 1,
      pictures: 'CP1\n-\nU|chapter/1.jpg',
      releaseImages: true,
    });
    expect(props.style).toEqual([undefined, {height: CHAPTERS_HEIGHT}]);
  });
});
