import {endsLabel, orderOnNow} from '../src/screens/LiveTvScreen/onNow';
import type {OnNowProgram} from '../src/services/jellyfin/liveTv';
import {t} from '../src/i18n';

const item = (
  id: string,
  channel: Partial<OnNowProgram['channel']>,
  endTime = 0,
): OnNowProgram => ({
  id,
  name: id,
  startTime: 0,
  endTime,
  channel: {
    id: channel.id ?? id,
    name: channel.name ?? id,
    number: channel.number,
    isFavorite: channel.isFavorite ?? false,
  },
});

describe('On Now ordering and labels', () => {
  it('puts favourites first, then sorts channel numbers numerically', () => {
    const result = orderOnNow([
      item('ten', {number: '10'}),
      item('fav', {number: '20', isFavorite: true}),
      item('two-one', {number: '2.1'}),
      item('two', {number: '2'}),
      item('unnumbered', {name: 'Zed'}),
    ]);
    expect(result.map(({id}) => id)).toEqual([
      'fav',
      'two',
      'two-one',
      'ten',
      'unnumbered',
    ]);
  });

  it('formats an end time with the localized clock formatter', () => {
    const p = item(
      'sample',
      {number: '1'},
      new Date(2026, 0, 1, 21, 30).getTime(),
    );
    expect(endsLabel(p)).toBe(
      t('liveTv.endsAt', {
        time: new Date(p.endTime).toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        }),
      }),
    );
  });
});
