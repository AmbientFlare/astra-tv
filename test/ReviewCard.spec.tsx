import React from 'react';
import {AsyncStorage} from '@amazon-devices/react-native-kepler';
import {fireEvent, render} from '@testing-library/react-native';

import {ReviewCard} from '../src/components/ReviewCard';
import {REVIEW_URL} from '../src/config/app';
import {setActiveLocale} from '../src/i18n';
import {
  answerReviewCard,
  readAppState,
  recordPlayback,
  REVIEW_CARD_AFTER_PLAYBACKS,
  REVIEW_CARD_SNOOZE_PLAYBACKS,
  shouldShowReviewCard,
} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const store = new Map<string, string>();
  const {View} = jest.requireActual('react-native');

  return {
    AsyncStorage: {
      clear: () => store.clear(),
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    },
    TVFocusGuideView: View,
  };
});

beforeEach(() => {
  (AsyncStorage as unknown as {clear: () => void}).clear();
});

const playTimes = async (count: number) => {
  for (let i = 0; i < count; i++) {
    await recordPlayback();
  }
};

describe('review card', () => {
  afterEach(() => setActiveLocale('en'));

  it('asks after 8 videos', async () => {
    expect(REVIEW_CARD_AFTER_PLAYBACKS).toBe(8);
    await playTimes(7);
    expect(shouldShowReviewCard(await readAppState())).toBe(false);
    await recordPlayback();
    expect(shouldShowReviewCard(await readAppState())).toBe(true);
  });

  it('asks once more 15 videos after Not now, then never', async () => {
    expect(REVIEW_CARD_SNOOZE_PLAYBACKS).toBe(15);
    await playTimes(8);
    await answerReviewCard('later');
    expect((await readAppState()).reviewCardSnoozedAt).toBe(8);
    await playTimes(14);
    expect(shouldShowReviewCard(await readAppState())).toBe(false);
    await recordPlayback();
    expect(shouldShowReviewCard(await readAppState())).toBe(true);

    await answerReviewCard('later');
    expect((await readAppState()).reviewCardDone).toBe(true);
    await playTimes(50);
    expect(shouldShowReviewCard(await readAppState())).toBe(false);
  });

  it('never asks again after Done', async () => {
    await playTimes(8);
    await answerReviewCard('done');
    await playTimes(40);
    expect(shouldShowReviewCard(await readAppState())).toBe(false);
  });

  it('asks a viewer who updated with a high count', async () => {
    await AsyncStorage.setItem(
      'astra.appState.v1',
      JSON.stringify({isPro: false, launchCount: 3, playbackCount: 120, version: 1}),
    );
    const state = await readAppState();
    expect(state.reviewCardDone).toBe(false);
    expect(state.reviewCardSnoozedAt).toBe(0);
    expect(shouldShowReviewCard(state)).toBe(true);
  });

  it('shows the review code and both answers', () => {
    const onDone = jest.fn();
    const onLater = jest.fn();
    const screen = render(<ReviewCard onDone={onDone} onLater={onLater} />);

    expect(screen.getByText('Got a minute to rate Astra?')).toBeTruthy();
    expect(screen.getByTestId('review-card-qr').props.accessibilityLabel).toBe(
      REVIEW_URL,
    );
    expect(screen.getByText('watchastra.com/review')).toBeTruthy();

    fireEvent.press(screen.getByTestId('review-card-later'));
    expect(onLater).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('review-card-done'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('is translated', () => {
    setActiveLocale('de');
    const screen = render(<ReviewCard onDone={jest.fn()} onLater={jest.fn()} />);
    expect(screen.getByText('Hast du kurz Zeit, Astra zu bewerten?')).toBeTruthy();
    expect(screen.getByText('Später')).toBeTruthy();
  });
});
