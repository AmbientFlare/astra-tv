import React, {useCallback, useEffect, useRef, useState} from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {TextInput, TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {Keyboard} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import {MediaCard} from '../../components/MediaCard';
import {TVTextInput} from '../../components/TVTextInput';
import {JellyfinMediaItem, searchItems} from '../../services/jellyfin';
import {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';
import {colors} from '../../theme';

interface SearchScreenProps {
  onBack?: () => void;
  onSelectItem?: (item: JellyfinMediaItem) => void;
  serverProfile: ServerProfile;
}

export const SearchScreen = ({
  onBack,
  onSelectItem,
  serverProfile,
}: SearchScreenProps) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<JellyfinMediaItem[]>([]);
  const [isLoading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const searchInputRef = useRef<TextInput>(null);

  const dismissSearchInput = useCallback(() => {
    searchInputRef.current?.blur?.();
    Keyboard.dismiss();
  }, []);

  useEffect(() => dismissSearchInput, [dismissSearchInput]);

  const handleBack = useCallback(() => {
    dismissSearchInput();
    onBack?.();
  }, [dismissSearchInput, onBack]);

  const handleSelectItem = useCallback(
    (item: JellyfinMediaItem) => {
      dismissSearchInput();
      onSelectItem?.(item);
    },
    [dismissSearchInput, onSelectItem],
  );

  const runSearch = useCallback(
    async (searchTerm: string, mounted = true) => {
      setLoading(true);
      setErrorText(null);

      try {
        const items = await searchItems(
          serverProfile.serverUrl,
          serverProfile.accessToken,
          serverProfile.userId,
          searchTerm,
        );

        if (mounted) {
          setResults(items);
        }
      } catch (error) {
        if (mounted) {
          setErrorText(
            error instanceof Error ? error.message : t('search.failed'),
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    },
    [serverProfile],
  );

  useEffect(() => {
    let mounted = true;
    const trimmedQuery = query.trim();

    if (trimmedQuery.length < 2) {
      setResults([]);
      setErrorText(null);
      return () => {
        mounted = false;
      };
    }

    const timeout = setTimeout(() => runSearch(trimmedQuery, mounted), 350);

    return () => {
      mounted = false;
      clearTimeout(timeout);
    };
  }, [query, runSearch]);

  return (
    <View style={styles.screen} testID="search-screen">
      <Text style={styles.title}>{t('search.title')}</Text>
      <FocusableItem
        onPress={handleBack}
        style={styles.backButton}
        testID="search-back-button">
        <Text style={styles.backText}>{t('common.back')}</Text>
      </FocusableItem>
      <TVTextInput
        autoCorrect={false}
        auxOptions={`title:${t('search.keyboardTitle')}`}
        hasTVPreferredFocus={true}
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
      {isLoading ? (
        <Text style={styles.status}>{t('search.searching')}</Text>
      ) : null}
      {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
      {errorText ? (
        <FocusableItem
          onPress={() => runSearch(query.trim())}
          style={styles.retryButton}
          testID="search-retry-button">
          <Text style={styles.backText}>{t('common.retry')}</Text>
        </FocusableItem>
      ) : null}
      {!isLoading && query.trim().length >= 2 && results.length === 0 ? (
        <Text style={styles.status}>{t('search.noResults')}</Text>
      ) : null}
      <TVFocusGuideView style={styles.gridGuide}>
        <FlatList
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.grid}
          data={results}
          keyExtractor={(item) => item.id}
          numColumns={4}
          renderItem={({item}) => (
            <MediaCard
              imageUrl={item.imageUrl}
              onPress={() => handleSelectItem(item)}
              subtitle={
                item.productionYear ? String(item.productionYear) : item.type
              }
              title={item.name}
            />
          )}
        />
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    paddingHorizontal: 42,
    paddingTop: 30,
  },
  title: {
    color: colors.text.primary,
    fontSize: 29,
    fontWeight: '800',
  },
  input: {
    width: 350,
    height: 31,
    borderRadius: 4,
    backgroundColor: colors.surface.card,
    borderColor: colors.border.focus,
    borderWidth: 1,
    marginTop: 12,
    paddingHorizontal: 9,
  },
  inputText: {
    color: colors.text.primary,
    fontSize: 13,
  },
  backButton: {
    width: 60,
    height: 25,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 9,
  },
  backText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  status: {
    color: colors.text.secondary,
    fontSize: 13,
    marginTop: 11,
  },
  error: {
    color: colors.text.error,
    fontSize: 12,
    marginTop: 9,
  },
  retryButton: {
    width: 60,
    height: 25,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  gridGuide: {
    flex: 1,
    marginTop: 16,
  },
  grid: {
    gap: 13,
    paddingBottom: 40,
  },
  gridRow: {
    gap: 13,
  },
});
