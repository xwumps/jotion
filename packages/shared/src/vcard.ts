/** vCard: Kontakte aus .vcf-Dateien lesen (2.1, 3.0, 4.0) und als 3.0 schreiben. */
import {
  isBirthday,
  type ContactDto,
  type ContactEntry,
  type ContactLabel,
} from './contracts-contacts';

export type VcardContact = Pick<
  ContactDto,
  'name' | 'nickname' | 'phones' | 'emails' | 'addresses' | 'birthday' | 'groups' | 'note'
>;

/** Bilder und Schlüssel machen Dateien groß und werden nicht übernommen */
const HEAVY = /^(?:[\w-]+\.)?(?:PHOTO|LOGO|SOUND|KEY)[;:]/i;

/**
 * Datei in Text wandeln, ohne Umbrüche innerhalb einer Zeile und ohne Bilder. Gefaltet wird nach
 * Bytes, manchmal mitten in einem Umlaut: deshalb erst zusammensetzen, dann als UTF-8 lesen.
 */
export function readVcard(bytes: Uint8Array): string {
  const out = new Uint8Array(bytes.length);
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    const lf = bytes[i] === 13 && bytes[i + 1] === 10 ? i + 1 : i;
    const next = bytes[lf + 1];
    if ((bytes[lf] === 10 || bytes[lf] === 13) && (next === 32 || next === 9)) i = lf + 1;
    else out[n++] = bytes[i]!;
  }
  const data = out.subarray(0, n);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder('windows-1252').decode(data);
  }
  return text
    .split(/\r\n|\n|\r/)
    .filter((l) => !HEAVY.test(l))
    .join('\n');
}

interface Line {
  name: string;
  params: [string, string][];
  value: string;
}

/** An einem Zeichen trennen, das weder in Anführungszeichen noch hinter einem Backslash steht */
function split(s: string, sep: string, quotes = false): string[] {
  const out: string[] = [];
  let from = 0;
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    if (quotes && s[i] === '"') quoted = !quoted;
    else if (!quotes && s[i] === '\\') i++;
    else if (s[i] === sep && !quoted) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  out.push(s.slice(from));
  return out;
}

const unescape = (s: string) =>
  s
    .replace(/\\([\\,;:nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c))
    .replace(/\r\n?/g, '\n')
    .trim();

/** vCard 2.1 (ältere Android-Geräte): Bytes als =C3=A4 */
function quotedPrintable(s: string): string {
  try {
    return decodeURIComponent(s.replace(/%/g, '%25').replace(/=([0-9a-f]{2})/gi, '%$1'));
  } catch {
    return s;
  }
}
const isQuoted = (line: string) =>
  /quoted-printable/i.test(line.slice(0, Math.max(0, line.indexOf(':'))));

function parseLine(raw: string): Line | null {
  const head = split(raw, ':', true)[0]!;
  if (head.length === raw.length) return null;
  const [name, ...params] = split(head, ';', true);
  const value = raw.slice(head.length + 1);
  return {
    name: name!.replace(/^[\w-]+\./, '').toUpperCase(),
    params: params.flatMap((p): [string, string][] => {
      const eq = p.indexOf('=');
      // 2.1 schreibt nur den Wert: TEL;CELL:
      const key = eq < 0 ? 'TYPE' : p.slice(0, eq).toUpperCase();
      return p
        .slice(eq + 1)
        .replaceAll('"', '')
        .split(',')
        .map((v) => [key, v.toLowerCase()]);
    }),
    value: isQuoted(raw) ? quotedPrintable(value) : value,
  };
}

function labelOf(l: Line): ContactLabel {
  const types = l.params.filter(([k]) => k === 'TYPE').map(([, v]) => v);
  if (types.some((t) => t === 'cell' || t === 'mobile' || t === 'iphone')) return 'mobile';
  return types.includes('work') ? 'work' : types.includes('home') ? 'home' : 'other';
}

function readBirthday(l: Line): string | null {
  const m = /^(\d{4}|-)-?(\d{2})-?(\d{2})(?:$|[T ])/.exec(l.value.trim());
  if (!m) return null;
  // Apple schreibt Geburtstage ohne Jahr mit einem Ersatzjahr und nennt es in den Parametern
  const omit = l.params.find(([k]) => k === 'X-APPLE-OMIT-YEAR')?.[1];
  const day = `${m[1] === omit ? '-' : m[1]}-${m[2]}-${m[3]}`;
  return isBirthday(day) ? day : null;
}

function readCard(lines: Line[]): VcardContact | null {
  const all = (name: string) => lines.filter((l) => l.name === name && l.value.trim());
  const first = (name: string) => all(name)[0];
  const entries = (name: string, max: number, read: (l: Line) => string): ContactEntry[] => {
    const seen = new Set<string>();
    return all(name)
      .map((l) => ({ label: labelOf(l), value: read(l).slice(0, max) }))
      .filter((e) => e.value && !seen.has(e.value) && seen.add(e.value))
      .slice(0, 20);
  };
  const parts = (l: Line | undefined) => (l ? split(l.value, ';').map(unescape) : []);

  const [family, given, middle] = parts(first('N'));
  const org = parts(first('ORG')).filter(Boolean).join(', ');
  const emails = entries('EMAIL', 254, (l) => unescape(l.value).replace(/^mailto:/i, ''));
  const phones = entries('TEL', 100, (l) =>
    unescape(l.value).replace(/^tel:/i, '').replace(/;.*$/, ''),
  );
  const name = (
    unescape(first('FN')?.value ?? '') ||
    [given, middle, family].filter(Boolean).join(' ') ||
    org ||
    emails[0]?.value ||
    phones[0]?.value ||
    ''
  ).replace(/\s+/g, ' ');
  if (!name) return null;
  const birthday = first('BDAY');
  return {
    name: name.slice(0, 200).trim(),
    nickname:
      all('NICKNAME')
        .flatMap((l) => split(l.value, ',').map(unescape))
        .filter(Boolean)
        .join(', ')
        .slice(0, 100) || null,
    phones,
    emails,
    addresses: entries('ADR', 500, (l) => {
      const [box, extra, street, city, region, zip, country] = parts(l);
      return [street, extra, box, [zip, city].filter(Boolean).join(' '), region, country]
        .filter(Boolean)
        .join('\n');
    }),
    birthday: birthday ? readBirthday(birthday) : null,
    groups: [
      ...new Set(
        all('CATEGORIES')
          .flatMap((l) => split(l.value, ',').map(unescape))
          // Google hängt an jeden Kontakt eine Gruppe, die nichts aussagt
          .filter((g) => g && !/^(\* )?mycontacts$/i.test(g))
          .map((g) => g.slice(0, 40).trim()),
      ),
    ].slice(0, 20),
    // Eine Firma hat kein eigenes Feld, soll aber nicht verloren gehen
    note: [org !== name && org, ...all('NOTE').map((l) => unescape(l.value))]
      .filter(Boolean)
      .join('\n')
      .slice(0, 10_000),
  };
}

/** Alle Kontakte einer Datei; Einträge ganz ohne Angaben fallen weg */
export function parseVcards(text: string): VcardContact[] {
  const raw = text
    .replace(/^\uFEFF/, '')
    .replaceAll('\0', '')
    .replace(/(?:\r\n|\n|\r)[ \t]/g, '')
    .split(/\r\n|\n|\r/);
  const out: VcardContact[] = [];
  let card: Line[] | null = null;
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i]!;
    if (isQuoted(line))
      while (line.endsWith('=') && i + 1 < raw.length) line = line.slice(0, -1) + raw[++i]!;
    if (/^BEGIN:VCARD\s*$/i.test(line)) card = [];
    else if (/^END:VCARD\s*$/i.test(line)) {
      const contact = card && readCard(card);
      if (contact) out.push(contact);
      card = null;
    } else if (card) {
      const parsed = parseLine(line);
      if (parsed) card.push(parsed);
    }
  }
  return out;
}

