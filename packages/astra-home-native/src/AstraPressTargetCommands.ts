import type React from 'react';
import {codegenNativeCommands} from 'react-native';
import type {HostComponent} from 'react-native';
import type {AstraPressTargetNativeProps} from './AstraPressTargetSpec';

type PressTargetRef = React.ElementRef<
  HostComponent<AstraPressTargetNativeProps>
>;

interface NativeCommands {
  /** Moves native focus onto the target. */
  focus(ref: PressTargetRef): void;
}

// React Native's codegen requires this export name.
export const Commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['focus'],
});

/** Commands the native press target answers. Kept apart from the spec so tests can watch them. */
export const pressTargetCommands = Commands;
