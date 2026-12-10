import React, {useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {AstraPressTarget} from '@astra/home-native';
import {initials} from '../../components/detail/initials';
import type {JellyfinPerson} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {formatRuntimeShort} from '../../utils/duration';
import {CARD_SIZES, CardFocusTarget, HomeCard} from '../HomeScreen/HomeCard';
import {libraryCard} from '../LibraryScreen/libraryCard';

/** Text size of a card's title and caption, for a TV seen from across a room. */
const CAPTION_SIZE = 18;
export const CARD_SCALE = 1.5;
const PHOTO = 120;

/** Cards by item id, for the poster pop-up to anchor on and hand focus back to. */
export type CardMap = React.MutableRefObject<Map<string, CardFocusTarget>>;
type NodeRef = (node: CardFocusTarget | null) => void;

/** Movies and shows are posters; episodes and everything else are 16:9. */
const isPoster = (item: JellyfinMediaItem) =>
  item.type === 'Movie' || item.type === 'Series';

/** The titles the hold or Menu pop-up works on. */
export const hasPosterMenu = (item: JellyfinMediaItem) =>
  isPoster(item) || item.type === 'Episode';

/** What the pop-up's copy of a card measures, by the item's shape. */
export const menuShape = (item: JellyfinMediaItem) =>
  isPoster(item) ? 'poster' : 'landscape';
export const menuSize = (item: JellyfinMediaItem) => {
  const {width, height} = CARD_SIZES[menuShape(item)];
  return {
    width: Math.round(width * CARD_SCALE),
    height: Math.round(height * CARD_SCALE),
  };
};

const episodeCode = (item: JellyfinMediaItem) =>
  `S${String(item.parentIndexNumber ?? 0).padStart(2, '0')}E${String(
    item.indexNumber ?? 0,
  ).padStart(2, '0')}`;

/** The caption under a 16:9 card: the episode's place, or an item's length. */
const wideCaption = (item: JellyfinMediaItem) =>
  item.type === 'Episode'
    ? [item.seriesName, episodeCode(item)].filter(Boolean).join(' · ')
    : formatRuntimeShort(item.runTimeTicks) || item.type;

interface ResultCardProps {
  item: JellyfinMediaItem;
  cards: CardMap;
  /** Set on the first card of the pane, which Right from the grid lands on. */
  firstRef?: NodeRef;
  onSelect(item: JellyfinMediaItem): void;
  onMenu(item: JellyfinMediaItem, target: CardFocusTarget | null): void;
  onFocus?(): void;
}

/** A poster for a movie or show, a 16:9 card for an episode or other video. */
export const ResultCard = ({
  item,
  cards,
  firstRef,
  onSelect,
  onMenu,
  onFocus,
}: ResultCardProps) => {
  const poster = isPoster(item);
  const props = poster
    ? libraryCard(item, 'posters')
    : {
        title: item.name,
        subtitle: wideCaption(item),
        imageUrl: item.imageUrl ?? item.backdropUrl,
        shape: 'landscape' as const,
        countPill: item.isPlayed ? '✓' : undefined,
      };
  return (
    <HomeCard
      id={item.id}
      accent={colors.fill.accent}
      captionSize={CAPTION_SIZE}
      focusRef={(node: CardFocusTarget | null) => {
        if (node) {
          cards.current.set(item.id, node);
        } else {
          cards.current.delete(item.id);
        }
        firstRef?.(node);
      }}
      imageScale={CARD_SCALE}
      onFocus={onFocus}
      onLongPress={
        hasPosterMenu(item)
          ? () => onMenu(item, cards.current.get(item.id) ?? null)
          : undefined
      }
      onPress={() => onSelect(item)}
      testID={`search-card-${item.id}`}
      {...props}
    />
  );
};

/** A channel's logo on a 16:9 card, with its number. */
export const ChannelCard = ({
  channel,
  firstRef,
  onSelect,
  onFocus,
}: {
  channel: LiveTvChannel;
  firstRef?: NodeRef;
  onSelect(channel: LiveTvChannel): void;
  onFocus?(): void;
}) => (
  <HomeCard
    id={channel.id}
    accent={colors.fill.accent}
    captionSize={CAPTION_SIZE}
    focusRef={firstRef}
    imageScale={CARD_SCALE}
    imageUrl={channel.imageUrl}
    onFocus={onFocus}
    onPress={() => onSelect(channel)}
    shape="channel"
    subtitle={channel.number}
    testID={`search-channel-${channel.id}`}
    title={channel.name}
  />
);

/** A round photo with the name under it, as the cast row draws people. */
export const PersonCard = ({
  person,
  firstRef,
  onSelect,
  onFocus,
}: {
  person: JellyfinPerson;
  firstRef?: NodeRef;
  onSelect(person: JellyfinPerson): void;
  onFocus?(): void;
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <AstraPressTarget
      ref={firstRef}
      accessibilityRole="button"
      accessibilityLabel={person.name}
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onPress={() => onSelect(person)}
      style={styles.person}
      testID={`search-person-${person.id}`}>
      <View style={[styles.photo, focused ? styles.photoFocused : null]}>
        {person.imageUrl ? (
          <Image
            resizeMode="cover"
            source={{uri: person.imageUrl}}
            style={styles.image}
            testID={`search-person-photo-${person.id}`}
          />
        ) : (
          <Text
            style={styles.initials}
            testID={`search-person-initials-${person.id}`}>
            {initials(person.name)}
          </Text>
        )}
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {person.name}
      </Text>
    </AstraPressTarget>
  );
};

/** The header over a row: its name and how many it holds. */
export const rowHeader = (labelKey: Parameters<typeof t>[0], count: number) =>
  `${t(labelKey)} ${count}`;

const styles = StyleSheet.create({
  person: {width: PHOTO},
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
    fontSize: CAPTION_SIZE,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
});
