import { describe, expect, it } from 'vitest';
import { merchantKey, MONEY_STARTER, parseAmount, parseMoneyLine } from './money-line';

/** Freitag */
const today = '2026-12-25';
const de = MONEY_STARTER.map((c) => ({ id: c.de, name: c.de, kind: c.kind }));
const en = MONEY_STARTER.map((c) => ({ id: c.en, name: c.en, kind: c.kind }));
const accounts = [
  { id: 'giro', name: 'Girokonto', kind: 'bank' },
  { id: 'bar', name: 'Bargeld', kind: 'cash' },
  { id: 'spar', name: 'Sparschwein', kind: 'savings' },
];
const parse = (line: string, learned: Record<string, string> = {}, categories = de) =>
  parseMoneyLine(line, { today, categories, accounts, learned });

describe('Betrag lesen', () => {
  it.each([
    ['7', 700],
    ['7,5', 750],
    ['7.50', 750],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ["1'234.50", 123450],
    ['1.200', 120000],
    ['1.234.567,89', 123456789],
    ['-12,00 EUR', -1200],
    ['12,00-', -1200],
    ['−3,10 €', -310],
    ['€5', 500],
    ['+5 €', 500],
    ['0,01', 1],
    ['5,- €', 500],
    ['0,00', 0],
    ['', null],
    ['abc', null],
    ['1,2,3', null],
    ['12:30', null],
    ['99999999999', null],
  ])('%s', (text, cents) => expect(parseAmount(text)).toBe(cents));

  it('rechnet nie mit Bruchteilen von Cent', () => {
    for (let c = 1; c < 2000; c += 7)
      expect(parseAmount(`${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`)).toBe(c);
  });
});

