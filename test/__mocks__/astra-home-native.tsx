/**
 * Stands in for the native host components registered by the
 * packages/astra-home-native/src/*Spec.ts files. It draws a plain View that
 * carries every prop, so tests can read exactly what the wrappers send to C++.
 */
import React from 'react';
import {View} from 'react-native';

const NativeHost = (props: Record<string, unknown>) => (
  <View testID="native-host" {...props} />
);

export default NativeHost;
