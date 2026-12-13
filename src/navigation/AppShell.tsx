import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {AstraRail, RAIL_COLLAPSED, RAIL_EXPANDED} from '@astra/home-native';
import type {AstraRailHandle} from '@astra/home-native';
import {FocusedBackdrop} from '../components/FocusedBackdrop';
import {formatClockTime} from '../services/jellyfin/liveTv';
import {colors} from '../theme';
import type {RailItem} from './railItems';

export interface ShellContextValue {
  /** Moves focus into the rail. */
  focusRail(): void;
  /** What the rail calls to hand focus back to the content. */
  registerContentReturn(fn: () => void): () => void;
  /**
   * The page's backdrop, drawn by the shell across the whole screen: the
   * page itself sits in a box beside the rail. Null while the page has no
   * picture; undefined when no page wants one.
   */
  setBackdrop?(url: string | null | undefined): void;
}

const noop = () => undefined;

export const ShellContext = createContext<ShellContextValue>({
  focusRail: noop,
  registerContentReturn: () => noop,
});

/**
 * Hands a page's backdrop to the shell. True when the shell draws it; a
 * page shown outside the shell draws its own.
 */
export const useShellBackdrop = (
  url: string | null | undefined,
  // Off, the page shows no picture at all and the shell draws none.
  enabled = true,
) => {
  const {setBackdrop} = useContext(ShellContext);
  useEffect(() => {
    if (enabled) {
      setBackdrop?.(url ?? null);
    }
  }, [enabled, setBackdrop, url]);
  useEffect(() => () => setBackdrop?.(undefined), [setBackdrop]);
  return enabled && setBackdrop !== undefined;
};

/** The safe zone, in dp. */
export const SAFE_X = 24;
// The rail's icons float a little into that margin, still clear of the
// edge an older TV's overscan can crop.
const RAIL_LEFT = SAFE_X - 10;
export const SAFE_Y = 16;
/** Between the collapsed rail and the content. */
export const CONTENT_GAP = 16;
/** How often the open rail's clock is redrawn. */
const CLOCK_MS = 15000;

// The Libraries fold-out stays as the viewer left it for the whole session,
// across routes (each route mounts its own shell).
let sessionFoldOpen = false;

// The Vega guide forwards its host view, which exposes this native command.
type FocusGuideHandle = React.ElementRef<typeof TVFocusGuideView> & {
  requestTVFocus?(): void;
};

interface AppShellProps {
  items: readonly RailItem[];
  activeId: string;
  accent: string;
  profileName: string;
  onSelect(id: string): void;
  registerBack?: (handler: () => boolean) => () => void;
}

/**
 * Primary navigation around the home, library, search, Live TV and music
 * routes: the native rail, inside the safe zone.
 */
export const AppShell = ({
  items,
  activeId,
  accent,
  profileName,
  onSelect,
  registerBack,
  children,
}: PropsWithChildren<AppShellProps>) => {
  const rail = useRef<AstraRailHandle>(null);
  const content = useRef<FocusGuideHandle>(null);
  const contentReturn = useRef<(() => void) | null>(null);
  const previousActiveId = useRef(activeId);
  const [expanded, setExpanded] = useState(false);
  const [foldOpen, setFoldOpen] = useState(sessionFoldOpen);
  const [clockText, setClockText] = useState('');
  const [backdrop, setBackdrop] = useState<string | null | undefined>();
  const railExpanded = useRef(false);
  const lastRailBack = useRef(-Infinity);

  const returnToContent = useCallback(() => {
    if (contentReturn.current) {
      contentReturn.current();
    } else {
      content.current?.requestTVFocus?.();
    }
  }, []);

  const onExpandedChange = useCallback((value: boolean) => {
    railExpanded.current = value;
    setExpanded(value);
  }, []);

  const onFoldChange = useCallback((open: boolean) => {
    sessionFoldOpen = open;
    setFoldOpen(open);
  }, []);

  useEffect(() => {
    if (!expanded) {
      return;
    }
    const tick = () => setClockText(formatClockTime(Date.now()));
    tick();
    const timer = setInterval(tick, CLOCK_MS);
    return () => clearInterval(timer);
  }, [expanded]);

  const onRailExit = useCallback(
    (reason: 'right' | 'back') => {
      if (reason === 'back') {
        // Vega can deliver the same Back to both the native view and the app.
        lastRailBack.current = Date.now();
      }
      returnToContent();
    },
    [returnToContent],
  );

  const handleBack = useCallback(() => {
    if (railExpanded.current) {
      lastRailBack.current = Date.now();
      onExpandedChange(false);
      rail.current?.close();
      returnToContent();
      return true;
    }
    return Date.now() - lastRailBack.current < 120;
  }, [onExpandedChange, returnToContent]);
  useEffect(() => registerBack?.(handleBack), [handleBack, registerBack]);

  useEffect(() => {
    if (previousActiveId.current !== activeId) {
      previousActiveId.current = activeId;
      returnToContent();
    }
  }, [activeId, returnToContent]);

  const select = (id: string) => {
    if (id === activeId) {
      returnToContent();
    }
    onSelect(id);
  };

  const value = useMemo<ShellContextValue>(
    () => ({
      focusRail: () => rail.current?.focus(),
      registerContentReturn: (fn) => {
        contentReturn.current = fn;
        return () => {
          if (contentReturn.current === fn) {
            contentReturn.current = null;
          }
        };
      },
      setBackdrop,
    }),
    [],
  );

  return (
    <ShellContext.Provider value={value}>
      <View style={styles.root} testID="app-shell">
        {backdrop !== undefined ? (
          <View
            pointerEvents="none"
            style={styles.backdrop}
            testID="shell-backdrop">
            <FocusedBackdrop imageUrl={backdrop} blurRadius={12} darken />
          </View>
        ) : null}
        <TVFocusGuideView
          ref={content}
          autoFocus
          style={[styles.content, styles.besideRail]}>
          {children}
        </TVFocusGuideView>
        {expanded ? <View pointerEvents="none" style={styles.scrim} /> : null}
        {/* A Left off the content's left edge lands here and goes on into
            the rail. The rail itself overlaps the content, so the focus
            engine never picks it as the target of a Left. */}
        <Pressable
          accessible={false}
          focusable
          onFocus={value.focusRail}
          style={styles.railEdge}
          testID="rail-edge"
        />
        <View style={styles.railSlot} testID="rail-slot">
          <AstraRail
            ref={rail}
            items={items}
            activeId={activeId}
            accent={accent}
            profile={{name: profileName}}
            clockText={clockText}
            foldOpen={foldOpen}
            onSelect={select}
            onExit={onRailExit}
            onExpandedChange={onExpandedChange}
            onFoldChange={onFoldChange}
          />
        </View>
      </View>
    </ShellContext.Provider>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: SAFE_X,
    paddingVertical: SAFE_Y,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surface.screen,
  },
  content: {flex: 1},
  besideRail: {marginLeft: RAIL_COLLAPSED + CONTENT_GAP},
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim.medium,
  },
  railEdge: {
    position: 'absolute',
    left: RAIL_LEFT,
    top: SAFE_Y,
    bottom: SAFE_Y,
    width: RAIL_COLLAPSED,
  },
  railSlot: {
    position: 'absolute',
    left: RAIL_LEFT,
    top: SAFE_Y,
    bottom: SAFE_Y,
    width: RAIL_EXPANDED,
  },
});
