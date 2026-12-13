import React from 'react';
import {ScrollView, StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

import {
  useKeplerBackHandler,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {pressTargetCommands} from '@astra/home-native';
import {PersonDetailScreen} from '../src/screens/PersonDetailScreen';
import {getItemsByPerson, getPerson} from '../src/services/jellyfin';
import type {
  JellyfinMediaItem,
  JellyfinPerson,
} from '../src/services/jellyfin/types';
import type {ServerProfile} from '../src/services/storage';
import {colors} from '../src/theme';
import {SIMILAR_CARD_SIZE} from '../src/components/detail/SimilarRow';

jest.mock('../src/services/jellyfin', () => ({
  getItemsByPerson: jest.fn(),
  getPerson: jest.fn(),
  getSeriesNextUp: jest.fn(async () => null),
  refreshPerson: jest.fn(async () => undefined),
}));

const mockRequestFocus = jest.fn();

jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    __esModule: true,
    default: MockReact.forwardRef((props: any, ref: any) => {
      MockReact.useImperativeHandle(ref, () => ({
        requestTVFocus: () => mockRequestFocus(props.testID),
      }));
      return MockReact.createElement(
        View,
        {...props, accessible: true},
        props.children,
      );
    }),
  };
});

const profile: ServerProfile = {
  accessToken: 'token-123',
  id: 'server:user',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
};

const person = (extra: Partial<JellyfinPerson> = {}): JellyfinPerson => ({
  hasImage: false,
  id: 'p1',
  name: 'Ada Example',
  ...extra,
});

const title = (id: string, extra: Partial<JellyfinMediaItem> = {}) =>
  ({id, name: `Title ${id}`, type: 'Movie', ...extra} as JellyfinMediaItem);

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) {
      await Promise.resolve();
    }
  });
};

const open = async (
  loaded: JellyfinPerson,
  titles: JellyfinMediaItem[] = [],
  props: Partial<React.ComponentProps<typeof PersonDetailScreen>> = {},
) => {
  (getPerson as jest.Mock).mockResolvedValue(loaded);
  (getItemsByPerson as jest.Mock).mockResolvedValue(titles);
  const onSelectItem = jest.fn();
  const onPlay = jest.fn();
  const screen = render(
    <PersonDetailScreen
      hiddenLibraryIds={[]}
      libraries={[]}
      onPlay={onPlay}
      onSelectItem={onSelectItem}
      personId="p1"
      personName="Ada Example"
      serverProfile={profile}
      {...props}
    />,
  );
  await settle();
  return {screen, onSelectItem, onPlay};
};

const press = (eventType: string) => {
  const handler = jest.mocked(useTVEventHandler).mock.calls.at(-1)?.[0] as (e: {
    eventType: string;
    eventKeyAction: number;
  }) => void;
  act(() => handler({eventType, eventKeyAction: 0}));
};

beforeEach(() => {
  jest.resetAllMocks();
  mockRequestFocus.mockClear();
  (useKeplerBackHandler as jest.Mock).mockReturnValue({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
  });
  (getSeriesNextUp as jest.Mock).mockResolvedValue(null);
});

// Imported late so resetAllMocks above can reach it.
import {getSeriesNextUp} from '../src/services/jellyfin';

