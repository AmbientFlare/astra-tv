import React from 'react';
import {AccessibilityInfo} from 'react-native';
import {render} from '@testing-library/react-native';
import {
  AstraStage,
  stageHeight,
  stageImageUrl,
  HERO_HEIGHT,
  HERO_PILL_BOTTOM,
} from '@astra/home-native';
import type {StageItem} from '../src/screens/HomeScreen/stageItem';
import type {NoticeContent} from '../src/features/stageNotice/types';

const item: StageItem = {
  id: 'i1',
  title: 'Invented Title',
  logoUrl: 'https://x/Items/1/Images/Logo',
  subtitle: 'S01E02 · Invented Episode',
  year: '2024',
  rating: 'TV-14',
  runtime: '42m',
  communityRating: '7.9',
  badges: ['4K', 'Atmos'],
  synopsis: 'Invented synopsis text.',
  spoilerMasked: false,
  backdropUrl: 'https://x/Items/1/Images/Backdrop/0',
};

const notice: NoticeContent = {
  id: 'n1',
  title: 'Invented notice',
  body: 'Invented body',
  a11yLabel: 'Invented notice. Invented body',
};

const base = {
  item,
  prefetchUrls: [] as string[],
  variant: 'strip' as const,
  accent: '#7B61FF',
  notice: null,
};

const nativeProps = (ui: React.ReactElement) =>
  render(ui).getByTestId('native-host').props;

// `children` is React's own, not a prop the wrapper sends.
const undefinedEntries = (props: Record<string, unknown>) =>
  Object.entries(props).filter(([k, v]) => k !== 'children' && v === undefined);

describe('stageHeight', () => {
  it('gives the strip its height in dp', () => {
    expect(stageHeight('strip')).toBe(40);
  });

  it('gives the hero 356 dp, tall enough that only Row 1 fits below it, less any notice band above it', () => {
    expect(stageHeight('hero')).toBe(356);
    expect(stageHeight('hero', 60)).toBe(296);
    expect(HERO_HEIGHT).toBe(356);
  });

  it('keeps the More Info pill 24 dp above the hero bottom, where the native text block ends above it', () => {
    expect(HERO_PILL_BOTTOM).toBe(24);
  });

  it('matches the native stage, which scales its text by the hero height', () => {
    const fs = jest.requireActual('fs');
    const path = jest.requireActual('path');
    const source: string = fs.readFileSync(
      path.join(
        __dirname,
        '../packages/astra-home-native/kepler/stage/AstraStageViewManager.cpp',
      ),
      'utf8',
    );
    const constant = (name: string) =>
      Number(source.match(new RegExp(`${name} = ([0-9.]+)f;`))?.[1]);
    expect(constant('kHeroHeight')).toBe(HERO_HEIGHT);
    expect(constant('kHeroPillBottom')).toBe(HERO_PILL_BOTTOM);
  });
});

describe('the retired Home header styles', () => {
  it('are gone from the package', () => {
    const native = jest.requireActual('@astra/home-native');
    expect(native.variantForHeader).toBeUndefined();
  });
});

describe('stageImageUrl', () => {
  it('asks for a 1280-wide backdrop at quality 80', () => {
    expect(stageImageUrl('https://x/a')).toBe(
      'https://x/a?maxWidth=1280&quality=80',
    );
    expect(stageImageUrl('https://x/a?tag=1')).toBe(
      'https://x/a?tag=1&maxWidth=1280&quality=80',
    );
  });
});

