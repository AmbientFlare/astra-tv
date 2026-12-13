import {codegenNativeCommands} from 'react-native';
import type React from 'react';
import type {HostComponent} from 'react-native';
import type {AstraGuideGridNativeProps} from './AstraGuideGridSpec';

type GuideGridRef = React.ElementRef<HostComponent<AstraGuideGridNativeProps>>;

interface NativeCommands {
  focus(ref: GuideGridRef): void;
}

export const Commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['focus'],
});

export const guideGridCommands = Commands;
