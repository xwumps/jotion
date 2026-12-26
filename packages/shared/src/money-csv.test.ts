import { describe, expect, it } from 'vitest';
import { guessMoneyMapping, mapMoneyRows, parseMoneyDay, readMoneyCsv } from './money-csv';

const read = (text: string) => {
  const rows = readMoneyCsv(text);
  const map = guessMoneyMapping(rows);
  return { map, ...mapMoneyRows(rows, map) };
};

describe('Kontoauszug lesen', () => {
  it('deutscher Auszug mit Vorspann, Semikolon und Fußzeile', () => {
    const r = read(
      [
        '\uFEFF"Umsätze Girokonto";"DE00 0000 0000";',
        '"Kontostand vom 24.12.2026:";"1.234,56 €";',
        '',
        '"Buchungsdatum";"Wertstellung";"Status";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"Betrag (€)"',
        '"24.12.26";"24.12.26";"Gebucht";"REWE Markt";"Einkauf; Karte 12";"Ausgang";"-1.012,34"',
        '"23.12.26";"23.12.26";"Gebucht";"Alex";"Taschengeld";"Eingang";"30"',
        '"Endsaldo";"";"";"";"";"";""',
      ].join('\r\n'),
    );
    expect(r.map).toMatchObject({ header: 2, day: 0, amount: 6, payee: 3, note: 4, order: 'dmy' });
    expect(r.rows).toMatchObject([
      { day: '2026-12-24', amount: -101234, note: 'REWE Markt · Einkauf; Karte 12' },
      { day: '2026-12-23', amount: 3000, note: 'Alex · Taschengeld' },
    ]);
    expect(r.skipped).toBe(1);
  });
  it('amerikanische Daten mit Komma', () => {
    const r = read(
      'Date,Description,Amount\n12/24/2026,Coffee,-3.20\n01/02/2026,"Rent, flat","-1,200.00"',
    );
    expect(r.map.order).toBe('mdy');
    expect(r.rows).toMatchObject([
      { day: '2026-12-24', amount: -320, note: 'Coffee' },
      { day: '2026-01-02', amount: -120000, note: 'Rent, flat' },
    ]);
  });
  it('getrennte Spalten für Soll und Haben sowie Kennzeichen', () => {
    expect(
      read('Date;Description;Paid out;Paid in\n2026-12-01;A;5.00;\n2026-12-02;B;;7.00').rows,
    ).toMatchObject([{ amount: -500 }, { amount: 700 }]);
    expect(
      read('Buchungstag;Empfänger;Umsatz;Soll/Haben\n01.12.2026;A;5,00;S\n02.12.2026;B;7,00;H')
        .rows,
    ).toMatchObject([{ amount: -500 }, { amount: 700 }]);
  });
  it('Tabulatoren und keine Überschriften', () => {
    const r = read('01.12.2026\tBäcker\t-2,40\n02.12.2026\tBus\t-3,00\n');
    expect(r.map).toMatchObject({ header: -1, day: 0, payee: 1, amount: 2 });
    expect(r.rows).toHaveLength(2);
  });
  it('gleiche Zeilen bleiben zwei Buchungen, ein zweiter Auszug ergibt dieselben Kennungen', () => {
    const head = 'Datum;Text;Betrag\n';
    const line = '01.12.2026;Bus;-3,00\n';
    const a = read(head + line + line).rows.map((r) => r.key);
    expect(new Set(a).size).toBe(2);
    expect(
      read(`${head}02.12.2026;Eis;-2,00\n${line}${line}`)
        .rows.slice(1)
        .map((r) => r.key),
    ).toEqual(a);
  });
  it('Unsinn ergibt keine Zeilen', () => {
    for (const s of ['', 'hallo', ';;;\n;;;', '\n\n']) expect(read(s).rows).toEqual([]);
    expect(parseMoneyDay('31.02.2026', 'dmy')).toBeNull();
    expect(parseMoneyDay('1.2.26', 'dmy')).toBe('2026-02-01');
    expect(parseMoneyDay('2026-02-01 10:30', 'dmy')).toBe('2026-02-01');
  });
});