describe('Zeile verstehen', () => {
  it.each<[string, Partial<ReturnType<typeof parse>>]>([
    [
      'Döner 7,50 essen gestern',
      { amount: -750, note: 'Döner', day: '2026-12-24', categoryId: 'Essen' },
    ],
    ['+50 Oma', { amount: 5000, note: 'Oma', day: today, categoryId: 'Geschenkt' }],
    ['Oma 50', { amount: -5000, note: 'Oma', categoryId: null }],
    ['Kino 12', { amount: -1200, note: 'Kino', categoryId: 'Freizeit' }],
    ['Dönerbude 6', { categoryId: 'Essen' }],
    ['essen 5', { amount: -500, note: '', categoryId: 'Essen' }],
    ['Essen mit Lena 14,90', { note: 'Essen mit Lena', categoryId: 'Essen' }],
    ['Stifte 3,20 #schule', { note: 'Stifte', categoryId: 'Schule', amount: -320 }],
    ['Taschengeld 30', { amount: 3000, note: '', categoryId: 'Taschengeld' }],
    ['-5 Taschengeld verloren', { amount: -500 }],
    ['2 Döner 15', { amount: -1500, note: '2 Döner' }],
    ['iPhone 15 Hülle 9,99', { amount: -999, note: 'iPhone 15 Hülle' }],
    ['Hülle für iPhone 15 5€', { amount: -500, note: 'Hülle für iPhone 15' }],
    ['7-Eleven 4', { amount: -400, note: '7-Eleven' }],
    ['Kaugummi 80 Cent', { amount: -80, note: 'Kaugummi' }],
    ['Laptop 1.299,00 €', { amount: -129900, note: 'Laptop' }],
    ['Bus 2,90 Montag', { day: '2026-12-21', note: 'Bus', categoryId: 'Unterwegs' }],
    ['Bus 2,90 Freitag', { day: today }],
    ['Bus 2,90 letzten Freitag', { day: '2026-12-18' }],
    ['Eis 2 vorgestern', { day: '2026-12-23', amount: -200, note: 'Eis' }],
    ['Eis 2 vor 3 Tagen', { day: '2026-12-22', amount: -200, note: 'Eis' }],
    ['Eis 2 vor einer Woche', { day: '2026-12-18' }],
    ['24.12. Kino 12', { day: '2026-12-24', amount: -1200, note: 'Kino' }],
    ['Kino 24.12', { day: today, amount: -2412 }],
    ['Kino 12 am 3. Januar', { day: '2027-01-03', amount: -1200, note: 'Kino' }],
    ['Kino 12 3. Oktober', { day: '2026-10-03', amount: -1200 }],
    ['Miete 500 01.11.2025', { day: '2025-11-01', amount: -50000, note: 'Miete' }],
    ['Pizza 8 bar', { accountId: 'bar', note: 'Pizza', amount: -800 }],
    ['Pizza 8 @girokonto', { accountId: 'giro', note: 'Pizza' }],
    ['Pizza 8 Bargeld essen', { accountId: 'bar', note: 'Pizza', categoryId: 'Essen' }],
    ['Döner', { amount: null, note: 'Döner' }],
    ['', { amount: null, note: '' }],
  ])('%s', (line, want) => expect(parse(line)).toMatchObject({ kind: 'entry', ...want }));

  it('Englisch', () => {
    const line = (s: string) => parse(s, {}, en);
    expect(line('Coffee 3.20 yesterday')).toMatchObject({
      amount: -320,
      note: 'Coffee',
      day: '2026-12-24',
      categoryId: 'Food',
    });
    expect(line('$12.50 cinema on Dec 20')).toMatchObject({
      amount: -1250,
      note: 'cinema',
      day: '2026-12-20',
      categoryId: 'Leisure',
    });
    expect(line('book 9 2 days ago paid cash')).toMatchObject({
      day: '2026-12-23',
      accountId: 'bar',
      amount: -900,
      note: 'book',
    });
    expect(line('+20 grandma last monday')).toMatchObject({
      amount: 2000,
      day: '2026-12-21',
      categoryId: 'Received gifts',
    });
  });

  it('Umbuchung zwischen Konten', () => {
    expect(parse('50 Girokonto an Sparschwein gestern')).toMatchObject({
      kind: 'transfer',
      amount: -5000,
      accountId: 'giro',
      toAccountId: 'spar',
      day: '2026-12-24',
      categoryId: null,
      note: '',
    });
    expect(parse('20 -> Sparschwein')).toMatchObject({
      kind: 'transfer',
      accountId: null,
      toAccountId: 'spar',
      amount: -2000,
    });
  });

  it('offene Beträge', () => {
    const debt = (s: string) => parse(s);
    expect(debt('Leo schuldet mir 5 €')).toMatchObject({
      kind: 'debt',
      person: 'Leo',
      amount: 500,
      note: '',
    });
    expect(debt('Leo schuldet mir noch 4,50 für Pizza')).toMatchObject({
      amount: 450,
      note: 'Pizza',
    });
    expect(debt('Ich schulde Mia 12 Kino gestern')).toMatchObject({
      kind: 'debt',
      person: 'Mia',
      amount: -1200,
      note: 'Kino',
      day: '2026-12-24',
    });
    expect(debt('Leo owes me 5')).toMatchObject({ person: 'Leo', amount: 500 });
    expect(debt('I owe Leo 5')).toMatchObject({ person: 'Leo', amount: -500 });
  });

  it('gelernte Kategorie gewinnt gegen bekannte Wörter, eine genannte gegen beide', () => {
    const learned = { [merchantKey('Döner Ali')]: 'Freizeit' };
    expect(parse('Döner Ali 7', learned).categoryId).toBe('Freizeit');
    expect(parse('Döner Ali 7 schule', learned).categoryId).toBe('Schule');
    // Eine gelernte Ausgabe macht aus einer Einnahme keine Ausgabe
    expect(parse('+7 Döner Ali', learned)).toMatchObject({ amount: 700, categoryId: null });
  });

  it('Händler in Kurzform', () => {
    expect(merchantKey('REWE Markt 1234 · Kartenzahlung')).toBe('rewe markt');
    expect(merchantKey('  Döner!! ')).toBe('döner');
    expect(merchantKey('12 34')).toBe('');
  });

  it('bleibt auch bei langen Zeilen schnell', () => {
    const at = performance.now();
    for (const s of ['a ', '1 ', '1.', 'am ', '- ']) parse(s.repeat(400));
    expect(performance.now() - at).toBeLessThan(1500);
  });
});
