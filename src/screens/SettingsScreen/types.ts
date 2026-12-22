import type {ServerProfile} from '../../services/storage';

export type SettingsRoute =
  | {
      route:
        | 'preferences'
        | 'switchUser'
        | 'telemetry'
        | 'about'
        | 'tailscale'
        | 'manageServers'
        | 'homeRows'
        | 'railLibraries'
        | 'connectionTest'
        | 'liveConnection'
        | 'syncPlay';
    }
  | {route: 'serverDetail'; serverUrl: string; serverName: string}
  | {route: 'editServerAddress'; serverUrl: string; serverName: string}
  | {route: 'accountDetail'; profile: ServerProfile};
