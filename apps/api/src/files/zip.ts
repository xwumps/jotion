import { posix } from 'node:path';
import type { File } from '@jotion/db';
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import type { FilesService } from './files.service';

/** Name, den Windows, macOS und Obsidians Links vertragen */
export const safeName = (s: string) =>
  s
    .replace(/[\\/:*?"<>|#^[\]]|\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .slice(0, 80)
    .replace(/[. ]+$/, '');

/** Eindeutige, sichere Dateinamen für ein ZIP, nach Datei-ID */
export function zipNames(files: File[], english: boolean): Map<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const f of files) {
    const ext = posix.extname(f.originalName ?? '') || `.${f.storageKey.split('.').at(-1)}`;
    const stem =
      safeName(posix.basename(f.originalName ?? '', posix.extname(f.originalName ?? ''))) ||
      (english ? 'File' : 'Datei');
    let name = `${stem}${ext}`;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem} (${i})${ext}`;
    used.add(name.toLowerCase());
    names.set(f.id, name);
  }
  return names;
}

/** ZIP stückweise erzeugen: Dateien laufen durch, ohne im Speicher zu liegen */
export async function* zipFiles(
  texts: Map<string, string>,
  media: File[],
  pathOf: (f: File) => string,
  files: FilesService,
  onMissing: (message: string) => void,
): AsyncGenerator<Buffer> {
  const ready: Buffer[] = [];
  const zip = new Zip((err, chunk) => {
    if (err) throw err;
    ready.push(Buffer.from(chunk));
  });
  for (const [path, text] of texts) {
    const entry = new ZipDeflate(path, { level: 6 });
    zip.add(entry);
    entry.push(strToU8(text), true);
    yield* ready.splice(0);
  }
  for (const f of media) {
    let source;
    try {
      source = await files.storage.get(f.storageKey);
    } catch (err) {
      onMissing(`Datei ${f.id} fehlt im Speicher: ${(err as Error).message}`);
      continue;
    }
    const entry = new ZipPassThrough(pathOf(f));
    zip.add(entry);
    for await (const chunk of source) {
      entry.push(new Uint8Array(chunk as Buffer));
      yield* ready.splice(0);
    }
    entry.push(new Uint8Array(0), true);
    yield* ready.splice(0);
  }
  zip.end();
  yield* ready.splice(0);
}
