import type { ContactDto } from '@jotion/shared';
import { describe, expect, it } from 'vitest';
import {
  byLetter,
  contactColor,
  filterContacts,
  initials,
  letterOf,
  mailHref,
  telHref,
  touchList,
  upcomingBirthdays,
} from './contacts';

const contact = (x: Partial<ContactDto>) =>
  ({
    name: 'Alex',
    nickname: null,
    phones: [],
    emails: [],
    addresses: [],
    birthday: null,
    groups: [],
    note: '',
    color: null,
    lastContact: null,
    remindWeeks: null,
    addedAt: '2026-01-01T00:00:00.000Z',
    ...x,
  }) as ContactDto;

describe('Kontakte', () => {
  it('Anfangsbuchstaben', () => {
    expect(initials('Alex Beispiel')).toBe('AB');
    expect(initials('Anna-Lena von Muster')).toBe('AM');
    expect(initials('mia')).toBe('M');
    expect(initials('(Schule) 🎒')).toBe('S');
    expect(initials('🎒')).toBe('');
  });
  it('Farbe: eigene oder fest zum Namen', () => {
    expect(contactColor({ name: 'Alex', color: 'green' })).toBe('green');
    expect(contactColor({ name: 'Alex', color: null })).toBe(
      contactColor({ name: 'Alex', color: null }),
    );
  });
  it('Buchstaben: Umlaute beim Grundbuchstaben, Rest am Ende', () => {
    expect(letterOf('Özlem')).toBe('O');
    const list = ['Zoe', '112', 'Özlem', 'Otto', 'anna', 'Ärztin'].map((name) => contact({ name }));
    expect(byLetter(list, 'de').map(([l, c]) => [l, c.map((x) => x.name)])).toEqual([
      ['A', ['anna', 'Ärztin']],
      ['O', ['Otto', 'Özlem']],
      ['Z', ['Zoe']],
      ['#', ['112']],
    ]);
  });
  it('Suche über Namen, Gruppen und Nummern', () => {
    const list = [
      contact({
        name: 'Jörg',
        groups: ['Schule'],
        phones: [{ label: 'home', value: '+49 171 12 34' }],
      }),
      contact({ name: 'Mia', groups: ['Familie'] }),
    ];
    const names = (text: string, group: string | null = null) =>
      filterContacts(list, text, group).map((c) => c.name);
    expect(names('jorg schu')).toEqual(['Jörg']);
    expect(names('1711234')).toEqual(['Jörg']);
    expect(names('', 'Familie')).toEqual(['Mia']);
    expect(names('jörg', 'Familie')).toEqual([]);
  });
  it('Reihenfolge der Geburtstage und Erinnerungen', () => {
    const list = [
      contact({ name: 'Spät', birthday: '--12-24', remindWeeks: 4, lastContact: '2026-12-20' }),
      contact({ name: 'Bald', birthday: '2010-01-02', remindWeeks: 1, lastContact: '2026-12-01' }),
      contact({ name: 'Ohne' }),
    ];
    expect(upcomingBirthdays(list, '2026-12-25').map((b) => [b.contact.name, b.next.days])).toEqual(
      [
        ['Bald', 8],
        ['Spät', 364],
      ],
    );
    expect(touchList(list, '2026-12-25').map((c) => [c.contact.name, c.days])).toEqual([
      ['Bald', -17],
      ['Spät', 23],
    ]);
  });
  it('Adressen zum Anrufen und Schreiben enthalten nur Erlaubtes', () => {
    expect(telHref('+49 (171) 12-34')).toBe('tel:+491711234');
    expect(mailHref('alex@example.com?bcc=x')).toBe('mailto:alex@example.com%3Fbcc%3Dx');
  });
});
