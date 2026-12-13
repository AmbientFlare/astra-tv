import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getSeriesNextUp} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ServerProfile, writeVersionPick} from '../../services/storage';
import {versionOptions} from '../versionPicker/versions';
import {PosterActionId, posterActions} from './actions';
import type {PosterAnchor} from './PosterActionMenu';
import {PosterItemPatch, usePosterActions} from './usePosterActions';

export type PlayOptions = {
  mediaSourceId?: string;
  fromStart?: boolean;
  /** A track the viewer chose before playing; Off is -1 for subtitles. */
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
};

/** What the menu needs of a card: where it is on screen. */
export interface MeasurableTarget {
  measureInWindow?(
    callback: (x: number, y: number, width: number, height: number) => void,
  ): void;
}

const NO_ANCHOR: PosterAnchor = {x: 0, y: 0, width: 0, height: 0};
/** A target that never answers a measure must not hold the menu back. */
const MEASURE_WAIT_MS = 150;

const measure = (target: MeasurableTarget | null): Promise<PosterAnchor> =>
  new Promise((resolve) => {
    if (typeof target?.measureInWindow !== 'function') {
      resolve(NO_ANCHOR);
      return;
    }
    const timer = setTimeout(() => resolve(NO_ANCHOR), MEASURE_WAIT_MS);
    target.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      resolve({x, y, width, height});
    });
  });

export interface OpenMenu {
  /** Names where the card sits; the screen decides what it means. */
  key: string;
  item: JellyfinMediaItem;
  anchor: PosterAnchor;
  nextUp: JellyfinMediaItem | null;
}

interface Options {
  serverProfile: ServerProfile | null;
  play(item: JellyfinMediaItem, options?: PlayOptions): void;
  openItem(item: JellyfinMediaItem): void;
  /** Puts focus back on the card the menu was opened from. */
  focusCard(key: string, itemId: string): void;
}

/**
 * The hold or Menu pop-up on a poster: which card it is open on, the version
 * picker after it, and the server changes it makes. Those changes are kept as
 * patches by item id; a screen lays them over the items it draws with
 * `patch` or `patchItems`, so they show at once.
 */
export const usePosterMenu = ({
  serverProfile,
  play,
  openItem,
  focusCard,
}: Options) => {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [picker, setPicker] = useState<OpenMenu | null>(null);
  const [failed, setFailed] = useState(false);
  const [patches, setPatches] = useState<Record<string, PosterItemPatch>>({});
  const opening = useRef<string | null>(null);

  const applyPatch = useCallback(
    (patch: PosterItemPatch) =>
      setPatches((all) => ({...all, [patch.id]: {...all[patch.id], ...patch}})),
    [],
  );
  const patch = useCallback(
    (item: JellyfinMediaItem): JellyfinMediaItem =>
      patches[item.id] ? {...item, ...patches[item.id]} : item,
    [patches],
  );
  const patchItems = useCallback(
    (items: JellyfinMediaItem[]): JellyfinMediaItem[] =>
      Object.keys(patches).length === 0 ? items : items.map(patch),
    [patch, patches],
  );

  const {run} = usePosterActions(
    {
      serverUrl: serverProfile?.serverUrl ?? '',
      accessToken: serverProfile?.accessToken ?? '',
      userId: serverProfile?.userId ?? '',
    },
    applyPatch,
  );

  useEffect(
    () => () => {
      opening.current = null;
    },
    [],
  );

  const openMenu = useCallback(
    async (
      key: string,
      item: JellyfinMediaItem,
      target: MeasurableTarget | null,
    ) => {
      opening.current = item.id;
      const anchor = await measure(target);
      if (opening.current !== item.id) {
        return;
      }
      setFailed(false);
      setMenu({key, item, anchor, nextUp: null});
      if (item.type === 'Series' && serverProfile) {
        const {serverUrl, accessToken, userId} = serverProfile;
        const nextUp = await getSeriesNextUp(
          serverUrl,
          accessToken,
          userId,
          item.id,
        ).catch(() => null);
        if (opening.current === item.id) {
          setMenu((open) =>
            open?.item.id === item.id ? {...open, nextUp} : open,
          );
        }
      }
    },
    [serverProfile],
  );

  const leave = useCallback(
    (open: OpenMenu, refocus: boolean) => {
      opening.current = null;
      setMenu(null);
      setPicker(null);
      setFailed(false);
      if (refocus) {
        requestAnimationFrame(() => focusCard(open.key, open.item.id));
      }
    },
    [focusCard],
  );

  const closeMenu = useCallback(() => menu && leave(menu, true), [leave, menu]);

  const select = useCallback(
    async (id: PosterActionId) => {
      if (!menu) {
        return;
      }
      const {item, nextUp} = menu;
      switch (id) {
        case 'resume':
        case 'play':
          leave(menu, false);
          play(item);
          break;
        case 'restart':
          leave(menu, false);
          play(item, {fromStart: true});
          break;
        case 'resumeNext':
          leave(menu, false);
          if (nextUp) {
            play(nextUp);
          }
          break;
        case 'details':
          leave(menu, false);
          openItem(item);
          break;
        case 'version':
          setMenu(null);
          setPicker(menu);
          break;
        default:
          if ((await run(id, item)) === 'done') {
            leave(menu, true);
          } else {
            setFailed(true);
          }
      }
    },
    [leave, menu, openItem, play, run],
  );

  const pick = useCallback(
    async (mediaSourceId: string) => {
      if (!picker) {
        return;
      }
      // Written first, so Watch Together plays the pick as well.
      await writeVersionPick(picker.item.id, mediaSourceId);
      leave(picker, false);
      play(picker.item, {mediaSourceId});
    },
    [leave, picker, play],
  );

  const closePicker = useCallback(
    () => picker && leave(picker, true),
    [leave, picker],
  );

  const actions = useMemo(
    () => (menu ? posterActions(menu.item, menu.nextUp) : []),
    [menu],
  );
  const options = useMemo(
    () => (picker ? versionOptions(picker.item) : []),
    [picker],
  );

  return {
    patch,
    patchItems,
    openMenu,
    layer: {
      menu,
      actions,
      failed,
      picker,
      options,
      onSelect: select,
      onClose: closeMenu,
      onPick: pick,
      onClosePicker: closePicker,
    },
  };
};

export type PosterMenuLayerProps = ReturnType<typeof usePosterMenu>['layer'];
