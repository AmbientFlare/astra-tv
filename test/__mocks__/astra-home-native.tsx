/**
 * Stands in for the native host components registered by the
 * packages/astra-home-native/src/*Spec.ts files. It draws a plain View that
 * carries every prop, so tests can read exactly what the wrappers send to C++.
 * It forwards its ref, as a host component does, so command tests have a target.
 */
import React, {forwardRef} from 'react';
import {View} from 'react-native';

const NativeHost = forwardRef<View, Record<string, unknown>>((props, ref) => (
  <View ref={ref} testID="native-host" {...props} />
));

export default NativeHost;
