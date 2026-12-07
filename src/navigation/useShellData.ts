import {useEffect, useState} from 'react';
import {getLibraries} from '../services/jellyfin';
import {getLiveTvChannels} from '../services/jellyfin/liveTv';
import type {JellyfinLibrary} from '../services/jellyfin/types';
import type {ServerProfile} from '../services/storage';
import {
  isTailnetRouting,
  onTailnetRoutingChange,
  tailnetStatus,
} from '../services/tailnet';
import type {RailInputs} from './railItems';

const EMPTY_LIBRARIES: JellyfinLibrary[] = [];

/** Load the navigation data for the signed-in session, irrespective of route. */
export const useShellServerData = (
  profile: ServerProfile | null,
  connectionRevision: number,
) => {
  const [libraryResult, setLibraryResult] = useState<{
    profile: ServerProfile;
    libraries: JellyfinLibrary[];
  } | null>(null);
  const [liveTvResult, setLiveTvResult] = useState<{
    profile: ServerProfile;
    available: boolean;
  } | null>(null);

  useEffect(() => {
    if (!profile) {
      return;
    }
    let active = true;
    const {serverUrl, accessToken, userId} = profile;
    getLibraries(serverUrl, accessToken, userId)
      .catch(() => EMPTY_LIBRARIES)
      .then((libraries) => {
        if (active) {
          setLibraryResult({profile, libraries});
        }
      });
    getLiveTvChannels(profile, {limit: 1})
      .then(({items}) => items.length > 0)
      .catch(() => false)
      .then((available) => {
        if (active) {
          setLiveTvResult({profile, available});
        }
      });
    return () => {
      active = false;
    };
  }, [connectionRevision, profile]);

  const currentLibraries =
    libraryResult?.profile === profile ? libraryResult : null;
  return {
    libraries: currentLibraries?.libraries ?? EMPTY_LIBRARIES,
    librariesReady: currentLibraries !== null,
    hasLiveTv: liveTvResult?.profile === profile && liveTvResult.available,
  };
};

const readRailTailnet = (): RailInputs['tailscale'] => {
  if (!isTailnetRouting()) {
    return 'off';
  }
  switch (tailnetStatus()?.state) {
    case 2:
      return 'running';
    case 1:
    case 3:
      return 'connecting';
    default:
      return 'stopped';
  }
};

/** Refresh the status badge only while primary navigation is showing. */
export const useRailTailnet = (active: boolean) => {
  const [tailscale, setTailscale] = useState<RailInputs['tailscale']>('off');
  useEffect(() => {
    if (!active) {
      return;
    }
    const update = () => setTailscale(readRailTailnet());
    update();
    const unsubscribe = onTailnetRoutingChange(update);
    const timer = setInterval(update, 1500);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [active]);
  return tailscale;
};
