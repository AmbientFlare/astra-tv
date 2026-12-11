import {endsAt, movieInfoParts} from '../src/components/detail/infoLine';
import {formatClockTime} from '../src/services/jellyfin/liveTv';
import {mapItem} from '../src/services/jellyfin/shared';
import {TICKS_PER_SECOND} from '../src/utils/duration';

const minutes = (count: number) => count * 60 * TICKS_PER_SECOND;

describe('endsAt', () => {
  const now = new Date(2026, 11, 8, 21, 10);

  it('adds the time left after the resume point to now', () => {
    const expected = formatClockTime(new Date(2026, 11, 8, 22, 40).getTime());
    expect(
      endsAt(
        {runTimeTicks: minutes(120), resumePositionTicks: minutes(30)},
        now,
      ),
    ).toBe(expected);
  });

  it('never goes back in time when the resume point is past the end', () => {
    expect(
      endsAt(
        {runTimeTicks: minutes(60), resumePositionTicks: minutes(90)},
        now,
      ),
    ).toBe(formatClockTime(now.getTime()));
  });

  it('is undefined without a runtime', () => {
    expect(endsAt({}, now)).toBeUndefined();
    expect(endsAt({runTimeTicks: 0}, now)).toBeUndefined();
  });
});

describe('movieInfoParts', () => {
  const now = new Date(2026, 11, 8, 21, 10);

  it('lists year, runtime, rating and ends-at in order', () => {
    expect(
      movieInfoParts(
        {
          productionYear: 2019,
          runTimeTicks: minutes(124),
          officialRating: 'PG-13',
        },
        now,
      ),
    ).toEqual([
      '2019',
      '2h 4m',
      'PG-13',
      endsAt({runTimeTicks: minutes(124)}, now),
    ]);
  });

  it('leaves out missing rating and runtime', () => {
    expect(movieInfoParts({productionYear: 2019}, now)).toEqual(['2019']);
  });
});

describe('mapItem taglines', () => {
  it('maps Taglines to taglines', () => {
    expect(
      mapItem('https://h', 'tok', {Id: 'm1', Taglines: ['An invented tagline']})
        .taglines,
    ).toEqual(['An invented tagline']);
  });
});
