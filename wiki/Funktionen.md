# Funktionen

Ein Überblick. Die Detailseiten erklären, wie alles benutzt wird.

## Arbeitsbereiche und Konten

- Ersteinrichtung im Browser, Registrierung mit Freischaltung durch Admins und eigenem Workspace je Konto, mehrere Workspaces mit Umschalter, Workspaces löschen mit 30 Tagen Papierkorb, Einladungslinks mit Rolle, Ablauf und Nutzungszahl, Einladungslinks für den Server ohne Workspace-Beitritt, Konten löschen (durch Admins oder selbst).
- Seiten privat (nur für dich) oder im Bereich Geteilt (alle Mitglieder), Favoriten, zuletzt besucht, Archiv und Papierkorb (Wiederherstellen, automatisch gelöscht nach 30 Tagen).
- Oberfläche auf Deutsch und Englisch, helles und dunkles Erscheinungsbild, mobile Ansicht mit ausklappbarer Seitenleiste und Touch-Bedienung (siehe unten), als Web-App auf den Startbildschirm legbar.

## Auf dem Handy und Tablet

Ohne Maus gibt es kein Drüberfahren. Deshalb gilt auf Touch-Geräten:

- Knöpfe, die am PC erst beim Drüberfahren erscheinen (⋯, +, Öffnen, Kommentar-Aktionen), sind immer sichtbar und haben größere Tippflächen.
- **Langes Drücken** auf eine Seite in der Seitenleiste öffnet ihr Menü (Favorit, Link kopieren, Archiv, Papierkorb). Kurzes Antippen öffnet die Seite, der Pfeil davor klappt Unterseiten auf.
- Im Editor steht der Blockgriff links am Block mit dem Cursor. Antippen öffnet das Blockmenü (Löschen, Duplizieren, Umwandeln, Farbe), "+" fügt darunter einen Block ein.
- Karten in Board und Kalender kurz halten, dann ziehen. Normales Wischen scrollt.
- Seiten in der Seitenleiste lassen sich auf Touch-Geräten nicht per Ziehen umsortieren.

**Als App auf dem Home-Bildschirm:** Jotion lässt sich wie eine App installieren und öffnet sich dann ohne Browserleiste.

- iPhone und iPad (Safari): Teilen → "Zum Home-Bildschirm" → "Als Web-App öffnen" eingeschaltet lassen.
- Android (Chrome): Menü ⋮ → "Zum Startbildschirm hinzufügen" bzw. "App installieren".

Auf iPhone und iPad hat die Home-Bildschirm-App eigene Cookies. Du meldest dich dort einmal neu an, auch wenn du in Safari schon angemeldet bist.

## [Seiten und Editor](Seiten-und-Editor)

- Block-Editor mit Echtzeit-Bearbeitung durch mehrere Personen und Live-Cursorn, Slash-Menü, Markdown-Kürzel, Ziehen von Blöcken.
- **Präsentieren**: jede Seite als Folien zeigen, mit Notizfenster. **Suchen und Ersetzen** auf der Seite (Strg+H).
- Text, Überschriften, Listen, To-dos, Toggles, Zitate, Callouts, Code, Tabellen, Spalten, Inhaltsverzeichnis, mathematische Formeln, Bilder, Videos, Audio, Dateien, PDFs, Lesezeichen und Einbettungen (YouTube, Figma, Google Maps und andere).
- Extra-Blöcke: Reiter, Countdown, Fortschritt (auch live aus den To-dos), Quiz und Sprachnotizen.
- Erwähnungen von Personen, Seiten und Daten, Synced Blocks, Volltextsuche (Strg+K), Druck als PDF.

## [Datenbanken](Datenbanken)

- Tabellen mit 22 Property-Typen, ganzseitig oder eingebettet, verknüpfte Ansichten derselben Daten.
- Ansichten Tabelle, Board (Kanban mit Swimlanes), Liste, Galerie, Kalender, Zeitleiste und Diagramm.
- Filter mit UND/ODER-Gruppen, Sortierung, Gruppierung, Spaltenberechnungen.
- Relationen, Rollups und Formeln (kompatibel zu Notion Formulas 2.0).
- Diagramme und ein Dashboard mit Widgets auf der Startseite.
- Geräte aus Home Assistant sehen und bedienen, nach Räumen, mit Karte für die Startseite und Szenen zum Fokus-Timer.

## [Vorlagen und Automatisierungen](Vorlagen-und-Automatisierungen)

- Vorlagen-Galerie mit 59 fertigen Vorlagen in den Bereichen Produktivität, Management, Arbeit, Schule, Organisation, Privat und Wissen (mit Suche) und eigenen Vorlagen.
- Zeilen-Vorlagen, auch wiederkehrend (täglich, wöchentlich, monatlich).
- Automatisierungen mit Auslösern, Bedingungen und Aktionen, Buttons in Seiten und Tabellen, signierte Webhooks.

## [Zusammenarbeit](Zusammenarbeit)

- Zugriffsstufen je Person und Seite (volle Rechte, bearbeiten, kommentieren, ansehen, kein Zugriff), vererbt an Unterseiten.
- Freigabelinks für Gäste ohne Konto (ansehen, kommentieren oder bearbeiten, mit Ablaufdatum und Gästeliste).
- Kommentare mit Erwähnungen, Posteingang, Versionsverlauf mit Vergleich und Wiederherstellen.

## [Apps](Apps)

Karteikarten und Lernplan ([Lernen](Lernen)), Fokus-Timer, Kontakte mit Geburtstagen und weitere Funktionen in einem eigenen Menü, bei Bedarf an die Seitenleiste geheftet. Befehle über Strg+K.

**Training**: Trainingspläne mit eingebauten und eigenen Übungen, Trainingsmodus fürs Handy mit Pausen-Timer, freie Einträge für Laufen, Radfahren und Schwimmen, Wochenziel mit Serie, Verlauf je Übung und Rekorde.

## [Integrationen](Integrationen)

Kalender, Aufgaben, Mails, Dateien und Nachrichten aus iCal, CalDAV, IServ, Apple iCloud, Nextcloud, WebDAV, Google, Microsoft 365, Dropbox und Telegram als Datenbankzeilen, mit automatischer Synchronisierung.

## [Import und Export](Import-und-Export)

Import von Markdown, Text, CSV und Notion-Export. Export als Markdown, HTML und CSV.

## [REST-API](REST-API)

Persönliche API-Tokens (nur lesen oder lesen und schreiben) für Skripte und andere Programme.

## Betrieb

Docker Compose, fertige Images für x86 und ARM, tägliche verschlüsselte [Sicherungen](Sicherungen), [Updates](Updates) mit einem Befehl, [Admin-Bereich](Admin-Bereich) mit Prometheus-Metriken. Keine Telemetrie, Schriften lokal, kein CDN.
