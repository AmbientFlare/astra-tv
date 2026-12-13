/**
 * The backdrop crossfade only swaps its images when a fade runs to the end.
 * A fade cut short by a newer image, or by the screen going away, used to swap
 * anyway and repoint images that were already being replaced or removed.
 */
import 'react-native';
import {act, render} from '@testing-library/react-native';
import React from 'react';
import {Animated, Image, StyleSheet} from 'react-native';
import {FocusedBackdrop} from '../src/components/FocusedBackdrop';
import {colors} from '../src/theme';

/**
 * Fades the test finishes by hand. Like React Native's own, a stopped fade
 * reports back once with finished false.
 */
let fades: Array<{finish: () => void; stopped: boolean}> = [];

beforeEach(() => {
  fades = [];
  jest.spyOn(Animated, 'parallel').mockImplementation(() => {
    let done: Animated.EndCallback | undefined;
    const fade = {
      finish: () => {
        const callback = done;
        done = undefined;
        callback?.({finished: true});
      },
      stopped: false,
    };
    fades.push(fade);
    return {
      reset: () => undefined,
      start: (callback?: Animated.EndCallback) => {
        done = callback;
      },
      stop: () => {
        fade.stopped = true;
        const callback = done;
        done = undefined;
        callback?.({finished: false});
      },
    };
  });
});

afterEach(() => jest.restoreAllMocks());

const shownUris = (view: ReturnType<typeof render>) =>
  view.UNSAFE_getAllByType(Image).map((image) => image.props.source.uri);

/** The new picture arriving from the server. */
const loaded = (view: ReturnType<typeof render>, uri: string) =>
  act(() =>
    view
      .UNSAFE_getAllByType(Image)
      .find((image) => image.props.source.uri === uri)!
      .props.onLoad?.(),
  );

it('keeps the shown picture until the new one has loaded, never black between', () => {
  const view = render(<FocusedBackdrop imageUrl="a.jpg" />);
  view.rerender(<FocusedBackdrop imageUrl="b.jpg" />);
  expect(shownUris(view)).toEqual(['a.jpg', 'b.jpg']);
  // Nothing fades until b is there to fade to.
  expect(fades).toHaveLength(0);
  const a = view.UNSAFE_getAllByType(Image)[0];
  expect(StyleSheet.flatten(a.props.style).opacity).toBe(1);
  loaded(view, 'b.jpg');
  expect(fades).toHaveLength(1);
  act(() => fades[0].finish());
  expect(shownUris(view)).toEqual(['b.jpg']);
});

it('keeps the last picture when the page has none yet', () => {
  const view = render(<FocusedBackdrop imageUrl="a.jpg" />);
  view.rerender(<FocusedBackdrop imageUrl={null} />);
  expect(shownUris(view)).toEqual(['a.jpg']);
});

it('crossfades to a new image and keeps only that one', () => {
  const view = render(<FocusedBackdrop imageUrl="a.jpg" />);
  view.rerender(<FocusedBackdrop imageUrl="b.jpg" />);
  expect(shownUris(view)).toEqual(['a.jpg', 'b.jpg']);

  loaded(view, 'b.jpg');
  act(() => fades[0].finish());
  expect(shownUris(view)).toEqual(['b.jpg']);
});

it('does not swap in an image whose fade was interrupted', () => {
  const view = render(<FocusedBackdrop imageUrl="a.jpg" />);
  view.rerender(<FocusedBackdrop imageUrl="b.jpg" />);
  loaded(view, 'b.jpg');
  view.rerender(<FocusedBackdrop imageUrl="c.jpg" />);
  expect(fades[0].stopped).toBe(true);
  // The stopped fade to b must not have promoted b over a.
  expect(shownUris(view)).toEqual(['a.jpg', 'c.jpg']);

  loaded(view, 'c.jpg');
  act(() => fades[1].finish());
  expect(shownUris(view)).toEqual(['c.jpg']);
});

it('settles back when focus returns to the image already shown', () => {
  const view = render(<FocusedBackdrop imageUrl="a.jpg" />);
  view.rerender(<FocusedBackdrop imageUrl="b.jpg" />);
  loaded(view, 'b.jpg');
  view.rerender(<FocusedBackdrop imageUrl="a.jpg" />);
  expect(fades[0].stopped).toBe(true);
  expect(fades).toHaveLength(1);
  expect(shownUris(view)).toEqual(['a.jpg']);
});

it('stops the fade when unmounted part way', () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  const view = render(<FocusedBackdrop imageUrl="a.jpg" />);
  view.rerender(<FocusedBackdrop imageUrl="b.jpg" />);
  loaded(view, 'b.jpg');
  act(() => view.unmount());
  expect(fades[0].stopped).toBe(true);
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

it('blurs more and darkens when asked, and keeps its default look otherwise', () => {
  const plain = render(<FocusedBackdrop imageUrl="a.jpg" />);
  expect(plain.UNSAFE_getAllByType(Image)[0].props.blurRadius).toBe(6);
  const dark = render(
    <FocusedBackdrop imageUrl="a.jpg" blurRadius={12} darken />,
  );
  expect(dark.UNSAFE_getAllByType(Image)[0].props.blurRadius).toBe(12);
  const fill = (view: ReturnType<typeof render>) =>
    StyleSheet.flatten(view.getByTestId('backdrop-overlay').props.style)
      .backgroundColor;
  expect(fill(plain)).toBe(colors.scrim.backdrop);
  expect(fill(dark)).toBe(colors.scrim.strong);
});

describe('picture size', () => {
  const art = (width: number) =>
    `http://media.invalid/Items/i1/Images/Backdrop/0?fillWidth=${width}&quality=85&tag=t1`;

  it('asks for a smaller picture when it blurs it', () => {
    // Blurred, a 1280-wide picture shows no more than a 640-wide one, and
    // costs four times the pixels to fetch, decode and blur.
    const view = render(
      <FocusedBackdrop imageUrl={art(1280)} blurRadius={12} />,
    );
    expect(shownUris(view)).toEqual([art(640)]);
  });

  it('keeps the full picture when it is shown sharp', () => {
    const view = render(
      <FocusedBackdrop imageUrl={art(1280)} blurRadius={0} />,
    );
    expect(shownUris(view)).toEqual([art(1280)]);
  });

  it('never grows a picture already smaller, nor changes one without a size', () => {
    const small = render(
      <FocusedBackdrop imageUrl={art(360)} blurRadius={12} />,
    );
    expect(shownUris(small)).toEqual([art(360)]);
    const plain = render(<FocusedBackdrop imageUrl="b.jpg" blurRadius={12} />);
    expect(shownUris(plain)).toEqual(['b.jpg']);
  });
});
