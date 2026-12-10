import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {CastRow} from '../src/components/detail/CastRow';
import {initials} from '../src/components/detail/initials';
import {colors} from '../src/theme';

const person = (name: string, type: string, extra = {}) => ({
  id: `p-${name}`,
  name,
  type,
  ...extra,
});

describe('initials', () => {
  it('takes first and last initials, one letter for one word, ? for none', () => {
    expect(initials('Ada Example')).toBe('AE');
    expect(initials('Ada Q Example')).toBe('AE');
    expect(initials('Cher')).toBe('C');
    expect(initials('  ')).toBe('?');
    expect(initials('')).toBe('?');
  });
});

describe('CastRow', () => {
  it('person without an image shows initials', () => {
    const view = render(
      <CastRow
        people={[person('Ada Example', 'Actor', {role: 'Lead'})]}
        onSelectPerson={jest.fn()}
      />,
    );
    expect(view.getByTestId('cast-initials-p-Ada Example').props.children).toBe(
      'AE',
    );
    expect(view.getByText('Ada Example')).toBeTruthy();
    expect(view.getByText('Lead')).toBeTruthy();
  });

  it('guest stars are shown, after the actors, with role or a Guest star label', () => {
    const view = render(
      <CastRow
        people={[
          person('Gus Example', 'GuestStar', {role: 'A Visitor'}),
          person('Gwen Example', 'GuestStar'),
          person('Ada Example', 'Actor'),
        ]}
        onSelectPerson={jest.fn()}
      />,
    );
    expect(view.getByTestId('cast-card-p-Gus Example')).toBeTruthy();
    expect(view.getByText('A Visitor')).toBeTruthy();
    expect(view.getByText('Guest star')).toBeTruthy();
  });

  it('shows the photo when there is one', () => {
    const view = render(
      <CastRow
        people={[person('Ada Example', 'Actor', {imageUrl: 'https://x/p.jpg'})]}
        onSelectPerson={jest.fn()}
      />,
    );
    expect(view.getByTestId('cast-photo-p-Ada Example')).toBeTruthy();
    expect(view.queryByTestId('cast-initials-p-Ada Example')).toBeNull();
  });

  it('puts directors and writers first, then actors, at most 20', () => {
    const actors = Array.from({length: 25}, (_, n) =>
      person(`Actor ${n}`, 'Actor'),
    );
    const view = render(
      <CastRow
        people={[
          ...actors,
          person('Wes Writer', 'Writer'),
          person('Dee Director', 'Director'),
          person('Pat Producer', 'Producer'),
        ]}
        onSelectPerson={jest.fn()}
      />,
    );
    const names = view
      .getAllByTestId(/^cast-card-/)
      .map((card) => card.props.testID.replace('cast-card-', ''));
    expect(names).toHaveLength(20);
    expect(names.slice(0, 3)).toEqual([
      'p-Dee Director',
      'p-Wes Writer',
      'p-Actor 0',
    ]);
    expect(view.queryByText('Pat Producer')).toBeNull();
    expect(view.getByText('Director')).toBeTruthy();
    expect(view.getByText('Writer')).toBeTruthy();
  });

  it('selects the person pressed', () => {
    const onSelectPerson = jest.fn();
    const ada = person('Ada Example', 'Actor');
    const view = render(
      <CastRow people={[ada]} onSelectPerson={onSelectPerson} />,
    );
    fireEvent.press(view.getByTestId('cast-card-p-Ada Example'));
    expect(onSelectPerson).toHaveBeenCalledWith(ada);
  });

  it('empty list renders nothing', () => {
    const view = render(<CastRow people={[]} onSelectPerson={jest.fn()} />);
    expect(view.toJSON()).toBeNull();
    const crew = render(
      <CastRow
        people={[person('Pat Producer', 'Producer')]}
        onSelectPerson={jest.fn()}
      />,
    );
    expect(crew.toJSON()).toBeNull();
  });

  it('a focused photo gets a white ring outside the picture', () => {
    const view = render(
      <CastRow
        people={[person('Ada Example', 'Actor', {imageUrl: 'http://x/a.jpg'})]}
        onSelectPerson={jest.fn()}
      />,
    );
    const ring = () =>
      StyleSheet.flatten(
        view.getByTestId('cast-ring-p-Ada Example').props.style,
      );
    expect(ring().borderColor).toBe('transparent');
    fireEvent(view.getByTestId('cast-card-p-Ada Example'), 'focus');
    expect(ring().borderColor).toBe(colors.text.primary);
    expect(ring().borderWidth).toBeGreaterThanOrEqual(3);
    fireEvent(view.getByTestId('cast-card-p-Ada Example'), 'blur');
    expect(ring().borderColor).toBe('transparent');
  });
});
