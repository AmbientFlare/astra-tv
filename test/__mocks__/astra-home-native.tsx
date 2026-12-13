/**
 * Stands in for the native host components registered by the
 * packages/astra-home-native/src/*Spec.ts files. It draws a plain View that
 * carries every prop, so tests can read exactly what the wrappers send to C++.
 * It forwards its ref, as a host component does, so command tests have a target.
 */
import React, {forwardRef} from 'react';
import {View} from 'react-native';

const NativeHost = forwardRef<View, Record<string, unknown>>((props, ref) => (
  <View
    ref={ref}
    {...props}
    // A wrapper that passes testID through may pass it as undefined.
    testID={(props.testID as string | undefined) ?? 'native-host'}
  />
));

// <AstraPressTarget> is a box: the View above forwards its children.
export const AstraPressTarget = NativeHost;

// <AstraKeyPace> is a box too.
export const AstraKeyPace = NativeHost;

export default NativeHost;
