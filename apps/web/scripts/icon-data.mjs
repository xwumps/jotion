// Erzeugt die Suchdaten der Icon-Auswahl (Emojis und Material Design Icons) in public/icon-data.
// Läuft vor jedem Build und Start der Entwicklungsumgebung; die Dateien werden nicht eingecheckt.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'icon-data');
mkdirSync(out, { recursive: true });

// ---------------------------------------------------------------- Emojis
// Nur Emojis bis Version 15.0, die gängige Systeme darstellen können; ohne Hautfarben-Varianten.
const MAX_EMOJI_VERSION = 15;
const de = require('emojibase-data/de/data.json');
const en = require('emojibase-data/en/data.json');
const deGroups = require('emojibase-data/de/messages.json').groups;
const enGroups = require('emojibase-data/en/messages.json').groups;
const enByHex = new Map(en.map((e) => [e.hexcode, e]));
const words = (e) => [e?.label ?? '', ...(e?.tags ?? [])].join(' ');

const emojis = de
  .filter((e) => e.group !== undefined && e.group !== 2 && (e.version ?? 0) <= MAX_EMOJI_VERSION)
  .sort((a, b) => a.order - b.order)
  .map((e) => {
    const other = enByHex.get(e.hexcode);
    return [
      e.emoji,
      e.group,
      e.label,
      other?.label ?? e.label,
      `${words(e)} ${words(other)}`.toLowerCase(),
    ];
  });
const groups = deGroups
  .filter((g) => g.order !== 2)
  .map((g) => ({
    id: g.order,
    key: g.key,
    de: g.message,
    en: enGroups.find((x) => x.order === g.order)?.message ?? g.key,
  }));
writeFileSync(join(out, 'emoji.json'), JSON.stringify({ groups, emojis }));

// ---------------------------------------------------------------- Material Design Icons
const mdiDir = dirname(require.resolve('@mdi/svg/package.json'));
const meta = JSON.parse(readFileSync(join(mdiDir, 'meta.json'), 'utf8'));
const files = new Set(readdirSync(join(mdiDir, 'svg')));
const icons = meta
  .filter((m) => !m.deprecated && files.has(`${m.name}.svg`))
  .map((m) => {
    const svg = readFileSync(join(mdiDir, 'svg', `${m.name}.svg`), 'utf8');
    const path = svg.match(/ d="([^"]+)"/)?.[1] ?? '';
    const search = [m.name.replace(/-/g, ' '), ...m.aliases.map((a) => a.replace(/-/g, ' '))]
      .concat(m.tags)
      .join(' ')
      .toLowerCase();
    return [m.name, path, search];
  })
  .filter((i) => i[1]);
writeFileSync(join(out, 'mdi.json'), JSON.stringify(icons));

// Lizenztexte der Quellen mitliefern (Apache 2.0 bzw. MIT)
copyFileSync(join(mdiDir, 'LICENSE'), join(out, 'LICENSE-mdi.txt'));
const emojiLicense = join(dirname(require.resolve('emojibase-data/package.json')), 'LICENSE');
if (existsSync(emojiLicense)) copyFileSync(emojiLicense, join(out, 'LICENSE-emojibase.txt'));

console.log(`icon-data: ${emojis.length} Emojis, ${icons.length} Icons`);
