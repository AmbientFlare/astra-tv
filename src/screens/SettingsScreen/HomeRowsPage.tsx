import {SwitchMark} from './widgets';
import React, {useCallback, useEffect, useState} from 'react';
import {Text} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {getItems, getLibraries} from '../../services/jellyfin';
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
  capabilityKey,
  save,
}: {
  onBack: () => void;
  preferences: UserPreferences;
  profile: ServerProfile;
  capabilityKey?: string;
  save: (patch: Partial<UserPreferences>) => void;
}) => {
  const [libraries, setLibraries] = useState<JellyfinLibrary[]>([]);
  const [collections, setCollections] = useState<JellyfinMediaItem[]>([]);
  const [focused, setFocused] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getLibraries(profile.serverUrl, profile.accessToken, profile.userId)
      .then(async (found) => {
        if (!active) return;
        setLibraries(found);
        const results = await Promise.all(
          found.map((library) =>
            getItems(
              profile.serverUrl,
              profile.accessToken,
              library.id,
              profile.userId,
              {
                includeItemTypes: 'BoxSet,Playlist',
                limit: 100,
              },
            ).catch(() => [] as JellyfinMediaItem[]),
          ),
        );
        if (active) {
          const unique = new Map<string, JellyfinMediaItem>();
          results.flat().forEach((item) => unique.set(item.id, item));
          setCollections([...unique.values()]);
        }
      })
      .catch(() => {
        if (active) setLibraries([]);
      });
    return () => {
      active = false;
    };
  }, [profile]);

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
          <Text style={styles.rowText}>{labelFor(row.id)}</Text>
          <Text style={styles.rowValue}>{t('settings.moveHint')}</Text>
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
      {collections.length === 0 ? (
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
