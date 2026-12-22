import type {HomeRowSetting} from '../../services/storage/appearance';

/** Return a copied list with the selected item moved one place. */
export const moveRow = <T>(list: T[], index: number, dir: -1 | 1): T[] => {
  const target = index + dir;
  if (
    index < 0 ||
    target < 0 ||
    index >= list.length ||
    target >= list.length
  ) {
    return list;
  }
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
};

/** Add a collection row before Favorites, or remove it when already pinned. */
export const togglePin = (
  rows: HomeRowSetting[],
  collectionId: string,
): HomeRowSetting[] => {
  const id = `pin:${collectionId}` as const;
  if (rows.some((row) => row.id === id)) {
    return rows.filter((row) => row.id !== id);
  }
  const next = [...rows];
  const favorites = next.findIndex((row) => row.id === 'favorites');
  next.splice(favorites < 0 ? next.length : favorites, 0, {id, visible: true});
  return next;
};
