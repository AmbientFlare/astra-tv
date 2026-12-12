import {t} from '../../i18n';
import {isTailnetServer} from '../../services/tailnet';
import {
  subtitleColors,
  subtitleSizes,
} from '../PlayerScreen/ExternalSubtitleOverlay';
import type {Context, Panel, Row, sections} from './model';

// Never let a server-supplied label introduce another native record.
const record = (...fields: (string | number | undefined)[]) =>
  fields.map((f) => String(f ?? '').replace(/[\r\n\t]/g, ' ')).join('\t');
export function encodeSettings(
  c: Context,
  rail: ReturnType<typeof sections>,
  section: number,
  panel: Panel,
  rows: Row[],
  hint: string,
) {
  const {server, user} = c;
  const card = rail[section].icon === 'servers';
  const preview = panel === 'subtitleAppearance';
  const route = isTailnetServer(server.serverUrl)
    ? t('settings.viaTailscale')
    : t('settings.direct');
  return [
    record(
      'header',
      t('home.settings'),
      hint,
      card ? server.name : '',
      card ? server.serverUrl : '',
      card
        ? t('settings.serverCardUser', {
            connection: route,
            user: server.username ?? server.userId,
          })
        : '',
      preview ? t('settings.subtitlePreview') : '',
      preview ? subtitleColors[user.subtitleColor] : '',
      preview ? subtitleSizes[user.subtitleSize].fontSize : '',
      preview ? user.subtitleAppearance : '',
    ),
    ...rail.map((s) => record('section', s.icon, s.title, s.summary)),
    ...rows.map((r) =>
      record(
        'row',
        r.group,
        r.title,
        r.value,
        r.kind,
        r.tag,
        r.disabled ? 1 : 0,
        r.swatch,
      ),
    ),
  ].join('\n');
}
