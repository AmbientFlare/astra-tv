import React, {useEffect, useRef, useState} from 'react';
import {Animated, ImageStyle, StyleSheet, View} from 'react-native';
import {colors} from '../../theme';

interface FocusedBackdropProps {
  imageUrl?: string | null;
  blurRadius?: number;
  /** A heavier dark layer, for text and cards that sit over the picture. */
  darken?: boolean;
}

/**
 * The widest picture a blurred backdrop asks for. Once blurred, a wider one
 * shows nothing more and costs more to fetch, decode and blur.
 */
const BLURRED_WIDTH = 640;

/** A server picture asked for at no more than BLURRED_WIDTH across. */
const blurredUrl = (url: string | null | undefined) => {
  const width = Number(url?.match(/[?&]fillWidth=(\d+)/)?.[1]);
  return url && width > BLURRED_WIDTH
    ? url.replace(/([?&]fillWidth=)\d+/, `$1${BLURRED_WIDTH}`)
    : url;
};

export const FocusedBackdrop = ({
  imageUrl: givenUrl,
  blurRadius = 6,
  darken = false,
}: FocusedBackdropProps) => {
  const imageUrl = blurRadius > 0 ? blurredUrl(givenUrl) : givenUrl;
  const [currentUrl, setCurrentUrl] = useState<string | null>(imageUrl ?? null);
  const [nextUrl, setNextUrl] = useState<string | null>(null);
  const [nextLoaded, setNextLoaded] = useState(false);
  const nextOpacity = useRef(new Animated.Value(0)).current;

  // A new picture waits, invisible, on top of the one shown. The shown one
  // stays fully visible until the new one has loaded, so a slow fetch never
  // leaves the screen black between the two.
  useEffect(() => {
    nextOpacity.setValue(0);
    setNextLoaded(false);
    if (!imageUrl || imageUrl === currentUrl) {
      setNextUrl(null);
      return;
    }
    if (!currentUrl) {
      setCurrentUrl(imageUrl);
      setNextUrl(null);
      return;
    }
    setNextUrl(imageUrl);
  }, [currentUrl, imageUrl, nextOpacity]);

  useEffect(() => {
    if (!nextUrl || !nextLoaded) {
      return;
    }
    const fade = Animated.parallel([
      Animated.timing(nextOpacity, {
        duration: 240,
        toValue: 1,
        useNativeDriver: true,
      }),
    ]);
    fade.start(({finished}) => {
      // A fade cut short means a newer image or an unmount took over.
      if (finished) {
        setCurrentUrl(nextUrl);
        setNextUrl(null);
      }
    });
    return () => fade.stop();
  }, [nextLoaded, nextOpacity, nextUrl]);

  // Keyed by address, so the new picture's view becomes the shown one as it
  // is, without reloading.
  const layers = [currentUrl, nextUrl].filter((url): url is string =>
    Boolean(url),
  );
  return (
    <View pointerEvents="none" style={styles.container}>
      {layers.map((url) => {
        const pending = url === nextUrl;
        return (
          <Animated.Image
            key={url}
            blurRadius={blurRadius}
            resizeMode="cover"
            source={{uri: url}}
            onLoad={pending ? () => setNextLoaded(true) : undefined}
            style={
              [
                styles.image,
                {opacity: pending ? nextOpacity : 1},
              ] as ImageStyle[]
            }
          />
        );
      })}
      <View
        style={[styles.overlay, darken && styles.dark]}
        testID="backdrop-overlay"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
  },
  image: {
    ...StyleSheet.absoluteFillObject,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim.backdrop,
  },
  dark: {backgroundColor: colors.scrim.strong},
});
