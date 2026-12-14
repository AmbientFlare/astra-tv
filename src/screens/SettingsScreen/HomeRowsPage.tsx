import {SwitchMark} from './widgets';
import React, {useCallback, useEffect, useState} from 'react';
import {Text, View} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {getItems} from '../../services/jellyfin';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import {homeRowHiddenFor, withHomeLibraries} from '../../services/storage';
import type {HomeRowSetting, UserPreferences} from '../../services/storage';
import {serverCapabilityKey} from '../../services/serverCapabilities';
import {t} from '../../i18n';
import {FocusableItem} from '../../components/FocusableItem';
import {MenuRow, Page} from './widgets';
import {styles} from './styles';
import {moveRow, togglePin} from './reorder';
import type {ServerProfile} from '../../services/storage';

const fixedLabels: Record<string, string> = {
  continue: 'home.continueWatching',
  onNow: 'home.onNow',
  latestMovies: 'home.latestMovies',
  latestShows: 'home.latestShows',
  latestMusic: 'home.latestMusic',
  favorites: 'settings.favoritesRow',
};

export const HomeRowsPage = ({
  onBack,
  preferences,
  profile,
  libraries,
  librariesState,
  retryLibraries,
  capabilityKey,
  save,
}: {
  onBack: () => void;
  preferences: UserPreferences;
  profile: ServerProfile;
  libraries: JellyfinLibrary[];
  librariesState: 'loading' | 'loaded' | 'error';
  retryLibraries: () => void;
  capabilityKey?: string;
  save: (patch: Partial<UserPreferences>) => void;
}) => {
  const [collections, setCollections] = useState<JellyfinMediaItem[]>([]);
  const [collectionsLoading, setCollectionsLoading] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    if (librariesState !== 'loaded' || libraries.length === 0) {
      setCollections([]);
      setCollectionsLoading(false);
      return () => controller.abort();
    }
    setCollections([]);
    setCollectionsLoading(true);
    const load = async () => {
      const results: JellyfinMediaItem[][] = new Array(libraries.length);
      let next = 0;
      const worker = async () => {
        while (!controller.signal.aborted) {
          const index = next++;
          if (index >= libraries.length) return;
          const library = libraries[index];
          try {
            results[index] = (
              await getItems(
                profile.serverUrl,
                profile.accessToken,
                library.id,
                profile.userId,
                {
                  includeItemTypes: 'BoxSet,Playlist',
                  limit: 100,
                  signal: controller.signal,
                },
              )
            );
          } catch {
            results[index] = [];
          }
        }
      };
      await Promise.all(
        Array.from({length: Math.min(4, libraries.length)}, worker),
      );
      if (controller.signal.aborted) return;
      const unique = new Map<string, JellyfinMediaItem>();
      for (const group of results) {
        for (const item of group) unique.set(item.id, item);
      }
      setCollections([...unique.values()]);
      setCollectionsLoading(false);
    };
    load();
    return () => {
      controller.abort();
    };
  }, [
    libraries,
    librariesState,
    profile.serverUrl,
    profile.accessToken,
    profile.userId,
  ]);

  const saveRows = useCallback(
    (homeRows: HomeRowSetting[]) => save({homeRows}),
    [save],
  );
  const rows = preferences.homeRows;
  const serverKey = capabilityKey || serverCapabilityKey(profile.serverUrl);
  const hiddenLibraries = homeRowHiddenFor(preferences, serverKey);
  const moveFocused = useCallback(
    (dir: -1 | 1) => {
      if (!focused) return;
      const index = rows.findIndex((row) => row.id === focused);
      if (index >= 0) saveRows(moveRow(rows, index, dir));
    },
    [focused, rows, saveRows],
  );
  useTVEventHandler((event) => {
    if (!focused || event.eventKeyAction === 1) return;
    if (event.eventType === 'left') moveFocused(-1);
    if (event.eventType === 'right') moveFocused(1);
  });

  const labelFor = (id: string) => {
    const key = fixedLabels[id];
    if (key) return t(key as Parameters<typeof t>[0]);
    if (id.startsWith('pin:')) {
      return (
        collections.find((item) => item.id === id.slice(4))?.name ??
        t('settings.pinnedCollection')
      );
    }
    if (id.startsWith('lib:')) {
      return (
        libraries.find((library) => library.id === id.slice(4))?.name ??
        t('settings.libraryRow')
      );
    }
    return id;
  };

  return (
    <Page title={t('settings.homeRows')} onBack={onBack}>
      <Text style={styles.description}>{t('settings.homeRowsHint')}</Text>
      {librariesState === 'loading' ? (
        <Text style={styles.infoText}>{t('common.loading')}</Text>
      ) : librariesState === 'error' ? (
        <MenuRow
          title={t('common.retry')}
          onPress={retryLibraries}
        />
      ) : null}
      {rows.map((row) => (
        <FocusableItem
          key={row.id}
          onFocus={() => setFocused(row.id)}
          onBlur={() => setFocused((id) => (id === row.id ? null : id))}
          onPress={() =>
            saveRows(
              rows.map((item) =>
                item.id === row.id ? {...item, visible: !item.visible} : item,
              ),
            )
          }
          style={styles.menuRow}
          testID={`home-row-${row.id}`}>
          <SwitchMark value={row.visible} />
          <View style={styles.rowCopy}>
            <Text style={styles.rowText}>{labelFor(row.id)}</Text>
            <Text style={styles.rowValue}>{t('settings.moveHint')}</Text>
          </View>
        </FocusableItem>
      ))}
      {libraries.length > 0 ? (
        <>
          <Text style={styles.groupTitle}>
            {t('settings.homeLibrariesGroup')}
          </Text>
          <Text style={styles.infoText}>{t('settings.homeLibrariesHint')}</Text>
          {libraries.map((library) => {
            const hidden = hiddenLibraries.includes(library.id);
            return (
              <MenuRow
                key={library.id}
                checked={!hidden}
                title={library.name}
                onPress={() =>
                  save(
                    withHomeLibraries(
                      preferences,
                      serverKey,
                      hidden
                        ? hiddenLibraries.filter((id) => id !== library.id)
                        : [...hiddenLibraries, library.id],
                    ),
                  )
                }
              />
            );
          })}
        </>
      ) : null}
      <Text style={styles.groupTitle}>{t('settings.pinCollections')}</Text>
      {collectionsLoading ? (
        <Text style={styles.infoText}>{t('common.loading')}</Text>
      ) : collections.length === 0 && librariesState === 'loaded' ? (
        <Text style={styles.infoText}>{t('settings.noCollections')}</Text>
      ) : null}
      {collections.map((item) => (
        <MenuRow
          key={item.id}
          checked={rows.some((row) => row.id === `pin:${item.id}`)}
          title={item.name}
          subtitle={item.type}
          onPress={() => saveRows(togglePin(rows, item.id))}
        />
      ))}
    </Page>
  );
};
