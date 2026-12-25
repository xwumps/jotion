import { describe, expect, it } from 'vitest';
import {
  birthdayIn,
  birthdaysBetween,
  createContactSchema,
  currentAge,
  daysToTouch,
  isBirthday,
  nextBirthday,
} from './contracts-contacts';
import { contactMatcher, parseVcards, readVcard, writeVcards, type VcardContact } from './vcard';

describe('Geburtstage', () => {
  it('prüft das Datum, mit und ohne Jahr', () => {
    for (const ok of ['2010-03-05', '--03-05', '--02-29', '2012-02-29'])
      expect(isBirthday(ok), ok).toBe(true);
    for (const bad of ['2011-02-29', '--02-30', '--13-01', '2010-3-5', '0001-01-01', '', '-03-05'])
      expect(isBirthday(bad), bad).toBe(false);
  });

  it('29. Februar: in Schaltjahren am 29., sonst am 28.', () => {
    expect(birthdayIn('2012-02-29', 2028)).toBe('2028-02-29');
    expect(birthdayIn('2012-02-29', 2027)).toBe('2027-02-28');
    expect(birthdayIn('--02-29', 2100)).toBe('2100-02-28');
    expect(nextBirthday('2012-02-29', '2027-02-28')).toEqual({
      day: '2027-02-28',
      age: 15,
      days: 0,
    });
    expect(nextBirthday('2012-02-29', '2027-03-01')).toEqual({
      day: '2028-02-29',
      age: 16,
      days: 365,
    });
    expect(currentAge('2012-02-29', '2027-02-28')).toBe(15);
  });

  it('nächster Geburtstag über den Jahreswechsel, heute zählt mit', () => {
    expect(nextBirthday('2010-01-02', '2026-12-31')).toEqual({
      day: '2027-01-02',
      age: 17,
      days: 2,
    });
    expect(nextBirthday('--12-31', '2026-12-31')).toEqual({
      day: '2026-12-31',
      age: null,
      days: 0,
    });
    expect(currentAge('2010-01-02', '2026-12-31')).toBe(16);
    expect(currentAge('--01-02', '2026-12-31')).toBeNull();
  });

  it('Neugeborene feiern erst im nächsten Jahr', () => {
    expect(nextBirthday('2026-12-01', '2026-11-20')).toMatchObject({ day: '2027-12-01', age: 1 });
    expect(currentAge('2026-06-01', '2026-12-31')).toBe(0);
    expect(birthdaysBetween('2026-06-01', '2025-01-01', '2028-12-31').map((b) => b.age)).toEqual([
      1, 2,
    ]);
  });

  it('Zeitraum über Silvester, beide Ränder zählen', () => {
    expect(birthdaysBetween('--01-01', '2026-12-28', '2027-01-01')).toEqual([
      { day: '2027-01-01', age: null },
    ]);
    expect(birthdaysBetween('--12-28', '2026-12-28', '2027-01-03')).toHaveLength(1);
    expect(birthdaysBetween('--06-01', '2026-12-28', '2027-01-03')).toEqual([]);
  });

  it('Mal wieder melden: ab dem letzten Gespräch, sonst ab dem Anlegen', () => {
    const c = { remindWeeks: 4, lastContact: '2026-12-01', addedAt: '2026-01-01T10:00:00.000Z' };
    expect(daysToTouch(c, '2026-12-25')).toBe(4);
    expect(daysToTouch(c, '2027-01-01')).toBe(-3);
    expect(daysToTouch({ ...c, lastContact: null }, '2026-01-29')).toBe(0);
    expect(daysToTouch({ ...c, remindWeeks: null }, '2026-12-25')).toBeNull();
  });
});

it('Eingaben: leere Zeilen und doppelte Gruppen fallen weg', () => {
  expect(
    createContactSchema.parse({
      name: ' Alex ',
      phones: [{ label: 'home', value: ' ' }],
      groups: ['Schule', 'schule', ''],
    }),
  ).toEqual({ name: 'Alex', phones: [], groups: ['Schule'] });
  expect(createContactSchema.safeParse({ name: ' ' }).success).toBe(false);
  expect(createContactSchema.safeParse({}).success).toBe(false);
});

const card = (...lines: string[]) => ['BEGIN:VCARD', ...lines, 'END:VCARD', ''].join('\r\n');

