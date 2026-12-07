import React from 'react';
import {fireEvent, render} from '@testing-library/react-native';
import {HomeScreen} from '../src/screens/HomeScreen';
import {
  getLatestItems,
  getNextUp,
  getResumeItems,
} from '../src/services/jellyfin';
import {defaultUserPreferences, ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  getItems: jest.fn(async () => []),
  getLatestItems: jest.fn(async () => []),
  getNextUp: jest.fn(async () => []),
  getResumeItems: jest.fn(async () => []),
}));

const profile: ServerProfile = {
  id: 'sample-profile',
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'https://example.test',
  userId: 'sample-user',
  accessToken: 'sample-token',
  lastUsed: 0,
};

it('merges the first row, plays on Select and opens details on long Select', async () => {
  const resume = {
    id: 'resume',
    name: 'Sample Film',
    type: 'Movie',
    resumePositionTicks: 2,
    runTimeTicks: 10,
  };
  const next = {
    id: 'next',
    name: 'Sample Episode',
    type: 'Episode',
    seriesName: 'Sample Series',
  };
  const latest = {id: 'latest', name: 'New Film', type: 'Movie'};
  jest.mocked(getResumeItems).mockResolvedValueOnce([resume]);
  jest.mocked(getNextUp).mockResolvedValueOnce([next]);
  jest.mocked(getLatestItems).mockResolvedValueOnce([latest]);
  const onPlayItem = jest.fn();
  const onOpenItem = jest.fn();
  const screen = render(
    <HomeScreen
      serverProfile={profile}
      preferences={{
        ...defaultUserPreferences,
        homeRows: [
          {id: 'continue', visible: true},
          {id: 'latestMovies', visible: true},
        ],
      }}
      onPlayItem={onPlayItem}
      onOpenItem={onOpenItem}
    />,
  );
  // Each row's wide spot holds its first item; the strip holds the rest.
  const resumeCard = await screen.findByTestId('row-wide-continue');
  const latestCard = await screen.findByTestId('row-wide-latestMovies');
  expect(
    React.Children.toArray(
      screen.getByTestId('row-track-continue').props.children,
    ),
  ).toHaveLength(2);
  fireEvent.press(resumeCard);
  fireEvent(resumeCard, 'longPress');
  fireEvent.press(latestCard);
  expect(onPlayItem.mock.calls).toEqual([[resume]]);
  expect(onOpenItem.mock.calls).toEqual([[resume], [latest]]);
});
