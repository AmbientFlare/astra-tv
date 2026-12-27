import React, {useCallback, useRef, useState} from 'react';
import {
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {AstraPressTarget} from '@astra/home-native';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {PersonPhoto, ringSize} from './PersonPhoto';

export type CastPerson = NonNullable<JellyfinMediaItem['people']>[number];

const MAX_PEOPLE = 20;
const PHOTO = 52;
const RING = ringSize(PHOTO);

const typeOf = (person: CastPerson) =>
  (person.type ?? person.Type ?? '').toLowerCase();
const nameOf = (person: CastPerson) => person.name ?? person.Name ?? '';
const keyOf = (person: CastPerson) => person.id ?? person.Id ?? nameOf(person);

/** Directors and writers first, then the actors and guest stars; 20 at most. */
export const castPeople = (people: CastPerson[]): CastPerson[] => {
  const ofType = (...types: string[]) =>
    people.filter((person) => types.includes(typeOf(person)));
  return [
    ...ofType('director'),
    ...ofType('writer'),
    ...ofType('actor', 'gueststar'),
  ].slice(0, MAX_PEOPLE);
};

const roleOf = (person: CastPerson) => {
  switch (typeOf(person)) {
    case 'director':
      return t('media.director');
    case 'writer':
      return t('media.writer');
    case 'gueststar':
      return person.role ?? person.Role ?? t('media.guestStar');
    default:
      return person.role ?? person.Role ?? '';
  }
};

interface CastRowProps {
  people: CastPerson[];
  onSelectPerson(person: CastPerson): void;
  /** A card took focus, so the page can bring the row on screen. */
  onFocusArea?(): void;
  onLayout?(event: LayoutChangeEvent): void;
}

const CastCard = React.memo(function CastCardView({
  person,
  onSelectPerson,
  onFocusArea,
}: {
  person: CastPerson;
  onSelectPerson(person: CastPerson): void;
  onFocusArea?(): void;
}) {
  const [focused, setFocused] = useState(false);
  const key = keyOf(person);
  const name = nameOf(person);
  const role = roleOf(person);
  return (
    <AstraPressTarget
      accessibilityRole="button"
      accessibilityLabel={role ? `${name}, ${role}` : name}
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onFocusArea?.();
      }}
      onPress={() => onSelectPerson(person)}
      style={styles.card}
      testID={`cast-card-${key}`}>
      <PersonPhoto
        focused={focused}
        imageUrl={person.imageUrl}
        name={name}
        size={PHOTO}
        testIDs={{
          ring: `cast-ring-${key}`,
          photo: `cast-photo-${key}`,
          initials: `cast-initials-${key}`,
        }}
      />
      <Text
        numberOfLines={1}
        style={[styles.name, focused ? styles.nameFocused : null]}>
        {name}
      </Text>
      {role ? (
        <Text numberOfLines={1} style={styles.role}>
          {role}
        </Text>
      ) : null}
    </AstraPressTarget>
  );
});

/** Round photos of the director, writers and cast, with name and role. */
export const CastRow = ({
  people,
  onSelectPerson,
  onFocusArea,
  onLayout,
}: CastRowProps) => {
  // The page hands over fresh handlers each time it draws (on a series, each
  // time an episode takes focus); the cards keep these, so a person who stays
  // in the row is not drawn again.
  const latest = useRef({onSelectPerson, onFocusArea});
  latest.current = {onSelectPerson, onFocusArea};
  const selectPerson = useCallback(
    (person: CastPerson) => latest.current.onSelectPerson(person),
    [],
  );
  const focusArea = useCallback(() => latest.current.onFocusArea?.(), []);
  const shown = castPeople(people);
  if (shown.length === 0) {
    return null;
  }
  return (
    <View onLayout={onLayout} style={styles.row} testID="cast-row">
      <Text style={styles.heading}>{t('detail.castCrew')}</Text>
      <TVFocusGuideView trapFocusLeft trapFocusRight>
        <ScrollView
          contentContainerStyle={styles.list}
          horizontal
          showsHorizontalScrollIndicator={false}>
          {shown.map((person) => (
            <CastCard
              key={keyOf(person)}
              person={person}
              onSelectPerson={selectPerson}
              onFocusArea={focusArea}
            />
          ))}
        </ScrollView>
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {gap: 4},
  heading: {color: colors.text.primary, fontSize: 13, fontWeight: '700'},
  list: {gap: 6, paddingVertical: 2},
  card: {alignItems: 'center', width: RING + 4},
  name: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 3,
    textAlign: 'center',
  },
  nameFocused: {fontWeight: '800'},
  role: {color: colors.text.secondary, fontSize: 9, textAlign: 'center'},
});
