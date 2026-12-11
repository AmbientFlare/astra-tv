import {useCallback, useMemo, useState} from 'react';
import {
  usePosterMenu as useSharedPosterMenu,
  type PlayOptions,
} from '../../components/posterActions/usePosterMenu';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {HomeRowId, ServerProfile} from '../../services/storage';
import type {CardFocusTarget} from './HomeCard';
import type {HomeRowModel} from './rows';

export type {PlayOptions};

interface Options {
  serverProfile: ServerProfile | null;
  rows: HomeRowModel[];
  play(item: JellyfinMediaItem, options?: PlayOptions): void;
  openItem(item: JellyfinMediaItem): void;
  /** Puts focus back on a card of Home. */
  focusCard(rowId: HomeRowId, itemId: string): void;
}

/**
 * The hold or Menu pop-up on Home's cards. The menu itself is shared with the
 * library; this keys it by row, and lays its server changes over the rows.
 */
export const usePosterMenu = ({
  serverProfile,
  rows,
  play,
  openItem,
  focusCard,
}: Options) => {
  const [shape, setShape] = useState<HomeRowModel['shape']>('poster');
  const shared = useSharedPosterMenu({
    serverProfile,
    play,
    openItem,
    focusCard: (key, itemId) => focusCard(key as HomeRowId, itemId),
  });
  const {patch, patchItems, openMenu: openShared} = shared;

  const patchedRows = useMemo(() => {
    const patched = rows.map((row) => ({...row, items: patchItems(row.items)}));
    return patched.every((row, index) => row.items === rows[index].items)
      ? rows
      : patched;
  }, [patchItems, rows]);

  const openMenu = useCallback(
    (
      row: HomeRowModel,
      item: JellyfinMediaItem,
      target: CardFocusTarget | null,
    ) => {
      setShape(row.shape);
      return openShared(row.id, item, target);
    },
    [openShared],
  );

  return {rows: patchedRows, patch, openMenu, layer: {...shared.layer, shape}};
};
