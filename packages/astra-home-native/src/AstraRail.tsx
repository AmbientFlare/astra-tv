import React, {forwardRef, useImperativeHandle, useRef} from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraRailNative from './AstraRailSpec';
import {railCommands} from './AstraRailCommands';

export const RAIL_COLLAPSED = 64;
export const RAIL_EXPANDED = 228;

/** One rail destination; matches the app's RailItem. */
export interface RailItemLike {
  id: string;
  label: string;
  /** None for a fold-out child, which is text only. */
  icon?: string;
  group: 'main' | 'bottom';
  /** The fold-out this item sits under; drawn only while it is open. */
  parent?: string;
}

export interface AstraRailProps {
  items: readonly RailItemLike[];
  activeId: string;
  accent: string;
  profile: {name: string; avatarUrl?: string};
  expandedWidth?: number;
  /** The time shown at the panel's foot while it is open. */
  clockText?: string;
  /** Whether the fold-outs are open, so the shell can keep it per session. */
  foldOpen?: boolean;
  onSelect(id: string): void;
  onExit(reason: 'right' | 'back'): void;
  onExpandedChange?(expanded: boolean): void;
  /** Select or Right on a parent opened or closed its fold-out. */
  onFoldChange?(open: boolean): void;
  style?: StyleProp<ViewStyle>;
}

export interface AstraRailHandle {
  /** Moves focus into the rail, which expands it. */
  focus(): void;
  close(): void;
}

// Tabs and newlines separate the fields and items, so none may be in a value.
const clean = (value: string) => value.replace(/[\t\n\r]+/g, ' ');

const serialise = (items: readonly RailItemLike[]) =>
  items
    .map((item) =>
      [item.id, item.label, item.icon ?? '', item.group, item.parent ?? '']
        .map(clean)
        .join('\t'),
    )
    .join('\n');

const styles = StyleSheet.create({
  overlay: {position: 'absolute', left: 0, top: 0, bottom: 0},
});

/**
 * The left navigation rail. Native code draws it, moves focus inside it and
 * expands it over the content while it has focus. The view always takes the
 * expanded width; native code draws the RAIL_COLLAPSED panel inside it and
 * animates it open, so the content beside it never re-lays-out. The shell
 * leaves RAIL_COLLAPSED dp free for it and draws its own scrim while it is
 * expanded. Native code publishes the accessibility label and role.
 */
export const AstraRail = forwardRef<AstraRailHandle, AstraRailProps>(
  function AstraRail(
    {
      items,
      activeId,
      accent,
      profile,
      expandedWidth = RAIL_EXPANDED,
      clockText = '',
      foldOpen = false,
      onSelect,
      onExit,
      onExpandedChange,
      onFoldChange,
      style,
    },
    ref,
  ) {
    const host = useRef<React.ElementRef<typeof AstraRailNative>>(null);
    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          if (host.current) railCommands.focus(host.current);
        },
        close: () => {
          if (host.current) railCommands.close(host.current);
        },
      }),
      [],
    );
    return (
      <AstraRailNative
        ref={host}
        items={serialise(items)}
        activeId={activeId}
        accent={accent}
        profileName={profile.name}
        profileAvatarUrl={profile.avatarUrl ?? ''}
        expandedWidth={expandedWidth}
        clockText={clockText}
        foldOpen={foldOpen}
        focusable
        onSelect={(e) => onSelect(e.nativeEvent.id)}
        onExit={(e) =>
          onExit(e.nativeEvent.reason === 'back' ? 'back' : 'right')
        }
        onExpandedChange={(e) => onExpandedChange?.(e.nativeEvent.expanded)}
        onFoldChange={(e) => onFoldChange?.(e.nativeEvent.open)}
        style={[styles.overlay, {width: expandedWidth}, style]}
      />
    );
  },
);
