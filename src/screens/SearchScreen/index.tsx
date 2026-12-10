import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Keyboard, Pressable, StyleSheet, Text, View} from 'react-native';
import type {TextInput as TVTextInputType} from '@amazon-devices/react-native-kepler';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import {
  PlayOptions,
  usePosterMenu,
} from '../../components/posterActions/usePosterMenu';
import {TVTextInput} from '../../components/TVTextInput';
import {
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinPerson,
} from '../../services/jellyfin';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';
import {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';
import {colors} from '../../theme';
import type {CardFocusTarget} from '../HomeScreen/HomeCard';
import {LetterGrid} from './LetterGrid';
import {menuShape, menuSize} from './ResultCards';
import {SearchIdlePane} from './SearchIdlePane';
import {SearchResultsPane} from './SearchResultsPane';
import {useIdleContent} from './useIdleContent';
import {useColumnBridge} from './useColumnBridge';
import {useSearchState} from './useSearchState';

interface SearchScreenProps {
  /** Not used: the system Back key leaves the page. */
  onBack?: () => void;
  onPlay?: (item: JellyfinMediaItem, options?: PlayOptions) => void;
  onSelectItem?: (item: JellyfinMediaItem) => void;
  onSelectPerson?: (personId: string, personName?: string) => void;
  onSelectChannel?: (channel: LiveTvChannel, channels: LiveTvChannel[]) => void;
  hasLiveTv?: boolean;
  serverProfile: ServerProfile;
  libraries?: JellyfinLibrary[];
  hiddenLibraryIds?: readonly string[];
}

const NO_LIBRARIES: JellyfinLibrary[] = [];
const NO_HIDDEN: readonly string[] = [];
const MENU_KEY = 'search';

export const SearchScreen = ({
  onPlay,
  onSelectItem,
  onSelectPerson,
  onSelectChannel,
  hasLiveTv = false,
  serverProfile,
  libraries = NO_LIBRARIES,
  hiddenLibraryIds = NO_HIDDEN,
}: SearchScreenProps) => {
  const {query, setQuery, results, loading, errorText, pressKey, retry} =
    useSearchState(serverProfile, libraries, hiddenLibraryIds, hasLiveTv);
  const {recent, latest, remember, clearRecent} = useIdleContent(
    serverProfile,
    libraries,
    hiddenLibraryIds,
  );
  const searchInputRef = useRef<TVTextInputType>(null);
  const cards = useRef(new Map<string, CardFocusTarget>());
  // The pane's first focusable, which Right from the letters lands on. Kept
  // in a ref, not state: a card's ref is re-run on every render, and setting
  // state from it would render again, for ever. A detach clears it, so an
  // empty pane leaves Right on the letters.
  const paneTarget = useRef<CardFocusTarget | null>(null);
  const bridge = useColumnBridge();
  const [typing, setTyping] = useState(false);
  const openKeyboard = useCallback((node: TVTextInputType | null) => {
    searchInputRef.current = node;
    node?.focus?.();
  }, []);
  const {returnToKey} = bridge;
  const closeKeyboard = useCallback(() => {
    setTyping(false);
    returnToKey();
  }, [returnToKey]);
  // Back on the system keyboard hides it but leaves the field focused.
  useEffect(() => {
    if (!typing) {
      return;
    }
    const sub = Keyboard.addListener('keyboardDidHide', closeKeyboard);
    return () => sub.remove();
  }, [closeKeyboard, typing]);
  const paneRef = useCallback((node: CardFocusTarget | null) => {
    paneTarget.current = node;
  }, []);

  const term = query.trim();
  const searching = term.length >= 2;

  const dismissInput = useCallback(() => {
    searchInputRef.current?.blur?.();
    Keyboard.dismiss();
  }, []);
  const posterMenu = usePosterMenu({
    serverProfile,
    play: (item, options) => onPlay?.(item, options),
    openItem: (item) => onSelectItem?.(item),
    focusCard: (_key, itemId) => cards.current.get(itemId)?.requestTVFocus?.(),
  });
  const shown = posterMenu.patchItems(latest);

  const done = useCallback(() => {
    dismissInput();
    remember(term);
    (paneTarget.current as any)?.requestTVFocus?.();
  }, [dismissInput, remember, term]);
  const pickRecent = useCallback(
    (picked: string) => {
      setQuery(picked);
      remember(picked);
    },
    [remember, setQuery],
  );
  const selectItem = useCallback(
    (item: JellyfinMediaItem) => {
      dismissInput();
      remember(term);
      onSelectItem?.(item);
    },
    [dismissInput, onSelectItem, remember, term],
  );
  const selectPerson = useCallback(
    (person: JellyfinPerson) => {
      dismissInput();
      remember(term);
      onSelectPerson?.(person.id, person.name);
    },
    [dismissInput, onSelectPerson, remember, term],
  );
  const selectChannel = useCallback(
    (channel: LiveTvChannel, channels: LiveTvChannel[]) => {
      dismissInput();
      remember(term);
      onSelectChannel?.(channel, channels);
    },
    [dismissInput, onSelectChannel, remember, term],
  );
  const openMenu = useCallback(
    (item: JellyfinMediaItem, target: CardFocusTarget | null) =>
      posterMenu.openMenu(MENU_KEY, item, target),
    [posterMenu],
  );

  const menuItem = posterMenu.layer.menu?.item;
  return (
    <View style={styles.screen} testID="search-screen">
      <View style={styles.left}>
        <View style={styles.box} testID="search-box">
          {query ? (
            <Text numberOfLines={1} style={styles.term} testID="search-term">
              {query}
            </Text>
          ) : null}
          <View style={styles.caret} testID="search-caret" />
          {query ? null : (
            <Text numberOfLines={1} style={styles.placeholder}>
              {t('search.placeholder')}
            </Text>
          )}
          {/* The system keyboard's field, behind the box: the keyboard key
              mounts it and it opens the keyboard; what it types lands in the
              term. It is gone otherwise, so Up from the letters can't land
              on it (the device ignores focusable on a text input). */}
          {typing ? (
            <TVTextInput
              autoCorrect={false}
              auxOptions={`title:${t('search.keyboardTitle')}`}
              inputMode="search"
              keyboardType="default"
              onBlur={closeKeyboard}
              onChangeText={setQuery}
              onSubmitEditing={closeKeyboard}
              placeholder={t('search.placeholder')}
              ref={openKeyboard}
              style={styles.hiddenInput}
              testID="search-input"
              value={query}
            />
          ) : null}
        </View>
        <LetterGrid
          onDone={done}
          onKey={pressKey}
          onKeyFocus={bridge.onKeyFocus}
          onKeyboard={() => setTyping(true)}
        />
      </View>
      {/* Focus crosses the gap between the columns through two strips:
          Right from the letters lands on the first and goes on to the pane;
          Left from the pane (Retry included) lands on the second and goes
          back to the last key, never to the side menu. */}
      <Pressable
        accessible={false}
        focusable
        onFocus={() => bridge.toPane(paneTarget.current)}
        style={[styles.strip, styles.toPane]}
        testID="search-to-pane"
      />
      <Pressable
        accessible={false}
        focusable
        onFocus={bridge.returnToKey}
        style={[styles.strip, styles.toKeys]}
        testID="search-to-keys"
      />
      <View style={styles.right}>
        {searching ? (
          <SearchResultsPane
            cards={cards}
            errorText={errorText}
            firstRef={paneRef}
            hasLiveTv={hasLiveTv}
            loading={loading}
            onMenuItem={openMenu}
            onRetry={retry}
            onSelectChannel={selectChannel}
            onSelectItem={selectItem}
            onSelectPerson={selectPerson}
            results={{
              ...results,
              rows: results.rows.map((row) =>
                row.category === 'movies' ||
                row.category === 'shows' ||
                row.category === 'episodes' ||
                row.category === 'other'
                  ? {
                      ...row,
                      items: posterMenu.patchItems(
                        row.items as JellyfinMediaItem[],
                      ),
                    }
                  : row,
              ),
            }}
            term={term}
          />
        ) : (
          <SearchIdlePane
            cards={cards}
            firstRef={paneRef}
            latest={shown}
            onClearRecent={clearRecent}
            onMenuItem={openMenu}
            onPickRecent={pickRecent}
            onSelectItem={selectItem}
            recent={recent}
          />
        )}
      </View>
      <PosterMenuLayer
        accent={colors.fill.accent}
        {...posterMenu.layer}
        {...(menuItem
          ? {shape: menuShape(menuItem), size: menuSize(menuItem)}
          : {})}
      />
    </View>
  );
};

const SCREEN_PADDING = 48;
const LEFT_WIDTH = 420;
const COLUMN_GAP = 48;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.surface.screen,
    gap: COLUMN_GAP,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 48,
  },
  left: {width: LEFT_WIDTH, gap: 24},
  right: {flex: 1},
  strip: {position: 'absolute', top: 0, bottom: 0, width: 1},
  toPane: {left: SCREEN_PADDING + LEFT_WIDTH + 8},
  toKeys: {left: SCREEN_PADDING + LEFT_WIDTH + COLUMN_GAP - 8},
  box: {
    alignItems: 'center',
    backgroundColor: colors.surface.card,
    borderColor: colors.border.subtle,
    borderRadius: 8,
    borderWidth: 2,
    flexDirection: 'row',
    height: 64,
    paddingHorizontal: 20,
  },
  term: {color: colors.text.primary, fontSize: 28, fontWeight: '600'},
  placeholder: {color: colors.text.faint, fontSize: 28},
  caret: {
    backgroundColor: colors.fill.accent,
    height: 36,
    marginHorizontal: 3,
    width: 3,
  },
  hiddenInput: {height: 1, opacity: 0, position: 'absolute', width: 1},
});
