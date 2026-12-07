import {codegenNativeCommands} from 'react-native';
import type {HostComponent} from 'react-native';
import type {AstraRailNativeProps} from './AstraRailSpec';

type RailRef = React.ElementRef<HostComponent<AstraRailNativeProps>>;

interface NativeCommands {
  /** Moves native focus into the rail, which then expands. */
  focus(ref: RailRef): void;
}

// React Native's codegen requires this export name.
export const Commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['focus'],
});

/** Commands the native rail answers. Kept apart from the spec so tests can watch them. */
export const railCommands = Commands;
