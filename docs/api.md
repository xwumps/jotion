# REST-API

Jotion hat eine JSON-API unter `<JOTION_PUBLIC_URL>/api`. Die Oberfläche benutzt dieselbe API.
Für Skripte und andere Programme gibt es persönliche API-Tokens (Phase 12).

## Anmeldung mit API-Token

1. In Jotion: Einstellungen → Konto → API-Tokens → Token erstellen.
2. Das Token (beginnt mit `jtn_`) wird nur einmal angezeigt. Es wie ein Passwort aufbewahren.
3. Bei jeder Anfrage mitsenden:

```bash
curl -H "Authorization: Bearer jtn_…" https://jotion.example.de/api/auth/me
```

Regeln:

- Ein Token handelt mit den Rechten seines Kontos (Workspaces, Freigaben, Zugriffsstufen).
- **Nur lesen**: `GET`-Anfragen und die Abfragen von Datenbanken, die einen Filter per `POST`
  mitschicken (`/query`, `/calculate`, `/chart`, `/groups`). Alles andere wird mit 403 abgelehnt.
- **Lesen und schreiben**: alle Anfragen, die das Konto auch in der Oberfläche darf.
- Nie mit Token: Konto und Anmeldung (`/api/auth/*`, außer `GET /api/auth/me`), Token-Verwaltung
  (`/api/me/tokens`), Admin-Bereich (`/api/admin/*`) und die Anmeldung bei Integrationen.
- Höchstens 600 Anfragen je Minute und Token (danach Status 429).
- Abgelaufene oder widerrufene Tokens und Tokens deaktivierter Konten liefern 401.
- Gespeichert wird nur ein SHA-256-Hash. Ein verlorenes Token lässt sich nicht wiederherstellen,
  nur widerrufen und neu anlegen.

## Antworten und Fehler

Antworten sind JSON. Fehler haben die Form `{"error": {"code": "<code>", "message": "<Text>"}}`
(bei ungültigen Eingaben zusätzlich `details`) mit diesen Statuscodes:

| Status | Code | Bedeutung |
|---|---|---|
| 400 | `bad_request` | Anfrage nicht ausführbar |
| 401 | `unauthenticated` | nicht angemeldet, Token ungültig |
| 403 | `forbidden` | angemeldet, aber nicht erlaubt (z. B. lesendes Token, Stufe "ansehen") |
| 404 | `not_found` | nicht vorhanden oder kein Lesezugriff (Existenz wird nicht verraten) |
| 409 | `conflict` | Zustand passt nicht (z. B. Seite im Papierkorb) |
| 422 | `validation_failed` | Eingabe ungültig (`details` nennt die Felder) |
| 429 | `rate_limited` | zu viele Anfragen |

IDs sind UUIDs. Zeitpunkte sind ISO 8601 in UTC.

## Wichtige Endpunkte

### Konto und Workspaces

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/auth/me` | eigenes Konto und Workspaces |
| GET | `/api/workspaces/{ws}/sidebar` | Seitenbaum (Team, privat, mit mir geteilt) |
| GET | `/api/workspaces/{ws}/search?q=` | Schnellsuche über Titel |
| GET | `/api/workspaces/{ws}/search/content?q=` | Volltextsuche |
| GET | `/api/workspaces/{ws}/members` | Mitglieder |

### Seiten

| Methode | Pfad | Zweck |
|---|---|---|
| POST | `/api/workspaces/{ws}/pages` | Seite anlegen (`title`, `scope` `TEAM`/`PRIVATE`, `parentId`) |
| GET | `/api/pages/{id}` | Seite mit Rechten und Pfad |
| PATCH | `/api/pages/{id}` | Titel, Symbol, Titelbild, Einstellungen |
| GET | `/api/pages/{id}/children` | Unterseiten |
| GET | `/api/pages/{id}/content` | Inhalt als ProseMirror-JSON |
| GET | `/api/pages/{id}/export?format=markdown\|html` | Export (Phase 12) |
| GET | `/api/pages/{id}/markdown` | Inhalt als Markdown (JSON; mit `Accept: text/markdown` nur der Text) |
| POST | `/api/pages/{id}/markdown` | Markdown am Ende anhängen (`markdown`) |
| PATCH | `/api/pages/{id}/markdown` | Text ersetzen (`oldText`, `newText`) |
| POST | `/api/pages/{id}/move` | verschieben |
| DELETE | `/api/pages/{id}` | in den Papierkorb |
| GET | `/api/pages/{id}/comments` | Kommentare |
| POST | `/api/pages/{id}/comments` | kommentieren (`body`, optional `blockId`, `threadId`) |
| PUT | `/api/pages/{id}/tasks/{blockId}` | To-do abhaken (`checked`), ab Stufe interagieren |
| GET | `/api/pages/{id}/history` | Versionen |

**Markdown schreiben:** Änderungen gehen über denselben Weg wie der Editor. Sie erscheinen in offenen
Fenstern sofort und überschreiben keine gleichzeitigen Eingaben. `oldText` muss genau einmal im
Markdown der Seite vorkommen, wie `GET` es liefert (sonst 422 `not_found` oder 409 `ambiguous`);
alles darum herum bleibt unverändert, ein leerer `newText` löscht. `[[Seitentitel]]` und Links auf
Seiten (`/w/<ws>/p/<id>`) werden zu Seiten-Erwähnungen mit Rückverweis, wenn der Titel eindeutig ist.
Gesperrte Seiten liefern 403, Datenbanken 400.

### Datenbanken

| Methode | Pfad | Zweck |
|---|---|---|
| POST | `/api/workspaces/{ws}/databases` | Datenbank anlegen |
| GET | `/api/databases/{id}` | Schema, Properties, Ansichten |
| POST | `/api/databases/{id}/query` | Zeilen abfragen (`filter`, `sorts`, `limit`, `cursor`) |
| POST | `/api/databases/{id}/rows` | Zeile anlegen (`title`, `values` je Property-ID) |
| GET | `/api/databases/{id}/rows/{rowId}` | Zeile |
| PATCH | `/api/databases/{id}/rows/{rowId}/properties` | Werte ändern (`values`) |
| POST | `/api/databases/{id}/rows/trash` | Zeilen in den Papierkorb (`rowIds`) |
| GET | `/api/databases/{id}/export.csv` | Export als CSV (Phase 12) |

### Import (Phase 12)

| Methode | Pfad | Zweck |
|---|---|---|
| POST | `/api/workspaces/{ws}/import` | Datei hochladen (multipart, Feld `file`): `.md`, `.csv` oder `.zip` (Notion-Export oder Markdown-Ordner); Formularfelder `scope`, `parentId` |

## Beispiele

Zeile in eine Datenbank schreiben (Token mit Schreibrecht):

```bash
curl -X POST https://jotion.example.de/api/databases/<db-id>/rows \
  -H "Authorization: Bearer $JOTION_TOKEN" -H "Content-Type: application/json" \
  -d '{"title": "Milch kaufen"}'
