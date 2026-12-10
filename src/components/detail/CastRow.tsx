import React, {useState} from 'react';
import {
  Image,
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {AstraPressTarget} from '@astra/home-native';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {initials} from './initials';

export type CastPerson = NonNullable<JellyfinMediaItem['people']>[number];

const MAX_PEOPLE = 20;
const PHOTO = 120;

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

const CastCard = ({
  person,
  onSelectPerson,
  onFocusArea,
}: {
  person: CastPerson;
  onSelectPerson(person: CastPerson): void;
  onFocusArea?(): void;
}) => {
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
      <View style={[styles.photo, focused ? styles.photoFocused : null]}>
        {person.imageUrl ? (
          <Image
            resizeMode="cover"
            source={{uri: person.imageUrl}}
            style={styles.image}
            testID={`cast-photo-${key}`}
          />
        ) : (
          <Text style={styles.initials} testID={`cast-initials-${key}`}>
            {initials(name)}
          </Text>
        )}
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {name}
      </Text>
      {role ? (
        <Text numberOfLines={1} style={styles.role}>
          {role}
        </Text>
      ) : null}
    </AstraPressTarget>
  );
};

/** Round photos of the director, writers and cast, with name and role. */
export const CastRow = ({
  people,
  onSelectPerson,
  onFocusArea,
  onLayout,
}: CastRowProps) => {
  const shown = castPeople(people);
  if (shown.length === 0) {
    return null;
  }
  return (
    <View onLayout={onLayout} style={styles.row} testID="cast-row">
      <Text style={styles.heading}>{t('detail.castCrew')}</Text>
      <ScrollView
        contentContainerStyle={styles.list}
        horizontal
        showsHorizontalScrollIndicator={false}>
        {shown.map((person) => (
          <CastCard
            key={keyOf(person)}
            person={person}
            onSelectPerson={onSelectPerson}
            onFocusArea={onFocusArea}
          />
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {gap: 12},
  heading: {color: colors.text.primary, fontSize: 24, fontWeight: '700'},
  list: {gap: 24, paddingVertical: 8},
  card: {width: PHOTO},
  photo: {
    alignItems: 'center',
    backgroundColor: colors.surface.initials,
    borderColor: colors.border.screen,
    borderRadius: PHOTO / 2,
    borderWidth: 3,
    height: PHOTO,
    justifyContent: 'center',
    overflow: 'hidden',
    width: PHOTO,
  },
  photoFocused: {borderColor: colors.border.focus},
  image: {height: PHOTO, width: PHOTO},
  initials: {color: colors.text.secondary, fontSize: 36, fontWeight: '700'},
  name: {
    color: colors.text.primary,
    fontSize: 18,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
  role: {color: colors.text.secondary, fontSize: 16, textAlign: 'center'},
});