describe('AstraStage', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  });
  afterEach(() => jest.restoreAllMocks());

  it('flattens the item into native props with no undefined values', () => {
    const props = nativeProps(<AstraStage {...base} />);
    expect(props.hasItem).toBe(true);
    expect(props.title).toBe('Invented Title');
    expect(props.logoUrl).toBe('https://x/Items/1/Images/Logo');
    expect(props).not.toHaveProperty('subtitle');
    expect(props).not.toHaveProperty('metaLine');
    expect(props).not.toHaveProperty('clockText');
    expect(props.stripLine).toBe('Invented Title · 2024 · 42m');
    expect(props.badges).toBe('4K|Atmos');
    expect(props.synopsis).toBe('Invented synopsis text.');
    expect(props.backdropUrl).toBe(
      'https://x/Items/1/Images/Backdrop/0?maxWidth=1280&quality=80',
    );
    expect(props.variant).toBe('strip');
    expect(props.accent).toBe('#7B61FF');
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('sends empty strings for the parts an item lacks', () => {
    const bare: StageItem = {
      id: 'i2',
      title: 'Bare',
      badges: [],
      spoilerMasked: false,
    };
    const props = nativeProps(<AstraStage {...base} item={bare} />);
    expect(props.logoUrl).toBe('');
    expect(props.stripLine).toBe('Bare');
    expect(props.badges).toBe('');
    expect(props.backdropUrl).toBe('');
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('sends empty hero fields for an item that has none', () => {
    const props = nativeProps(<AstraStage {...base} />);
    expect(props.artKind).toBe('');
    expect(props.fillUrl).toBe('');
    expect(props.factsLine).toBe('');
    expect(props.pageCount).toBe(0);
    expect(props.pageIndex).toBe(0);
  });

  it('flattens the hero fields, keeping the small fill unsized', () => {
    const props = nativeProps(
      <AstraStage
        {...base}
        variant="hero"
        item={{
          ...item,
          artKind: 'posterOnBlur',
          fillUrl: 'https://x/p?fillWidth=96',
          facts: 'Drama · 2019',
          pageCount: 10,
          pageIndex: 3,
        }}
      />,
    );
    expect(props.artKind).toBe('posterOnBlur');
    expect(props.fillUrl).toBe('https://x/p?fillWidth=96');
    expect(props.factsLine).toBe('Drama · 2019');
    expect(props.pageCount).toBe(10);
    expect(props.pageIndex).toBe(3);
    expect(props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({height: HERO_HEIGHT})]),
    );
    expect(props.accessibilityLabel).toContain('Drama · 2019');
  });

  it('renders the empty scrim for no item without throwing', () => {
    const props = nativeProps(<AstraStage {...base} item={null} />);
    expect(props.hasItem).toBe(false);
    expect(props.title).toBe('');
    expect(props.backdropUrl).toBe('');
    expect(undefinedEntries(props)).toEqual([]);
  });

  it('joins the prefetch URLs at backdrop size', () => {
    const props = nativeProps(
      <AstraStage {...base} prefetchUrls={['https://x/a', 'https://x/b']} />,
    );
    expect(props.prefetchUrls).toBe(
      'https://x/a?maxWidth=1280&quality=80|https://x/b?maxWidth=1280&quality=80',
    );
  });

  it('sends no notice props when there is no notice', () => {
    const props = nativeProps(<AstraStage {...base} />);
    for (const key of [
      'noticeId',
      'noticeTitle',
      'noticeBody',
      'noticeImageUrl',
    ]) {
      expect(key in props).toBe(false);
    }
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it('draws a notice and announces it once', () => {
    const screen = render(<AstraStage {...base} notice={notice} />);
    const props = screen.getByTestId('native-host').props;
    expect(props.noticeId).toBe('n1');
    expect(props.noticeTitle).toBe('Invented notice');
    expect(props.noticeBody).toBe('Invented body');
    expect(props.noticeImageUrl).toBe('');
    screen.rerender(
      <AstraStage {...base} notice={notice} item={{...item, title: 'Next'}} />,
    );
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Invented notice. Invented body',
    );
  });

  it('labels the stage for VoiceView without announcing focus moves', () => {
    const props = nativeProps(<AstraStage {...base} />);
    expect(props.accessibilityLabel).toContain('Invented Title');
    expect(props.accessibilityLabel).toContain('S01E02 · Invented Episode');
    expect(props.accessibilityLiveRegion).toBeUndefined();
    expect(props.focusable).toBe(false);
  });

  it('sizes itself to the variant height', () => {
    const props = nativeProps(<AstraStage {...base} variant="strip" />);
    expect(props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({height: 40})]),
    );
  });
});