const escape = (s: string) => s.replace(/[\\,;]/g, '\\$&').replace(/\r?\n/g, '\\n');
const TYPES: Record<ContactLabel, string> = {
  mobile: ';TYPE=CELL',
  home: ';TYPE=HOME',
  work: ';TYPE=WORK',
  other: '',
};

/** Zeilen über 75 Bytes umbrechen, nie mitten in einem Zeichen */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const code = ch.codePointAt(0)!;
    const bytes = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (size + bytes > 75) {
      out.push(part);
      part = ' ';
      size = 1;
    }
    part += ch;
    size += bytes;
  }
  return [...out, part].join('\r\n');
}

/** vCard 3.0, das lesen alle Adressbücher. Geschenkideen und Erinnerungen bleiben in Jotion. */
export function writeVcards(contacts: VcardContact[]): string {
  return contacts
    .map((c) => {
      const words = c.name.split(' ');
      const family = words.length > 1 ? words.pop()! : '';
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${escape(family)};${escape(words.join(' '))};;;`,
        `FN:${escape(c.name)}`,
        c.nickname && `NICKNAME:${escape(c.nickname)}`,
        ...c.phones.map((e) => `TEL${TYPES[e.label]}:${escape(e.value)}`),
        ...c.emails.map((e) => `EMAIL${TYPES[e.label]}:${escape(e.value)}`),
        ...c.addresses.map((e) => `ADR${TYPES[e.label]}:;;${escape(e.value)};;;;`),
        c.birthday &&
          (c.birthday.startsWith('-')
            ? `BDAY;X-APPLE-OMIT-YEAR=1604:1604${c.birthday.slice(1)}`
            : `BDAY:${c.birthday}`),
        c.groups.length && `CATEGORIES:${c.groups.map(escape).join(',')}`,
        c.note && `NOTE:${escape(c.note)}`,
        'END:VCARD',
      ];
      return lines
        .filter((l): l is string => !!l)
        .map((l) => `${fold(l)}\r\n`)
        .join('');
    })
    .join('');
}

const fullName = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const firstName = (name: string) => fullName(name).split(' ')[0]!;
/** Vergleichbar trotz +49, 0049 und führender Null */
const digits = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  return d.length >= 7 ? d.slice(-9) : '';
};

/**
 * Sucht zu einem Kontakt den, den es wohl schon gibt: gleicher Name, oder gleicher Vorname mit
 * derselben Nummer oder Adresse. Nur eine gemeinsame Nummer genügt nicht, Familien teilen sie sich.
 */
export function contactMatcher<T extends Pick<VcardContact, 'name' | 'phones' | 'emails'>>() {
  const known = new Map<string, T>();
  const keys = (c: Pick<VcardContact, 'name' | 'phones' | 'emails'>) => {
    const who = firstName(c.name);
    return [
      `name|${fullName(c.name)}`,
      ...c.phones.flatMap((p) => (digits(p.value) ? `tel|${who}|${digits(p.value)}` : [])),
      ...c.emails.map((e) => `mail|${who}|${e.value.toLowerCase()}`),
    ];
  };
  return {
    add: (c: T) => {
      for (const k of keys(c)) if (!known.has(k)) known.set(k, c);
    },
    find: (c: Pick<VcardContact, 'name' | 'phones' | 'emails'>): T | null => {
      for (const k of keys(c)) if (known.has(k)) return known.get(k)!;
      return null;
    },
  };
}
