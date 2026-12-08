import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FlatList, Image, Keyboard, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import type {TextInput as TVTextInputType} from '@amazon-devices/react-native-kepler';
import {MediaCard} from '../../components/MediaCard';
import {TVTextInput} from '../../components/TVTextInput';
import {FocusableItem} from '../../components/FocusableItem';
import {
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinPerson,
} from '../../services/jellyfin';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';
import {searchPeople, searchChannels} from '../../services/jellyfin/search';
import {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {CharacterBar} from './CharacterBar';
import {
  applyKey,
  combineSearch,
  createSearchRunner,
  SEARCH_DEBOUNCE_MS,
  SearchResults,
} from './searchModel';
import {searchMedia} from './searchMedia';

const categoryLabels = {
  movies: 'search.category.movies',
  shows: 'search.category.shows',
  episodes: 'search.category.episodes',
  people: 'search.category.people',
  channels: 'search.category.channels',
  other: 'search.category.other',
} as const;

interface SearchScreenProps {
  onBack?: () => void;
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

export const SearchScreen = ({
  onBack,
  onSelectItem,
  onSelectPerson,
  onSelectChannel,
  hasLiveTv = false,
  serverProfile,
  libraries = NO_LIBRARIES,
  hiddenLibraryIds = NO_HIDDEN,
}: SearchScreenProps) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>({term: '', rows: []});
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const searchInputRef = useRef<TVTextInputType>(null);
  const session = useMemo(
    () => ({
      serverUrl: serverProfile.serverUrl,
      accessToken: serverProfile.accessToken,
      userId: serverProfile.userId,
    }),
    [serverProfile],
  );
  const runner = useMemo(
    () =>
      createSearchRunner(async (term) => {
        const settled = await Promise.allSettled([
          searchMedia(session, term, libraries, hiddenLibraryIds),
          searchPeople(
            session.serverUrl,
            session.accessToken,
            session.userId,
            term,
          ),
          ...(hasLiveTv ? [searchChannels(session, term)] : []),
        ]);
        const combined = combineSearch(settled);
        return {...combined, term};
      }),
    [hasLiveTv, hiddenLibraryIds, libraries, session],
  );
  const dismissInput = useCallback(() => {
    searchInputRef.current?.blur?.();
    Keyboard.dismiss();
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults({term, rows: []});
      setErrorText(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      setErrorText(null);
      try {
        const response = await runner.run(term);
        if (active && response !== 'stale') setResults(response);
      } catch (error) {
        if (active)
          setErrorText(
            error instanceof Error ? error.message : t('search.failed'),
          );
      } finally {
        if (active) setLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, runner]);

  const keyPress = useCallback(
    (key: string) => setQuery((current) => applyKey(current, key)),
    [],
  );
  const renderMedia = (item: JellyfinMediaItem) => (
    <MediaCard
      imageScale={0.8}
      imageUrl={item.imageUrl}
      onPress={() => {
        dismissInput();
        onSelectItem?.(item);
      }}
      subtitle={
        item.productionYear
          ? String(item.productionYear)
          : item.type === 'Episode'
          ? `S${String(item.parentIndexNumber ?? 0).padStart(2, '0')}E${String(
              item.indexNumber ?? 0,
            ).padStart(2, '0')}`
          : undefined
      }
      title={item.name}
    />
  );
  const renderPerson = (person: JellyfinPerson) => (
    <FocusableItem
      key={person.id}
      onPress={() => {
        dismissInput();
        onSelectPerson?.(person.id, person.name);
      }}
      style={styles.person}
      testID={`search-person-${person.id}`}>
      {person.imageUrl ? (
        <Image source={{uri: person.imageUrl}} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarPlaceholder]}>
          <Text style={styles.avatarText}>{person.name.slice(0, 1)}</Text>
        </View>
      )}
      <Text numberOfLines={1} style={styles.personName}>
        {person.name}
      </Text>
    </FocusableItem>
  );
  const renderChannel = (channel: LiveTvChannel, channels: LiveTvChannel[]) => (
    <MediaCard
      key={channel.id}
      imageScale={0.8}
      imageUrl={channel.imageUrl}
      onPress={() => {
        dismissInput();
        onSelectChannel?.(channel, channels);
      }}
      subtitle={channel.number}
      title={channel.name}
    />
  );

  const rows = results.rows.filter(
    (row) => hasLiveTv || row.category !== 'channels',
  );
  return (
    <View style={styles.screen} testID="search-screen">
      <View
        style={[
          styles.searchLine,
          onBack ? styles.searchLineWithBack : undefined,
        ]}>
        <Text style={styles.searchIcon}>⌕</Text>
        <TVTextInput
          autoCorrect={false}
          auxOptions={`title:${t('search.keyboardTitle')}`}
          inputStyle={styles.inputText}
          inputMode="search"
          keyboardType="default"
          onChangeText={setQuery}
          placeholder={t('search.placeholder')}
          placeholderTextColor={colors.text.faint}
          ref={searchInputRef}
          style={styles.input}
          testID="search-input"
          value={query}
        />
      </View>
      <CharacterBar
        onKey={keyPress}
        onKeyboard={() => searchInputRef.current?.focus?.()}
      />
      {loading ? (
        <Text style={styles.status}>{t('search.searching')}</Text>
      ) : null}
      {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
      {!loading &&
      query.trim().length >= 2 &&
      !errorText &&
      rows.length === 0 ? (
        <Text style={styles.status}>{t('search.noResults')}</Text>
      ) : null}
      <TVFocusGuideView style={styles.results}>
        <FlatList
          data={rows}
          keyExtractor={(row) => row.category}
          renderItem={({item: row}) => {
            const labelKey = `search.category.${row.category}`;
            const channels =
              row.category === 'channels' ? (row.items as LiveTvChannel[]) : [];
            return (
              <View style={styles.resultRow}>
                <Text style={styles.category}>
                  {t(categoryLabels[row.category])}
                </Text>
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.items}
                  data={row.items}
                  keyExtractor={(item: any) => item.id}
                  renderItem={({item}) =>
                    row.category === 'people'
                      ? renderPerson(item as JellyfinPerson)
                      : row.category === 'channels'
                      ? renderChannel(item as LiveTvChannel, channels)
                      : renderMedia(item as JellyfinMediaItem)
                  }
                />
              </View>
            );
          }}
        />
      </TVFocusGuideView>
      {onBack ? (
        <FocusableItem
          onPress={() => {
            dismissInput();
            onBack();
          }}
          style={styles.back}
          testID="search-back-button">
          <Text style={styles.backText}>{t('common.back')}</Text>
        </FocusableItem>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  searchLine: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface.card,
    borderColor: colors.border.focus,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 8,
  },
  searchIcon: {color: colors.text.secondary, fontSize: 19, marginRight: 7},
  input: {flex: 1, height: 30, padding: 0},
  inputText: {color: colors.text.primary, fontSize: 13},
  status: {color: colors.text.secondary, fontSize: 12, marginTop: 8},
  error: {color: colors.text.error, fontSize: 12, marginTop: 8},
  results: {flex: 1, marginTop: 9},
  resultRow: {marginBottom: 2},
  category: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  items: {alignItems: 'flex-start', gap: 9, paddingVertical: 3},
  person: {width: 72, alignItems: 'center', gap: 3},
  avatar: {width: 46, height: 46, borderRadius: 23},
  avatarPlaceholder: {
    backgroundColor: colors.surface.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {color: colors.text.primary, fontSize: 18},
  personName: {color: colors.text.secondary, fontSize: 9, maxWidth: 68},
  back: {
    position: 'absolute',
    right: 24,
    top: 16,
    width: 44,
    height: 25,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchLineWithBack: {
    marginRight: 52,
  },
  backText: {color: colors.text.primary, fontSize: 10},
});
