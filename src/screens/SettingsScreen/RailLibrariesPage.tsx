import {SwitchMark} from './widgets';
import React, {useCallback, useState} from 'react';
import {Text} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import type {JellyfinLibrary} from '../../services/jellyfin';
import type {UserPreferences} from '../../services/storage';
import {t} from '../../i18n';
import {FocusableItem} from '../../components/FocusableItem';
import {Page} from './widgets';
import {styles} from './styles';
import {moveRow} from './reorder';

export const RailLibrariesPage = ({
  onBack,
  preferences,
  libraries,
  librariesState,
  retryLibraries,
  save,
}: {
  onBack: () => void;
  preferences: UserPreferences;
  libraries: JellyfinLibrary[];
  librariesState: 'loading' | 'loaded' | 'error';
  retryLibraries: () => void;
  save: (patch: Partial<UserPreferences>) => void;
}) => {
  const [focused, setFocused] = useState<string | null>(null);
  const availableLibraries = libraries.filter((library) => {
    const type = library.type?.toLowerCase();
    return type !== 'livetv' && type !== 'playlists';
  });
  const ordered = [
    ...preferences.railLibraryOrder.filter((id) =>
      availableLibraries.some((library) => library.id === id),
    ),
    ...availableLibraries
      .map((library) => library.id)
      .filter((id) => !preferences.railLibraryOrder.includes(id)),
  ]
    .map((id) => availableLibraries.find((library) => library.id === id)!)
    .filter(Boolean);
  const saveOrder = useCallback(
    (railLibraryOrder: string[]) => save({railLibraryOrder}),
    [save],
  );
  const moveFocused = useCallback(
    (dir: -1 | 1) => {
      if (!focused) return;
      const index = ordered.findIndex((library) => library.id === focused);
      if (index >= 0)
        saveOrder(
          moveRow(
            ordered.map(({id}) => id),
            index,
            dir,
          ),
        );
    },
    [focused, ordered, saveOrder],
  );
  useTVEventHandler((event) => {
    if (!focused || event.eventKeyAction === 1) return;
    if (event.eventType === 'left') moveFocused(-1);
    if (event.eventType === 'right') moveFocused(1);
  });

  return (
    <Page title={t('settings.railLibraries')} onBack={onBack}>
      <Text style={styles.description}>{t('settings.railLibrariesHint')}</Text>
      <Text style={styles.description}>{t('settings.hiddenInAstraHint')}</Text>
      {librariesState === 'loading' ? (
        <Text style={styles.infoText}>{t('common.loading')}</Text>
      ) : librariesState === 'error' ? (
        <FocusableItem
          onPress={retryLibraries}
          style={styles.menuRow}
          testID="retry-settings-libraries">
          <Text style={styles.rowText}>{t('common.retry')}</Text>
        </FocusableItem>
      ) : null}
      {ordered.map((library) => {
        const hidden = preferences.hiddenRailLibraryIds.includes(library.id);
        return (
          <FocusableItem
            key={library.id}
            onFocus={() => setFocused(library.id)}
            onBlur={() => setFocused((id) => (id === library.id ? null : id))}
            onPress={() =>
              save({
                hiddenRailLibraryIds: hidden
                  ? preferences.hiddenRailLibraryIds.filter(
                      (id) => id !== library.id,
                    )
                  : [...preferences.hiddenRailLibraryIds, library.id],
              })
            }
            style={styles.menuRow}
            testID={`rail-library-${library.id}`}>
            <SwitchMark value={!hidden} />
            <Text style={styles.rowText}>{library.name}</Text>
            <Text style={styles.rowValue}>
              {hidden ? t('settings.hiddenInAstra') : t('settings.moveHint')}
            </Text>
          </FocusableItem>
        );
      })}
      {ordered.length === 0 && librariesState === 'loaded' ? (
        <Text style={styles.infoText}>{t('settings.noLibraries')}</Text>
      ) : null}
    </Page>
  );
};
