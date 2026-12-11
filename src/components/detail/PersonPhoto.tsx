import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {colors} from '../../theme';
import {initials} from './initials';

/** A white ring, clear of the picture, marks the focused person. */
const RING_WIDTH = 3;
const RING_GAP = 2;

/** The room a photo takes once its ring is drawn around it. */
export const ringSize = (size: number) => size + 2 * (RING_WIDTH + RING_GAP);

interface PersonPhotoProps {
  size: number;
  name: string;
  imageUrl?: string;
  focused: boolean;
  /** Ids for the ring, the picture and the initials, in that order. */
  testIDs: {ring: string; photo: string; initials: string};
}

/** A person's round photo, or their initials, inside a focus ring. */
export const PersonPhoto = ({
  size,
  name,
  imageUrl,
  focused,
  testIDs,
}: PersonPhotoProps) => {
  const ring = ringSize(size);
  return (
    <View
      style={[
        styles.ring,
        {borderRadius: ring / 2, height: ring, width: ring},
        focused ? styles.ringFocused : null,
      ]}
      testID={testIDs.ring}>
      <View
        style={[
          styles.photo,
          {borderRadius: size / 2, height: size, width: size},
        ]}>
        {imageUrl ? (
          <Image
            resizeMode="cover"
            source={{uri: imageUrl}}
            style={{height: size, width: size}}
            testID={testIDs.photo}
          />
        ) : (
          <Text
            style={[styles.initials, {fontSize: Math.round(size * 0.3)}]}
            testID={testIDs.initials}>
            {initials(name)}
          </Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  ring: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderWidth: RING_WIDTH,
    justifyContent: 'center',
  },
  ringFocused: {borderColor: colors.text.primary},
  photo: {
    alignItems: 'center',
    backgroundColor: colors.surface.initials,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {color: colors.text.secondary, fontWeight: '700'},
});