```

Alle Zeilen lesen:

```bash
curl -X POST https://jotion.example.de/api/databases/<db-id>/query \
  -H "Authorization: Bearer $JOTION_TOKEN" -H "Content-Type: application/json" -d '{}'
```

Seite als Markdown sichern:

```bash
curl -H "Authorization: Bearer $JOTION_TOKEN" \
  "https://jotion.example.de/api/pages/<id>/export?format=markdown" -o seite.zip
```

## KI-Programme (MCP)

`POST /api/mcp` ist ein Server für das Model Context Protocol (Streamable HTTP, zustandslos, eine
Antwort je Anfrage; `GET` und `DELETE` liefern 405). Angemeldet wird mit einem API-Token im Header
`Authorization: Bearer jtn_…`, Cookies gelten hier nicht. Lesende Tokens sehen nur lesende Werkzeuge.

| Bereich | Werkzeuge |
|---|---|
| Finden und lesen | `list_workspaces`, `search`, `list_pages`, `get_page` |
| Seiten schreiben | `create_page`, `append_to_page`, `replace_in_page`, `update_page`, `trash_page` |
| Datenbanken | `list_databases`, `get_database_schema`, `query_database`, `create_database_row`, `update_database_row` |
| Gedächtnis | `recall`, `remember`, `forget` |

Datenbanken werden über Spalten- und Optionsnamen angesprochen, nicht über IDs. Fehler eines
Werkzeugs kommen als Ergebnis mit `isError` und einer Meldung, die sagt, was erlaubt wäre. Endgültig
löschen kann kein Werkzeug. Einrichtung und Sicherheitshinweise: `wiki/KI-Gedaechtnis.md`.

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/workspaces/{ws}/ai-memory` | Seite "KI-Gedächtnis" und Themen (`pageId` null, solange es sie nicht gibt) |
| POST | `/api/workspaces/{ws}/ai-memory` | Seite anlegen, falls sie fehlt |

### Anmeldung über OAuth 2.1

Programme ohne Token-Eingabe (claude.ai) finden den Weg über den Header `WWW-Authenticate` der
401-Antwort. Abschaltbar mit `JOTION_MCP_OAUTH=false`.

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/.well-known/oauth-protected-resource[/api/mcp]` | Beschreibung des Endpunkts (RFC 9728) |
| GET | `/.well-known/oauth-authorization-server` | Beschreibung der Anmeldung (RFC 8414) |
| POST | `/api/oauth/register` | Programm registrieren (RFC 7591), nur öffentliche Clients, `redirect_uris` mit https oder localhost |
| GET | `/oauth/authorize` | Zustimmungsseite (Code mit PKCE `S256`) |
| POST | `/api/oauth/token` | `authorization_code` und `refresh_token` |
| POST | `/api/oauth/revoke` | Zugang beenden (RFC 7009) |

Codes gelten 60 Sekunden und einmal, Zugriffs-Tokens eine Stunde und nur für `/api/mcp`,
Refresh-Tokens 90 Tage und wechseln bei jeder Benutzung. Taucht ein schon benutztes wieder auf, endet
der Zugang. Umfang: `read` oder `read write`, entscheidet der Nutzer auf der Zustimmungsseite.
