# Seiten und Editor

## Seiten anlegen und ordnen

- **Neue Seite**: unten in der Seitenleiste auf den Stift, bei "Privat" oder "Geteilt" auf "+" bzw. "Neu hinzufügen", an einer Seite auf "+" (legt darunter an), oder im Editor über `/seite` als Unterseite. Es öffnet sich der Dialog "Neue Seite" mit leerer Seite, Datenbank, bestehenden Datenquellen und Vorlagen.
- **Ordnen**: Seiten in der Seitenleiste per Ziehen davor, dahinter oder hinein schieben.
- **Privat oder Geteilt**: Private Seiten sieht nur ihr Owner (außer sie werden geteilt, siehe [Zusammenarbeit](Zusammenarbeit)), Seiten unter Geteilt alle Mitglieder des Workspace.
- **Aussehen**: Icon (Emoji oder eigenes Bild), Titelbild (Verläufe oder Upload), Schriftart, kleine Schrift, volle Breite.
- **Sperren**: Seitenoptionen (`…` oben rechts) → Sperren schützt vor versehentlichem Bearbeiten. Sperren und Entsperren dürfen nur Personen mit vollen Rechten; gesperrte Seiten (und Seiten, unter denen etwas Gesperrtes liegt) lassen sich nicht in den Papierkorb verschieben.
- **Favoriten** und **Kürzlich verwendet** stehen in der Seitenleiste, der **Papierkorb** (mit dem Reiter **Archiv**) im Profil-Menü (Profil-Knopf oben links). Mit **Strg \\** blendest du die Seitenleiste aus und ein. Gelöschte Seiten samt Unterseiten lassen sich 30 Tage lang wiederherstellen.
- **Duplizieren** (samt Unterseiten und Datenbanken), **in einen anderen Workspace verschieben**, **als Vorlage speichern**, **exportieren** und **drucken** über die Seitenoptionen.

## Schreiben

