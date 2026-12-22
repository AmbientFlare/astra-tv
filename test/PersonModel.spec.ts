import {
  initials,
  lifeLine,
} from '../src/screens/PersonDetailScreen/personModel';

const base = {id: 'p1', name: 'Ada Example', hasImage: false};
const now = new Date('2026-12-08T12:00:00Z');

describe('lifeLine', () => {
  it('age at death for a person who died', () => {
    const line = lifeLine(
      {
        ...base,
        birthDate: '1950-03-04T00:00:00Z',
        deathDate: '2010-03-03T00:00:00Z',
      },
      now,
    );
    expect(line.age).toBe(59);
    expect(line.born).toBeTruthy();
    expect(line.died).toBeTruthy();
  });

  it('age today for a living person', () => {
    const line = lifeLine({...base, birthDate: '1980-12-09T12:00:00Z'}, now);
    expect(line.age).toBe(45);
    expect(line.died).toBeUndefined();
  });

  it('no birth date gives no age', () => {
    const line = lifeLine({...base, deathDate: '2010-03-03T00:00:00Z'}, now);
    expect(line.age).toBeUndefined();
    expect(line.born).toBeUndefined();
  });
});

describe('initials', () => {
  it('uses first and last initials', () => {
    expect(initials('Ada Example')).toBe('AE');
  });
  it('uses the first letter of one word', () => {
    expect(initials('Ada')).toBe('A');
  });
  it('is ? when empty', () => {
    expect(initials('')).toBe('?');
  });
});
