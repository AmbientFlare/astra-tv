import type {LiveTvProgram, OnNowProgram} from '../../services/jellyfin/liveTv';
import {formatClockTime} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';

const compareNumbers = (left?: string, right?: string) => {
  if (left == null) return right == null ? 0 : 1;
  if (right == null) return -1;
  const a = left.split(/[.]/).map((part) => Number(part));
  const b = right.split(/[.]/).map((part) => Number(part));
  if (a.every(Number.isFinite) && b.every(Number.isFinite)) {
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      const difference = (a[i] ?? 0) - (b[i] ?? 0);
      if (difference) return difference;
    }
  }
  return left.localeCompare(right, undefined, {numeric: true});
};

export const orderOnNow = (programs: OnNowProgram[]): OnNowProgram[] =>
  [...programs].sort(
    (a, b) =>
      Number(b.channel.isFavorite) - Number(a.channel.isFavorite) ||
      compareNumbers(a.channel.number, b.channel.number) ||
      a.channel.name.localeCompare(b.channel.name),
  );

export const endsLabel = (program: LiveTvProgram): string =>
  t('liveTv.endsAt', {time: formatClockTime(program.endTime)});