- `/` öffnet das Blockmenü mit allen Blocktypen, Tippen filtert (zum Beispiel `/überschrift 1`, `/tabelle`, `/datenbank`).
- Markdown-Kürzel: `#`, `##`, `###` für Überschriften, `-` oder `*` für Listen, `1.` für nummerierte Listen, `[]` für To-dos, `>` für Toggles, `"` für Zitate, ` ``` ` für Code, `---` für eine Trennlinie, `$$…$$` für Formeln.
- Text markieren öffnet ein Menü für fett, kursiv, unterstrichen, durchgestrichen, Code, Link, Text- und Hintergrundfarbe sowie Kommentar.
- Der Ziehgriff links neben einem Block verschiebt ihn, sein Menü löscht, dupliziert, wandelt um, färbt oder kopiert einen Link zum Block. "+" fügt darunter einen Block ein.
- Mehrere Blöcke mit der Maus aufziehen markiert sie (Entf, Kopieren, Ausschneiden).
- `@` erwähnt Personen (sie werden benachrichtigt), Seiten oder ein Datum ("heute", "morgen" oder ein eingetipptes Datum).
- `[[` verlinkt eine Seite: Titel tippen und Enter, oder den ganzen Titel mit `]]` schließen. Gibt es die Seite noch nicht, legt der Eintrag "Seite … anlegen" sie an. Mehr dazu unter [Jotion wie Obsidian benutzen](Vault).
- Strg+/ zeigt alle Tastaturkürzel.

## Blocktypen

| Gruppe | Blöcke                                                                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Text   | Absatz, Überschrift 1 bis 3, Aufzählung, nummerierte Liste, To-do, Toggle, Zitat, Callout, Code mit Syntaxhervorhebung, Trennlinie, Formel (KaTeX)                                  |
| Medien | Bild, Video, Audio, Datei, PDF (hochladen, einfügen, hineinziehen oder per Link), Lesezeichen mit Vorschau, Einbettung (YouTube, Vimeo, Figma, Google Maps, Loom, CodePen, Spotify) |
| Aufbau | Tabelle, Spalten (2 bis 5), Inhaltsverzeichnis, Brotkrumen, Unterseite, Link zu Seite, Synced Block                                                                                 |
| Daten  | Datenbank (eingebettet oder ganzseitig), verknüpfte Datenbank, Diagramm, Button                                                                                                     |
| Extras | Reiter, Countdown, Fortschritt, Quiz, Sprachnotiz (siehe unten)                                                                                                                     |

Bilder lassen sich in der Breite ziehen, ausrichten und beschriften.

### Extras

- **Reiter** (`/reiter`): mehrere Inhalte an einer Stelle, zum Beispiel ein Reiter je Fach. In jedem Reiter liegen normale Blöcke. "+" legt einen Reiter an, Doppelklick benennt um, Ziehen mit der Maus sortiert. Am Handy steht alles im Menü neben dem Namen. Welcher Reiter offen ist, gilt nur für dich. Suchen und Ersetzen sowie Links zu einem Block öffnen den passenden Reiter von selbst.
- **Countdown** (`/countdown`): ein Klick auf das Datum öffnet Kalender, Uhrzeit und Farbe. Ohne Uhrzeit zählen ganze Tage, mit Uhrzeit laufen am letzten Tag Stunden, Minuten und Sekunden.
- **Fortschritt** (`/fortschritt`): Balken oder Ring. Von Hand ziehst du den Balken oder nutzt die Pfeiltasten. Mit der Quelle "Aus To-dos" (Regler-Symbol rechts) rechnet der Block live mit, wie viele To-dos der Seite erledigt sind.
- **Quiz** (`/quiz`): Frage, Antworten und eine Erklärung. Enter führt zur nächsten Zeile, ein Klick auf den Kreis markiert richtige Antworten, auch mehrere. Unter "Beantworten" probierst du es aus. Deine Antworten bleiben in deinem Browser. Wer die Seite nur lesen darf, kann das Quiz auch beantworten. Es ist zum Üben gedacht: Die Lösung steht im Seiteninhalt und ist für Neugierige auffindbar.
- **Sprachnotiz** (`/sprachnotiz`): nimmt sofort mit dem Mikrofon auf, mit Pause und Verwerfen. "Fertig" lädt die Aufnahme hoch, danach ist sie ein normaler Audio-Block. Browser erlauben das Mikrofon nur über HTTPS (oder auf `localhost`); sonst erklärt der Block, was fehlt.

Im Markdown-Export stehen Reiter als Überschrift mit Inhalt, die anderen Blöcke als lesbarer Text. Unsichtbare Kommentare (`<!-- tabs -->`) sorgen dafür, dass der Import daraus wieder dieselben Blöcke macht.

## Einfügen aus anderen Programmen

Text aus Google Docs, Word und Markdown behält Überschriften, Listen (auch verschachtelt), To-dos, Code, Tabellen und Formatierung. Eingefügte Bilder werden in Jotion hochgeladen.

## Synced Blocks

`/synced` legt einen Synced Block an. Über sein Menü "Kopieren" und auf einer anderen Seite einfügen: Beide Stellen zeigen denselben Inhalt, Änderungen an einer Stelle erscheinen überall.

## Suchen

Strg+K öffnet die Schnellsuche über Titel und Inhalte aller Seiten, die du sehen darfst. Treffer zeigen einen Ausschnitt, ein Klick springt zum Block. Filter: nur Titel, von mir erstellt, privat oder geteilt, Bearbeitungszeitraum, Sortierung.

## Gemeinsam bearbeiten und offline

Mehrere Personen bearbeiten eine Seite gleichzeitig, Cursor und Avatare zeigen, wer gerade da ist. Änderungen speichert Jotion laufend. Bricht die Verbindung ab, arbeitet der Editor mit einer lokalen Kopie weiter und gleicht beim Wiederverbinden ab. Oben rechts steht, ob alles gespeichert ist.

## Drucken und PDF

Strg+P oder Seitenoptionen → Drucken öffnet eine Druckansicht (A4, hell). Optionen: Toggles aufklappen, Hintergrundfarben, Kopfzeile. Im Druckdialog des Browsers "Als PDF speichern" wählen.

## Suchen und Ersetzen

**Strg+H** oder das Seitenmenü öffnet eine Leiste oben rechts. Enter springt zur nächsten Fundstelle, Umschalt+Enter zurück. "Ersetzen" ändert nur die markierte Stelle, "Alle" jede. Fett, Links und Farben bleiben erhalten, und mit **Strg+Z** machst du alles auf einmal rückgängig.

## Mindmap

Das Seitenmenü zeigt mit **Als Mindmap zeigen** die Gliederung der Seite als Mindmap: Überschriften, Listen und Toggles werden zu Ästen, Haken von To-dos bleiben sichtbar. Fließtext lässt sich dazuschalten.

- Ziehen verschiebt, Mausrad oder zwei Finger zoomen, der Punkt an einem Ast klappt ihn zu.
- Ein Klick auf einen Ast springt zur Stelle auf der Seite.
- **Als Bild speichern** lädt die ganze Mindmap als PNG herunter.

## Präsentieren

Das Seitenmenü zeigt mit **Präsentieren** (Strg+Alt+P) die Seite als Folien, zum Beispiel für ein Referat:

- Die erste Folie ist der Seitentitel. Danach beginnt eine neue Folie bei jeder Überschrift 1 oder 2 und bei jeder Trennlinie (`---`).
- Weiter geht es mit Pfeiltasten, Leertaste, Klick, Wischen oder einem Presenter. **F** schaltet auf Vollbild, **Esc** beendet.
- **Notizen:** Lege auf der Folie einen Toggle mit dem Titel "Notizen" an. Sein Inhalt erscheint nicht auf der Folie, sondern im Notizfenster (Taste **N**), zusammen mit der nächsten Folie und der Zeit. Beide Fenster blättern gemeinsam.
- Passt der Inhalt nicht auf eine Folie, wird er kleiner gezeigt.
