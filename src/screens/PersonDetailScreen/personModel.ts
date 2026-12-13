import {getLocaleTag} from '../../i18n';
import type {JellyfinPerson} from '../../services/jellyfin/types';

export {initials} from '../../components/detail/initials';

export interface LifeLine {
  age?: number;
  born?: string;
  died?: string;
}

const parse = (date?: string): Date | undefined => {
  const parsed = date ? new Date(date) : undefined;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined;
};

const formatDate = (date: Date): string =>
  date.toLocaleDateString(getLocaleTag(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

/**
 * Born and died dates for display, and the age: at death for a person who
 * died, today's age otherwise. No birth date means no age.
 */
export const lifeLine = (
  person: Pick<JellyfinPerson, 'birthDate' | 'deathDate'>,
  now: Date,
): LifeLine => {
  const born = parse(person.birthDate);
  const died = parse(person.deathDate);
  const line: LifeLine = {};

  if (born) {
    line.born = formatDate(born);
  }
  if (died) {
    line.died = formatDate(died);
  }
  if (born) {
    const end = died ?? now;
    let age = end.getFullYear() - born.getFullYear();
    const birthdayPassed =
      end.getMonth() > born.getMonth() ||
      (end.getMonth() === born.getMonth() && end.getDate() >= born.getDate());
    if (!birthdayPassed) {
      age -= 1;
    }
    line.age = age;
  }

  return line;
};
