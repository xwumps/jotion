import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Hocuspocus, type Document } from '@hocuspocus/server';
import {
  appendPmContent,
  appendSubpageBlock,
  appendTextParagraphs,
  removeSubpageBlocks,
  type PmNode,
} from '@jotion/editor/projection';
import { replaceBoard } from '@jotion/editor/board';
import { DOC_FRAGMENT, pageDocName, pageIdFromDocName } from '@jotion/editor';
import * as Y from 'yjs';
import type { ServerEnv } from '@jotion/shared/env';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { GUEST_COOKIE, SESSION_COOKIE, SessionService } from '../auth/session.service';
import { SERVER_ENV } from '../config/config.module';
import { atLeast, PermissionService } from '../permissions/permission.service';
import { DocStore } from './doc-store';
import { extractDocumentUpdate } from './sync-message';

export const COLLAB_PATH = '/collab';
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;

interface CollabContext {
  userId?: string;
  pageId?: string;
  system?: boolean;
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

/**
 * Echtzeit-Bearbeitung (Yjs über Hocuspocus) im API-Prozess.
 * Garantie gegen Datenverlust: Jedes Update wird in beforeHandleMessage gespeichert,
 * bevor Hocuspocus es anwendet und dem Client als gespeichert bestätigt.
 */
@Injectable()
export class CollabService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Collab');
  readonly hocuspocus: Hocuspocus;
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  private readonly allowedOrigins: Set<string>;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly sessions: SessionService,
    private readonly perms: PermissionService,
    private readonly store: DocStore,
    @Inject(SERVER_ENV) env: ServerEnv,
  ) {
    this.allowedOrigins = new Set(
      [env.JOTION_PUBLIC_URL, ...env.JOTION_ALLOWED_ORIGINS].map((o) => new URL(o).origin),
    );
    this.hocuspocus = new Hocuspocus({
      name: 'jotion',
      quiet: true,
      debounce: 2000,
      maxDebounce: 10_000,
      timeout: 30_000,
      onConnect: async ({ documentName, requestHeaders, connectionConfig }) => {
        const pageId = pageIdFromDocName(documentName);
        const user = await this.sessions.fromCookies({
          [SESSION_COOKIE]: readCookie(requestHeaders.cookie, SESSION_COOKIE) ?? undefined,
          [GUEST_COOKIE]: readCookie(requestHeaders.cookie, GUEST_COOKIE) ?? undefined,
        });
        if (!pageId || !user) throw new Error('unauthorized');
        const { page, level } = await this.perms.requirePage(user.id, pageId, {
          includeTrashed: true,
        });
        const locked = Boolean((page.settings as { locked?: boolean } | null)?.locked);
        // Phase 10: ansehen und kommentieren öffnen den Editor schreibgeschützt
        connectionConfig.readOnly = Boolean(page.deletedAt) || locked || !atLeast(level, 'edit');
        return { userId: user.id, pageId } satisfies CollabContext;
      },
      // Token wird nicht benötigt (Cookie-Session), Hook muss aber existieren
      onAuthenticate: async () => ({}),
      beforeHandleMessage: async ({ update, connection, context }) => {
        const ctx = context as CollabContext;
        if (!ctx.pageId || connection.readOnly) return;
        const docUpdate = extractDocumentUpdate(update);
        if (docUpdate) await this.store.append(ctx.pageId, docUpdate, ctx.userId ?? null);
      },
      onLoadDocument: async ({ documentName, document }) => {
        const pageId = pageIdFromDocName(documentName);
        if (!pageId) throw new Error('unknown document');
        const res = await this.store.loadInto(pageId, document);
        if (res.skipped)
          this.logger.warn(`${res.skipped} unlesbare Einträge in ${documentName} übersprungen`);
        return document;
      },
      onStoreDocument: async ({ documentName, document, context }) => {
        const pageId = pageIdFromDocName(documentName);
        if (!pageId) return;
        const ctx = context as CollabContext;
        await this.store.compact(pageId, document, ctx.system ? null : (ctx.userId ?? null));
      },
    });
  }

  onApplicationBootstrap(): void {
    const server = this.adapterHost.httpAdapter.getHttpServer();
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) =>
      this.handleUpgrade(req, socket, head),
    );
  }

  async onModuleDestroy(): Promise<void> {
    // Updates sind bereits gespeichert (beforeHandleMessage); Clients verbinden sich neu
    for (const client of this.wss.clients) client.terminate();
    this.wss.close();
  }

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== COLLAB_PATH) {
      socket.destroy();
      return;
    }
    // Schutz gegen Cross-Site-WebSocket-Hijacking: Browser senden immer Origin
    const origin = req.headers.origin;
    if (origin && !this.allowedOrigins.has(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.hocuspocus.handleConnection(ws, req));
  }

  /**
   * Verbindungen neu prüfen lassen (Rechte, Papierkorb, Sperre).
   * Schließt bewusst den WebSocket selbst: Hocuspocus' closeConnections() beendet nur das
   * Dokument, der Client verbindet sich danach nicht neu und würde unbemerkt nicht mehr speichern.
   * Nach dem Schließen verbindet sich der Provider automatisch neu und durchläuft onConnect.
   */
  revalidate(pageId?: string): void {
    const name = pageId ? pageDocName(pageId) : undefined;
    this.hocuspocus.documents.forEach((doc) => {
      if (name && doc.name !== name) return;
      for (const conn of doc.getConnections()) conn.webSocket.close(1012, 'revalidate');
    });
  }

  /**
   * Phase 10: Ersetzt den Inhalt einer Seite durch den eines anderen Dokuments (Version
   * wiederherstellen). Als normale Änderung, damit offene Editoren sie live übernehmen und die
   * Historie erhalten bleibt. Fehler werden weitergegeben.
   */
  async replaceContent(pageId: string, source: Y.Doc): Promise<void> {
    const conn = await this.hocuspocus.openDirectConnection(pageDocName(pageId), {
      system: true,
    } satisfies CollabContext);
    try {
      await conn.transact((doc) => {
        const frag = doc.getXmlFragment(DOC_FRAGMENT);
        if (frag.length) frag.delete(0, frag.length);
        const items = source
          .getXmlFragment(DOC_FRAGMENT)
          .toArray()
          .filter(
            (c): c is Y.XmlElement | Y.XmlText =>
              c instanceof Y.XmlElement || c instanceof Y.XmlText,
          )
          .map((c) => c.clone());
        frag.insert(0, items);
        replaceBoard(doc, source);
      });
    } finally {
      await conn.disconnect();
    }
  }

  /**
   * 1.3.9: Setzt den Haken eines To-dos (Block-ID) als normale Änderung des Nutzers, damit
   * offene Editoren sie live übernehmen. Für die Stufe "interagieren", deren Editor
   * schreibgeschützt bleibt. Liefert false, wenn es das To-do nicht gibt.
   */
  async setTaskChecked(
    pageId: string,
    blockId: string,
    checked: boolean,
    userId: string,
  ): Promise<boolean> {
    return this.withTask(pageId, blockId, userId, (el) => {
      if (Boolean(el.getAttribute('checked')) === checked) return;
      el.setAttribute('checked', checked as unknown as string);
      // 1.3.9: Wer abgehakt hat (für geteilte Listen)
      if (checked) el.setAttribute('checkedBy', userId);
      else el.removeAttribute('checkedBy');
    });
  }

  /** Verschiebt die Datumserwähnung eines To-dos; false, wenn es sie (so) nicht mehr gibt */
  async setTaskDate(
    pageId: string,
    blockId: string,
    from: string,
    to: string,
    userId: string,
  ): Promise<boolean> {
    let moved = false;
    await this.withTask(pageId, blockId, userId, (el) => {
      const mention = el
        .createTreeWalker(
          (n) =>
            n instanceof Y.XmlElement &&
            n.nodeName === 'mention' &&
            n.getAttribute('date') === from,
        )
        .next().value as Y.XmlElement | undefined;
      if (!mention) return;
      mention.setAttribute('date', to);
      moved = true;
    });
    return moved;
  }

  /** Änderung an einem To-do als normale Änderung des Nutzers; false, wenn es das To-do nicht gibt */
  private async withTask(
    pageId: string,
    blockId: string,
    userId: string,
    change: (el: Y.XmlElement) => void,
  ): Promise<boolean> {
    const conn = await this.hocuspocus.openDirectConnection(pageDocName(pageId), {
      userId,
      pageId,
    } satisfies CollabContext);
    let found = false;
    try {
      await conn.transact((doc) => {
        const el = doc
          .getXmlFragment(DOC_FRAGMENT)
          .createTreeWalker(
            (n) =>
              n instanceof Y.XmlElement &&
              n.nodeName === 'taskItem' &&
              n.getAttribute('id') === blockId,
          )
          .next().value as Y.XmlElement | undefined;
        if (!el) return;
        found = true;
        change(el);
      });
    } finally {
      await conn.disconnect();
    }
    return found;
  }

  /**
   * Inhalt im Namen eines Nutzers ändern (Markdown über API und KI-Programme). Läuft auf demselben
   * Dokument wie offene Editoren: Sie übernehmen die Änderung live, gleichzeitige Eingaben bleiben.
   * Lesen und Ändern in fn ist ein Schritt (fn ist synchron). Kehrt erst zurück, wenn gespeichert ist.
   */
  async edit<T>(
    pageId: string,
    userId: string,
    fn: (doc: Y.Doc) => T,
    opts: { forceSnapshot?: boolean } = {},
  ): Promise<T> {
    const conn = await this.hocuspocus.openDirectConnection(pageDocName(pageId), {
      userId,
      pageId,
    } satisfies CollabContext);
    try {
      if (conn.document) await this.store.snapshotBefore(pageId, conn.document, opts.forceSnapshot);
      let result!: T;
      await conn.transact((doc) => {
        result = fn(doc);
      });
      return result;
    } finally {
      await conn.disconnect();
    }
  }

  /** Hängt Blöcke als Änderung des Nutzers ans Ende der Seite. Fehler werden weitergegeben. */
  async appendBlocks(pageId: string, nodes: PmNode[], userId: string): Promise<void> {
    await this.edit(pageId, userId, (doc) => appendPmContent(doc, nodes, randomUUID));
  }

  /** Serverseitige Änderung am Dokument einer Seite (z. B. Unterseiten-Block). Fehler werden nur protokolliert. */
  private async withDocument(pageId: string, fn: (doc: Document) => void): Promise<void> {
    try {
      const conn = await this.hocuspocus.openDirectConnection(pageDocName(pageId), {
        system: true,
      } satisfies CollabContext);
      try {
        await conn.transact(fn);
      } finally {
        await conn.disconnect();
      }
    } catch (err) {
      this.logger.error(
        `Dokument ${pageId} konnte nicht aktualisiert werden: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  addSubpageBlock(parentId: string, childId: string): Promise<void> {
    return this.withDocument(
      parentId,
      (doc) => void appendSubpageBlock(doc, childId, randomUUID()),
    );
  }

  /** Text als Absätze ans Ende einer Seite hängen (z. B. ein geteilter Link) */
  addText(pageId: string, text: string): Promise<void> {
    return this.withDocument(pageId, (doc) => void appendTextParagraphs(doc, text, randomUUID));
  }

  removeSubpageBlock(parentId: string, childId: string): Promise<void> {
    return this.withDocument(parentId, (doc) => void removeSubpageBlocks(doc, childId));
  }
}
