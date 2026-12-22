import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {Keyboard, StyleSheet, Text, View} from 'react-native';
import {
  TVFocusGuideView,
  type TextInput as TVTextInputType,
} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {ShellContext} from '../../navigation/AppShell';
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
import {menuShape, menuSize} from './ResultCards';
import {SearchIdlePane} from './SearchIdlePane';
import {SearchResultsPane} from './SearchResultsPane';
import {useIdleContent} from './useIdleContent';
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
  const {query, setQuery, results, loading, errorText, retry} = useSearchState(
    serverProfile,
    libraries,
    hiddenLibraryIds,
    hasLiveTv,
  );
  const {recent, latest, remember, clearRecent} = useIdleContent(
    serverProfile,
    libraries,
    hiddenLibraryIds,
  );
  const searchInputRef = useRef<TVTextInputType>(null);
  const cards = useRef(new Map<string, CardFocusTarget>());
  // The box opens the system keyboard; focus comes back to it after.
  const boxRef = useRef<CardFocusTarget | null>(null);
  const [typing, setTyping] = useState(false);
  const openKeyboard = useCallback((node: TVTextInputType | null) => {
    searchInputRef.current = node;
    node?.focus?.();
  }, []);
  const closeKeyboard = useCallback(() => {
    setTyping(false);
    boxRef.current?.requestTVFocus?.();
  }, []);
  // Right from the menu lands on the box, not on whatever row sits level
  // with the menu item.
  const {registerContentReturn} = useContext(ShellContext);
  useEffect(
    () => registerContentReturn(() => boxRef.current?.requestTVFocus?.()),
    [registerContentReturn],
  );
  // Back on the system keyboard hides it but leaves the field focused.
  useEffect(() => {
    if (!typing) {
      return;
    }
    const sub = Keyboard.addListener('keyboardDidHide', closeKeyboard);
    return () => sub.remove();
  }, [closeKeyboard, typing]);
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

  const submit = useCallback(() => {
    remember(term);
    closeKeyboard();
  }, [closeKeyboard, remember, term]);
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
      {/* Nothing sits right of the box; without the trap the device drops
          Right into the row below. */}
      <TVFocusGuideView
        style={styles.boxGuide}
        testID="search-box-guide"
        trapFocusRight
        trapFocusUp>
        <FocusableItem
          focusRef={boxRef}
          focusedStyle={styles.boxFocused}
          onPress={() => setTyping(true)}
          style={styles.box}
          testID="search-box">
          {query ? (
            <Text numberOfLines={1} style={styles.term} testID="search-term">
              {query}
            </Text>
          ) : (
            <Text numberOfLines={1} style={styles.placeholder}>
              {t('search.placeholder')}
            </Text>
          )}
          {/* The system keyboard's field: pressing the box mounts it and it
            opens the keyboard; what it types lands in the term. It is gone
            otherwise, so Up from the results can't land on it and pop the
            keyboard open (the device ignores focusable on a text input). */}
          {typing ? (
            <TVTextInput
              autoCorrect={false}
              auxOptions={`title:${t('search.keyboardTitle')}`}
              inputMode="search"
              keyboardType="default"
              onBlur={closeKeyboard}
              onChangeText={setQuery}
              onSubmitEditing={submit}
              placeholder={t('search.placeholder')}
              ref={openKeyboard}
              style={styles.hiddenInput}
              testID="search-input"
              value={query}
            />
          ) : null}
        </FocusableItem>
      </TVFocusGuideView>
      <View style={styles.right}>
        {searching ? (
          <SearchResultsPane
            cards={cards}
            errorText={errorText}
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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    gap: 12,
    paddingHorizontal: 28,
    paddingTop: 20,
  },
  right: {flex: 1},
  boxGuide: {alignSelf: 'flex-start'},
  box: {
    alignItems: 'center',
    backgroundColor: colors.surface.card,
    borderColor: colors.border.subtle,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 36,
    paddingHorizontal: 14,
    width: 340,
  },
  boxFocused: {borderColor: colors.text.primary, borderWidth: 2},
  term: {color: colors.text.primary, flex: 1, fontSize: 13, fontWeight: '600'},
  placeholder: {color: colors.text.faint, flex: 1, fontSize: 13},
  hiddenInput: {height: 1, opacity: 0, position: 'absolute', width: 1},
});
