import 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import React from 'react';
import {Image} from 'react-native';
import {LibraryNav} from '../src/components/LibraryNav';
import type {JellyfinLibrary} from '../src/services/jellyfin';

jest.mock('../src/components/FocusableItem', () => {
  const MockReact = require('react');
  const {Pressable} = require('react-native');
  return {
    FocusableItem: ({
      children,
      focus: _focus,
      focusedStyle: _focusedStyle,
      hasTVPreferredFocus: _preferred,
      ...props
    }: Record<string, unknown>) =>
      MockReact.createElement(Pressable, props, children),
  };
});

it('renders the library artwork and invokes selection with its nav entry', () => {
  const libraries: JellyfinLibrary[] = [
    {id: 'films', name: 'Films', type: 'movies'},
    {id: 'private', name: 'Private', type: 'movies'},
    {id: 'shows', name: 'Shows', type: 'tvshows'},
    {
      id: 'boxsets',
      imageUrl: 'https://img.example.com/boxsets.jpg',
      name: 'Collections',
      type: 'boxsets',
    },
  ];
  const onSelect = jest.fn();
  const screen = render(
    <LibraryNav
      artworkByLibrary={{films: ['https://img.example.com/films.jpg']}}
      libraries={libraries}
      musicAvailable={false}
      onSelect={onSelect}
    />,
  );

  const movieEntries = screen.getAllByTestId('home-nav-movies');
  expect(
    movieEntries[0].findAllByType(Image).map((image) => image.props.source.uri),
  ).toEqual(['https://img.example.com/films.jpg']);
  expect(movieEntries[1].findAllByType(Image)).toHaveLength(0);
  expect(
    screen.getByTestId('home-nav-tvshows').findAllByType(Image),
  ).toHaveLength(0);
  expect(
    screen
      .getByTestId('home-nav-other')
      .findAllByType(Image)
      .map((image) => image.props.source.uri),
  ).toEqual(['https://img.example.com/boxsets.jpg']);

  fireEvent.press(movieEntries[0]);
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({id: 'films', kind: 'movies'}),
  );
});
