import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { MAX_IMAGE_UPLOAD_BYTES, type FileDto, type UploadedFileDto } from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import type { File } from '@jotion/db';
import sharp, { type FormatEnum, type Metadata } from 'sharp';
import type { Readable } from 'node:stream';
import { SERVER_ENV } from '../config/config.module';
import { AppError, forbidden, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { readFile } from 'node:fs/promises';
import { LocalStorageDriver } from './storage';
import { looksLikeRasterImage, sniff } from './sniff';

const IMAGE_FORMATS: Partial<Record<keyof FormatEnum, { mime: string; ext: string }>> = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' },
  gif: { mime: 'image/gif', ext: 'gif' },
};
const MAX_PIXELS = 40_000_000;
/** Kantenlänge der Vorschaubilder in der App "Dateien" */
const THUMB_SIZE = 480;

/** Ziel in der privaten Ablage (App "Dateien"); ohne Angabe gehört die Datei nur zu einer Seite */
export interface ShelfTarget {
  shelfUserId: string;
  folderId: string | null;
}

@Injectable()
export class FilesService {
  readonly storage: LocalStorageDriver;
  readonly maxUploadBytes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.storage = new LocalStorageDriver(env.JOTION_FILES_DIR);
    this.maxUploadBytes = env.JOTION_MAX_UPLOAD_MB * 1024 * 1024;
  }

  /**
   * Bild-Upload: Format wird am Inhalt erkannt (nicht an Endung oder Content-Type),
   * dann neu kodiert. Das entfernt Metadaten (EXIF, GPS) und eingebettete Fremddaten.
   */
  async uploadImage(
    user: AuthUser,
    workspaceId: string,
    data: Buffer,
    originalName?: string,
    shelf?: ShelfTarget,
  ): Promise<FileDto> {
    await this.requireUploader(user, workspaceId);
    if (data.length > MAX_IMAGE_UPLOAD_BYTES)
      throw new AppError('payload_too_large', 'Bild ist größer als 10 MB');

    let meta: Metadata;
    try {
      meta = await sharp(data, { limitInputPixels: MAX_PIXELS }).metadata();
    } catch {
      throw new AppError('unsupported_media_type', 'Keine gültige Bilddatei');
    }
    const format = meta.format as keyof FormatEnum | undefined;
    const fmt = format ? IMAGE_FORMATS[format] : undefined;
    if (!fmt || !format)
      throw new AppError('unsupported_media_type', 'Erlaubt sind JPEG, PNG, WebP und GIF');

    const animated = format === 'gif' || format === 'webp';
    const { data: clean, info } = await sharp(data, { limitInputPixels: MAX_PIXELS, animated })
      .rotate() // EXIF-Orientierung anwenden, bevor Metadaten entfallen
      .toFormat(format)
      .toBuffer({ resolveWithObject: true });

    const file = await this.prisma.client.$transaction(async (tx) => {
      const f = await tx.file.create({
        data: {
          workspaceId,
          storageKey: `pending-${crypto.randomUUID()}`,
          mime: fmt.mime,
          size: clean.length,
          sha256: createHash('sha256').update(clean).digest('hex'),
          width: info.width,
          height: info.pageHeight ?? info.height,
          originalName: originalName?.slice(0, 255) ?? null,
          uploadedById: user.id,
          ...shelf,
        },
      });
      const storageKey = `${workspaceId}/${f.id}.${fmt.ext}`;
      await this.storage.put(storageKey, clean);
      return tx.file.update({ where: { id: f.id }, data: { storageKey } });
    });
    return toDto(file);
  }

  /**
   * Allgemeiner Upload (Phase 3): Bilder werden wie bisher neu kodiert, alles andere am Inhalt
   * (Magic Bytes) erkannt. HTML, SVG und unbekannte Formate werden als Binärdatei gespeichert und
   * nur als Download ausgeliefert.
   */
  async uploadAny(
    user: AuthUser,
    workspaceId: string,
    source: Readable,
    originalName?: string,
    shelf?: ShelfTarget,
  ): Promise<UploadedFileDto> {
    await this.requireUploader(user, workspaceId);
    let temp: Awaited<ReturnType<LocalStorageDriver['writeTemp']>>;
    try {
      temp = await this.storage.writeTemp(source, this.maxUploadBytes);
    } catch (err) {
      if (/limit|too large/i.test(String((err as Error)?.message)))
        throw new AppError('payload_too_large', 'Datei ist zu groß');
      throw err;
    }
    if (temp.tooLarge || (source as Readable & { truncated?: boolean }).truncated) {
      await this.storage.discardTemp(temp.tmp);
      throw new AppError(
        'payload_too_large',
        `Datei ist größer als ${Math.round(this.maxUploadBytes / 1024 / 1024)} MB`,
      );
    }
    if (temp.size === 0) {
      await this.storage.discardTemp(temp.tmp);
      throw new AppError('bad_request', 'Leere Datei');
    }
    const name = originalName?.slice(0, 255) ?? null;
    if (looksLikeRasterImage(temp.head) && temp.size <= MAX_IMAGE_UPLOAD_BYTES) {
      const data = await readFile(temp.tmp);
      await this.storage.discardTemp(temp.tmp);
      const img = await this.uploadImage(user, workspaceId, data, originalName, shelf);
      return { ...img, kind: 'image', name };
    }
    const type = sniff(temp.head, originalName);
    try {
      const file = await this.prisma.client.$transaction(async (tx) => {
        const f = await tx.file.create({
          data: {
            workspaceId,
            storageKey: `pending-${crypto.randomUUID()}`,
            mime: type.mime,
            size: temp.size,
            sha256: temp.sha256,
            originalName: name,
            uploadedById: user.id,
            ...shelf,
          },
        });
        const storageKey = `${workspaceId}/${f.id}.${type.ext}`;
        await this.storage.adoptTemp(temp.tmp, storageKey);
        return tx.file.update({ where: { id: f.id }, data: { storageKey } });
      });
      return { ...toDto(file), kind: type.kind, name };
    } catch (err) {
      await this.storage.discardTemp(temp.tmp);
      throw err;
    }
  }

  /** Mitglieder laden hoch; Gäste nur mit einem gültigen Link zum Bearbeiten (1.3.8). */
  private async requireUploader(user: AuthUser, workspaceId: string): Promise<void> {
    const role = await this.perms.requireMember(user.id, workspaceId, { guests: true });
    if (role === 'GUEST' && (await this.perms.guestMaxLevel(user.id, workspaceId)) !== 'edit')
      throw forbidden('Keine Berechtigung zum Hochladen');
  }

  async open(
    user: AuthUser,
    fileId: string,
    range?: { start: number; end: number },
  ): Promise<{ stream: Readable; mime: string; size: number; name: string | null }> {
    const file = await this.requireFile(user, fileId);
    return {
      stream: await this.storage.get(file.storageKey, range),
      mime: file.mime,
      size: file.size,
      name: file.originalName,
    };
  }

  /** Metadaten ohne Inhalt (für Range-Anfragen) */
  async meta(user: AuthUser, fileId: string): Promise<{ size: number; mime: string }> {
    const file = await this.requireFile(user, fileId);
    return { size: file.size, mime: file.mime };
  }

  /** Verkleinertes Bild für Übersichten; wird beim ersten Abruf erzeugt und neben der Datei abgelegt. */
  async thumb(user: AuthUser, fileId: string): Promise<Readable> {
    const file = await this.requireFile(user, fileId);
    if (!file.mime.startsWith('image/')) throw notFound('Vorschau');
    const key = thumbKey(file.storageKey);
    if (!(await this.storage.exists(key))) {
      const chunks: Buffer[] = [];
      for await (const c of await this.storage.get(file.storageKey)) chunks.push(c as Buffer);
      const small = await sharp(Buffer.concat(chunks), { limitInputPixels: MAX_PIXELS })
        .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer();
      await this.storage.put(key, small);
    }
    return this.storage.get(key);
  }

  /** Inhalt und Vorschaubild löschen (die Zeile in der Datenbank ist dann schon weg) */
  async deleteStored(storageKey: string): Promise<void> {
    await this.storage.delete(storageKey);
    await this.storage.delete(thumbKey(storageKey));
  }

  /**
   * Datei, die der Nutzer öffnen darf. Mitglieder und Gäste öffnen Dateien des Workspace (IDs sind
   * nicht zu erraten). Dateien aus einer privaten Ablage öffnen andere nur, wenn sie auf einer Seite
   * liegen, die sie sehen dürfen.
   */
  private async requireFile(user: AuthUser, fileId: string): Promise<File> {
    const file = await this.prisma.client.file.findUnique({ where: { id: fileId } });
    if (!file) throw notFound('Datei');
    await this.perms.requireMember(user.id, file.workspaceId, { guests: true }).catch(() => {
      throw notFound('Datei');
    });
    if (file.shelfUserId && file.shelfUserId !== user.id) {
      const pages = await this.prisma.client.$queryRaw<unknown[]>`
        SELECT 1 FROM jotion_file_pages(${fileId}::uuid) u JOIN pages p ON p.id = u.page_id
         WHERE p.deleted_at IS NULL AND ${PermissionService.visibleSql(user.id)} LIMIT 1`;
      if (!pages.length) throw notFound('Datei');
    }
    return file;
  }
}

const thumbKey = (storageKey: string) => storageKey.replace(/([^/]+)\.[^./]+$/, 'thumbs/$1.webp');

function toDto(f: {
  id: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
}): FileDto {
  return {
    id: f.id,
    mime: f.mime,
    size: f.size,
    width: f.width,
    height: f.height,
    url: `/api/files/${f.id}`,
  };
}
