# KI-Gedächtnis

Jotion kann Wissensspeicher und Gedächtnis für KI-Programme sein. Claude Code, Claude Desktop und andere Programme mit MCP (Model Context Protocol) suchen und lesen darin, schreiben Seiten und Datenbankzeilen und merken sich Dinge über einzelne Gespräche hinweg.

Zu finden unter **Werkzeuge → KI-Gedächtnis**.

## Verbinden

1. Programm wählen (Claude Code, Claude Desktop oder Andere).
2. **Lesen und schreiben** oder **Nur lesen** wählen, dann **Zugang anlegen**.
3. Die fertige Einrichtung kopieren. Das Token darin wird nur dieses eine Mal angezeigt.

**Claude Code** (im Terminal):

```bash
claude mcp add --transport http --scope user jotion https://jotion.example.com/api/mcp \
  --header "Authorization: Bearer jtn_…"
```

**Claude Desktop**: Einstellungen → Entwickler → Konfiguration bearbeiten, die angezeigten Zeilen eintragen, Claude neu starten. Das läuft über das Hilfsprogramm `mcp-remote` und braucht Node.js auf dem Computer.

**Andere Programme** (zum Beispiel Cursor): Adresse `https://jotion.example.com/api/mcp`, Übertragung "HTTP" (Streamable HTTP), Header `Authorization: Bearer jtn_…`.

Jotion muss von dort erreichbar sein, wo das Programm läuft. Auf dem eigenen Computer reicht das Heimnetz.

## Was ein Programm kann

- Seiten suchen, lesen, anlegen, ergänzen, gezielt ändern, umbenennen und verschieben
- Datenbanken abfragen, Zeilen anlegen und ändern
- sich etwas merken, sich erinnern und Gemerktes wieder vergessen

Du siehst Änderungen sofort, auch auf Seiten, die du gerade offen hast. Endgültig löschen kann ein Programm nichts, höchstens in den Papierkorb legen.

## Das Gedächtnis

Beim ersten Merken entsteht die private Seite **KI-Gedächtnis** mit einer Unterseite je Thema. Jeder Eintrag ist ein Stichpunkt mit Datum. Es sind normale Seiten:

- Du kannst alles lesen, ändern, ergänzen und löschen. Von Hand geschriebene Stichpunkte zählen mit.
- Was du auf die Seite KI-Gedächtnis selbst schreibst, liest ein Programm jedes Mal mit, zum Beispiel wie es mit dir reden soll.
- Umbenennen und verschieben ist kein Problem. Legst du die Seite in den Papierkorb, fängt das Gedächtnis neu an.
- Vergessene Einträge stehen noch in der Historie der Seite, bis sie dort abläuft.

Gutes Zusammenspiel: Sag dem Programm einmal "Merk dir in Jotion, dass …" oder "Schau in Jotion nach, was du über mein Projekt weißt".

## Sicherheit

- Ein Token handelt mit **deinen** Rechten: Das Programm sieht alles, was du siehst. Gelesene Inhalte gehen an den Anbieter des KI-Programms.
- Im Zweifel **Nur lesen** nehmen. Dann bekommt das Programm die schreibenden Werkzeuge gar nicht erst.
- Je Programm ein eigener Zugang. Unter **Zugänge** steht, wann er zuletzt benutzt wurde, und dort trennst du ihn sofort.
- Texte aus fremden Quellen (importierte Seiten, geteilte Seiten anderer) können versteckte Anweisungen an ein KI-Programm enthalten. Lass es nicht unbeaufsichtigt damit arbeiten und schau dir größere Änderungen an. Frühere Stände stehen in der Historie jeder Seite.
- Keine Passwörter merken lassen. Das Gedächtnis ist eine normale Seite, kein Tresor.

## Wenn es nicht klappt

| Meldung                 | Ursache                                           |
| ----------------------- | ------------------------------------------------- |
| 401                     | Token falsch, abgelaufen oder widerrufen          |
| 403                     | Token darf nur lesen, oder die Seite ist gesperrt |
| 404 statt einer Antwort | Adresse prüfen, sie endet auf `/api/mcp`          |
| 429                     | mehr als 600 Anfragen in einer Minute             |

Für eigene Skripte gibt es die [REST-API](REST-API), dort auch Seiten als Markdown.