describe('vCard', () => {
  it('liest 3.0 mit gefalteten Zeilen, Gruppen und Apple-Geburtstag ohne Jahr', () => {
    const [c] = parseVcards(
      '\uFEFF' +
        card(
          'VERSION:3.0',
          'N:Müller;Jörg;;;',
          'FN:Jörg Mü',
          ' ller',
          'item1.TEL;type=CELL;type=pref:+49 171 1234567',
          'item1.X-ABLabel:Handy',
          'EMAIL;TYPE=INTERNET,WORK:joerg@example.com',
          'ADR;TYPE=HOME:;;Lange Str. 1\\, Hinterhaus;Musterstadt;;12345;Deutschland',
          'BDAY;X-APPLE-OMIT-YEAR=1604;VALUE=date:1604-02-29',
          'CATEGORIES:Familie,Sport\\, Verein,* myContacts',
          'NOTE:Zeile 1\\nZeile 2\\; Ende',
          'ORG:Beispiel GmbH;Lager',
        ),
    );
    expect(c).toEqual({
      name: 'Jörg Müller',
      nickname: null,
      phones: [{ label: 'mobile', value: '+49 171 1234567' }],
      emails: [{ label: 'work', value: 'joerg@example.com' }],
      addresses: [
        { label: 'home', value: 'Lange Str. 1, Hinterhaus\n12345 Musterstadt\nDeutschland' },
      ],
      birthday: '--02-29',
      groups: ['Familie', 'Sport, Verein'],
      note: 'Beispiel GmbH, Lager\nZeile 1\nZeile 2; Ende',
    });
  });

  it('liest 4.0: Nummern als URI, Anführungszeichen, Datum ohne Jahr', () => {
    const list = parseVcards(
      card(
        'VERSION:4.0',
        'FN:Kim: Beispiel',
        'TEL;VALUE=uri;TYPE="voice,home":tel:+49-30-1234567;ext=12',
        'ADR;LABEL="Weg 1: links";TYPE=home:;;Weg 1;Ort;;1;',
        'BDAY:--0305',
      ) + card('VERSION:4.0', 'FN:Ohne Datum', 'BDAY;VALUE=text:circa 1800'),
    );
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      name: 'Kim: Beispiel',
      phones: [{ label: 'home', value: '+49-30-1234567' }],
      addresses: [{ label: 'home', value: 'Weg 1\n1 Ort' }],
      birthday: '--03-05',
    });
    expect(list[1]!.birthday).toBeNull();
  });

  it('liest 2.1 von älteren Android-Geräten', () => {
    const [c] = parseVcards(
      card(
        'VERSION:2.1',
        'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BC=',
        'ller;J=C3=B6rg;;;',
        'TEL;CELL:0171 1234567',
        'BDAY:20100305',
      ),
    );
    expect(c).toMatchObject({
      name: 'Jörg Müller',
      phones: [{ label: 'mobile', value: '0171 1234567' }],
      birthday: '2010-03-05',
    });
  });

  it('ohne Namen hilft die Adresse, Leeres und Kaputtes fällt weg', () => {
    expect(parseVcards(card('EMAIL:alex@example.com')).map((c) => c.name)).toEqual([
      'alex@example.com',
    ]);
    expect(parseVcards(card('VERSION:3.0'))).toEqual([]);
    expect(parseVcards('irgendein Text\nBEGIN:VCARD\nFN:Abgeschnitten')).toEqual([]);
  });

  it('Datei: Umlaut über einen Umbruch hinweg, Bilder weg, Windows-Zeichensatz', () => {
    const umlaut = new TextEncoder().encode('ü');
    const bytes = Uint8Array.from([
      ...new TextEncoder().encode('BEGIN:VCARD\r\nFN:M'),
      umlaut[0]!,
      13,
      10,
      32,
      umlaut[1]!,
      ...new TextEncoder().encode(
        'ller\r\nPHOTO;ENCODING=b;TYPE=JPEG:AAAA\r\n BBBB\r\nEND:VCARD\r\n',
      ),
    ]);
    const text = readVcard(bytes);
    expect(text).toBe('BEGIN:VCARD\nFN:Müller\nEND:VCARD\n');
    expect(readVcard(Uint8Array.from([70, 78, 58, 0xfc]))).toBe('FN:ü');
  });

  it('schreibt 3.0 und liest dasselbe wieder, Zeilen höchstens 75 Bytes', () => {
    const c: VcardContact = {
      name: 'Alex Beispiel',
      nickname: 'Lexi',
      phones: [
        { label: 'mobile', value: '+49 171 1234567' },
        { label: 'other', value: '112' },
      ],
      emails: [{ label: 'work', value: 'alex@example.com' }],
      addresses: [{ label: 'home', value: 'Weg 1; Hof\n12345 Ort' }],
      birthday: '--02-29',
      groups: ['Familie', 'Chor, Bass'],
      note: `Mag Käse \\ und 🎂. ${'ä'.repeat(100)}`,
    };
    const text = writeVcards([c, { ...c, name: 'Mia', birthday: '2010-03-05' }]);
    for (const line of text.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(parseVcards(text)).toEqual([c, { ...c, name: 'Mia', birthday: '2010-03-05' }]);
  });

  it('erkennt Doppelte, aber nicht die Familie am selben Festnetz', () => {
    const phone = (value: string) => [{ label: 'home' as const, value }];
    const m = contactMatcher<{ id: string } & Pick<VcardContact, 'name' | 'phones' | 'emails'>>();
    m.add({ id: '1', name: 'Mia Beispiel', phones: phone('+49 30 1234567'), emails: [] });
    const find = (name: string, tel = '') => m.find({ name, phones: phone(tel), emails: [] })?.id;
    expect(find('mia  beispiel')).toBe('1');
    expect(find('Mia', '0301234567')).toBe('1');
    expect(find('Kim Beispiel', '0301234567')).toBeUndefined();
    expect(find('Mia Muster')).toBeUndefined();
  });
});
