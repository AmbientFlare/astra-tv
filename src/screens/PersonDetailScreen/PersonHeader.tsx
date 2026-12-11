import React, {forwardRef, useCallback, useRef, useState} from 'react';
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {SIMILAR_CARD_SIZE} from '../../components/detail/SimilarRow';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {t} from '../../i18n';
import type {JellyfinPerson} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {initials, lifeLine} from './personModel';

// The movie page's scale: a headshot as tall as a poster in a row, so the
// header, the start of the biography and the titles share one screen.
const HEADSHOT = SIMILAR_CARD_SIZE.height;
const BIO_LINE = 15;
const BIO_LINES = 4;
/** One D-pad press moves the biography by this many lines. */
const BIO_STEP = BIO_LINE * 2;

/** "Born …", "Died …" and the age, in one line; empty when nothing is known. */
export const lifeLineText = (
  person: Pick<JellyfinPerson, 'birthDate' | 'deathDate'>,
  now: Date,
): string => {
  const {born, died, age} = lifeLine(person, now);
  return [
    born ? t('person.bornOn', {date: born}) : null,
    died ? t('person.diedOn', {date: died}) : null,
    age !== undefined ? t('person.aged', {age}) : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

/**
 * The biography, at most four lines tall. While it has more to show, D-pad
 * down (or up) moves it by a step; once it is at its end, focus moves on.
 */
const Biography = forwardRef<any, {text: string}>(({text}, ref) => {
  const scroller = useRef<ScrollView>(null);
  const [focused, setFocused] = useState(false);
  const metrics = useRef({viewport: 0, content: 0, offset: 0});

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    metrics.current.viewport = event.nativeEvent.layout.height;
  }, []);
  const onContentSizeChange = useCallback((_width: number, height: number) => {
    metrics.current.content = height;
  }, []);

  useTVEventHandler((event?: {eventType?: string; eventKeyAction?: number}) => {
    if (!focused || event?.eventKeyAction === 1) {
      return;
    }
    const action = normalizeKeyEvent(event?.eventType);
    const m = metrics.current;
    const end = Math.max(0, m.content - m.viewport);
    let next = m.offset;
    if (action === 'down') {
      next = Math.min(end, m.offset + BIO_STEP);
    } else if (action === 'up') {
      next = Math.max(0, m.offset - BIO_STEP);
    }
    if (next !== m.offset) {
      m.offset = next;
      scroller.current?.scrollTo({y: next, animated: true});
    }
  });

  return (
    <Pressable
      ref={ref}
      accessibilityLabel={text}
      focusable
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      style={[styles.bio, focused ? styles.bioFocused : null]}
      testID="person-bio">
      <ScrollView
        onContentSizeChange={onContentSizeChange}
        onLayout={onLayout}
        ref={scroller}
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        style={styles.bioScroll}
        testID="person-bio-scroll">
        <Text style={styles.bioText} testID="person-bio-text">
          {text}
        </Text>
      </ScrollView>
    </Pressable>
  );
});
Biography.displayName = 'Biography';

interface PersonHeaderProps {
  person: JellyfinPerson | null;
  /** The name from the link, shown until the person has loaded. */
  fallbackName?: string;
}

/** The headshot, name, life line and biography of a person. */
export const PersonHeader = forwardRef<any, PersonHeaderProps>(
  ({person, fallbackName}, bioRef) => {
    const name = person?.name ?? fallbackName ?? t('person.person');
    const line = person ? lifeLineText(person, new Date()) : '';
    return (
      <View style={styles.header} testID="person-header">
        <View style={styles.headshot} testID="person-headshot">
          {person?.imageUrl ? (
            <Image
              resizeMode="cover"
              source={{uri: person.imageUrl}}
              style={styles.photo}
              testID="person-photo"
            />
          ) : (
            <Text style={styles.initials} testID="person-initials">
              {initials(name)}
            </Text>
          )}
        </View>
        <View style={styles.copy}>
          <Text numberOfLines={2} style={styles.name} testID="person-name">
            {name}
          </Text>
          {line ? (
            <Text style={styles.life} testID="person-life-line">
              {line}
            </Text>
          ) : null}
          {person?.overview ? (
            <Biography ref={bioRef} text={person.overview} />
          ) : person ? (
            <Text style={styles.noBio}>{t('person.noBiography')}</Text>
          ) : null}
        </View>
      </View>
    );
  },
);
PersonHeader.displayName = 'PersonHeader';

const styles = StyleSheet.create({
  header: {flexDirection: 'row', gap: 16},
  headshot: {
    alignItems: 'center',
    backgroundColor: colors.surface.initials,
    borderRadius: HEADSHOT / 2,
    height: HEADSHOT,
    justifyContent: 'center',
    overflow: 'hidden',
    width: HEADSHOT,
  },
  photo: {height: HEADSHOT, width: HEADSHOT},
  initials: {color: colors.text.secondary, fontSize: 34, fontWeight: '700'},
  copy: {flex: 1, gap: 4, justifyContent: 'center', maxWidth: 520},
  name: {color: colors.text.primary, fontSize: 28, fontWeight: '700'},
  life: {color: colors.text.secondary, fontSize: 11},
  bio: {
    borderColor: colors.border.screen,
    borderRadius: 6,
    borderWidth: 2,
    padding: 4,
  },
  bioFocused: {borderColor: colors.border.focus},
  bioScroll: {maxHeight: BIO_LINE * BIO_LINES},
  bioText: {
    color: colors.text.body,
    fontSize: 11,
    lineHeight: BIO_LINE,
  },
  noBio: {color: colors.text.muted, fontSize: 11, lineHeight: BIO_LINE},
});