describe('PersonDetailScreen', () => {
  it('no photo shows initials', async () => {
    const {screen} = await open(person());
    expect(screen.getByTestId('person-initials').props.children).toBe('AE');
    expect(screen.queryByTestId('person-photo')).toBeNull();
    const circle = screen.getByTestId('person-headshot');
    expect(circle.props.style).toMatchObject({
      backgroundColor: colors.surface.initials,
      // A poster's height, so the header and the first row share a screen.
      height: SIMILAR_CARD_SIZE.height,
      width: SIMILAR_CARD_SIZE.height,
    });
  });

  it('a photo replaces the initials', async () => {
    const {screen} = await open(
      person({hasImage: true, imageUrl: 'https://media.example.com/p.jpg'}),
    );
    expect(screen.getByTestId('person-photo')).toBeTruthy();
    expect(screen.queryByTestId('person-initials')).toBeNull();
  });

  it('died person shows the age at death', async () => {
    const {screen} = await open(
      person({
        birthDate: '1950-03-03T00:00:00Z',
        deathDate: '2000-03-02T00:00:00Z',
      }),
    );
    const line = screen.getByTestId('person-life-line');
    const text = [line.props.children].flat().join('');
    expect(text).toContain('Born');
    expect(text).toContain('Died');
    expect(text).toContain('aged 49');
  });

  it('no titles shows the empty line, no row', async () => {
    const {screen} = await open(person());
    expect(
      screen.getByText('No titles from this person in your libraries'),
    ).toBeTruthy();
    expect(screen.queryByTestId('similar-row')).toBeNull();
  });

  it('long bio scrolls with D-pad down, then lets focus move on', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype as any, 'scrollTo');
    const {screen} = await open(
      person({overview: 'A long life. '.repeat(80)}),
      [title('t1')],
    );
    const bio = screen.getByTestId('person-bio');
    fireEvent(screen.getByTestId('person-bio-scroll'), 'layout', {
      nativeEvent: {layout: {x: 0, y: 0, width: 800, height: 60}},
    });
    fireEvent(
      screen.getByTestId('person-bio-scroll'),
      'contentSizeChange',
      800,
      120,
    );
    fireEvent(bio, 'focus');

    press('down');
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({y: 30}));
    press('down');
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({y: 60}));
    scrollTo.mockClear();
    press('down');
    expect(scrollTo).not.toHaveBeenCalled();

    fireEvent(bio, 'blur');
    press('up');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('a long bio is clamped to four lines and its full text stays reachable', async () => {
    const overview = 'A long life. '.repeat(80);
    const {screen} = await open(person({overview}), [title('t1')]);
    expect(
      StyleSheet.flatten(screen.getByTestId('person-bio-scroll').props.style),
    ).toMatchObject({maxHeight: 60});
    // The whole text is in the box, scrolled by D-pad, and read out whole.
    expect(screen.getByTestId('person-bio-text').props.children).toBe(overview);
    expect(screen.getByTestId('person-bio').props.accessibilityLabel).toBe(
      overview,
    );
  });

  it('opening the page focuses the first title, not the bio', async () => {
    jest.useFakeTimers();
    try {
      await open(person({overview: 'Some life.'}), [title('t1'), title('t2')]);
      const focusCard = jest
        .spyOn(pressTargetCommands, 'focus')
        .mockImplementation(() => undefined);
      mockRequestFocus.mockClear();
      act(() => {
        jest.advanceTimersByTime(130);
      });
      expect(focusCard).toHaveBeenCalledTimes(1);
      expect(mockRequestFocus).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('a short bio does not scroll', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype as any, 'scrollTo');
    const {screen} = await open(person({overview: 'Short.'}));
    fireEvent(screen.getByTestId('person-bio-scroll'), 'layout', {
      nativeEvent: {layout: {x: 0, y: 0, width: 800, height: 28}},
    });
    fireEvent(
      screen.getByTestId('person-bio-scroll'),
      'contentSizeChange',
      800,
      28,
    );
    fireEvent(screen.getByTestId('person-bio'), 'focus');
    press('down');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('Select on a title opens it; hold opens the pop-up', async () => {
    const titles = [title('t1'), title('t2')];
    const {screen, onSelectItem} = await open(person(), titles);
    expect(screen.getByText('In your library')).toBeTruthy();
    fireEvent.press(screen.getByTestId('similar-card-t1'));
    expect(onSelectItem).toHaveBeenCalledWith(titles[0]);
    fireEvent(screen.getByTestId('similar-card-t2'), 'longPress', {
      nativeEvent: {reason: 'hold'},
    });
    // The menu waits up to 150 ms for the card to measure itself.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(screen.getByTestId('poster-menu-card')).toBeTruthy();
  });

  it('takes focus after 120 ms', async () => {
    jest.useFakeTimers();
    try {
      await open(person({overview: 'Some life.'}));
      expect(mockRequestFocus).not.toHaveBeenCalled();
      act(() => {
        jest.advanceTimersByTime(130);
      });
      expect(mockRequestFocus).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('no Back button', async () => {
    const {screen} = await open(person({overview: 'Some life.'}), [
      title('t1'),
    ]);
    expect(screen.queryByTestId('person-back-button')).toBeNull();
    expect(screen.queryByText('Back')).toBeNull();
  });
});
