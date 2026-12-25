# Import und Export

## Importieren

Profil-Knopf oben links in der Seitenleiste → **Importieren**, Datei auswählen oder hineinziehen, Ziel wählen (Geteilt oder Privat).

| Datei                        | Ergebnis                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.md`, `.markdown`, `.txt`   | eine Seite. Überschriften, Listen, To-dos, Zitate, Code, Tabellen, Links und Formatierung bleiben erhalten. Die erste Überschrift wird zum Titel. |
| `.csv`                       | eine Datenbank. Spaltentypen werden erkannt: Zahl, Datum, Checkbox, Auswahl, Mehrfachauswahl, URL, E-Mail, sonst Text.                            |
| `.zip` mit Markdown-Dateien  | Seitenbaum nach der Ordnerstruktur, Bilder werden hochgeladen                                                                                     |
| `.zip` eines Obsidian-Vaults | siehe unten                                                                                                                                       |
| `.zip` aus Notion            | siehe unten                                                                                                                                       |

Nach dem Import öffnet sich die erste angelegte Seite. Eine Meldung nennt, wie viele Seiten, Datenbanken, Zeilen und Bilder importiert wurden, und weist auf Probleme hin.

### Von Notion umziehen

1. In Notion: Seite (oder ganzer Workspace) → `…` → **Export** → Format **Markdown & CSV**, "Unterseiten einbeziehen" an.
2. Die heruntergeladene ZIP-Datei unverändert in Jotion importieren.

Übernommen werden:

- der Seitenbaum mit allen Unterseiten und ihrem Inhalt,
- Datenbanken aus den CSV-Dateien, mit erkannten Spaltentypen und den Inhalten der Zeilen-Seiten,
- in eine Seite eingebettete Datenbanken als Inline-Datenbank an derselben Stelle (sie stehen dann wie in Notion nicht einzeln in der Seitenleiste),
- Anhänge aus Datei-Spalten und Bilder,
- Links zwischen den Seiten (zeigen danach auf die neuen Jotion-Seiten).

Datenbanken mit einer Datumsspalte bekommen neben der Tabelle eine Kalender-Ansicht.

Nicht übernommen werden Relationen, Rollups und Formeln (sie kommen als Text an), Kommentare, verschachtelte Datenbanken innerhalb von Zeilen sowie Titelbild, Seiten-Icon, Knöpfe und die Ansichten aus Notion (Board, Liste, Filter). Diese stehen nicht im Notion-Export.

### Von Obsidian umziehen

Den Vault-Ordner als ZIP packen und importieren. Jotion erkennt ihn von selbst.

| In Obsidian                               | In Jotion                                                                                                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Ordner                                    | Seite mit Unterseiten. Eine Notiz mit dem Namen des Ordners darin wird die Seite des Ordners.                                 |
| `[[Seite]]`, `[[Seite\|Text]]`            | Verweis auf die neue Seite                                                                                                    |
| `[[Seite#Abschnitt]]`, `[[Seite#^block]]` | Link, der zum Abschnitt springt                                                                                               |
| `![[bild.png]]`, Audio, Video, PDF        | hochgeladen und an der Stelle eingebettet                                                                                     |
| `> [!note]`, einklappbar `> [!note]-`     | Callout, Toggle                                                                                                               |
| `==markiert==`                            | gelb hinterlegt                                                                                                               |
| Frontmatter                               | `tags` als Tags über dem Text, `icon` (Emoji), `title`, `created`, `updated`; der Rest steht zugeklappt unter "Eigenschaften" |

Verweise auf Seiten, die es im Vault nicht gibt, bleiben als Text stehen. `.obsidian` und der Papierkorb des Vaults werden übergangen, ebenso Canvas- und Base-Dateien und Anhänge, auf die keine Notiz verweist; die Meldung am Ende nennt ihre Anzahl. Liegen mehr als 20 Notizen und Ordner ganz oben, kommen sie unter eine gemeinsame Seite mit dem Namen der ZIP-Datei.

Grenzen für eine ZIP-Datei: höchstens 5.000 Dateien und 500 MB entpackt.

## Exportieren

Seitenoptionen (`…` oben rechts):

| Export                    | Ergebnis                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Markdown**              | ZIP mit der Seite und allen Unterseiten als `.md`, Bilder im Ordner `_dateien/`, Datenbanken als CSV |
| **HTML**                  | wie Markdown, aber als `.html`-Dateien, zum Beispiel zum Archivieren                                 |
| **Obsidian-Vault**        | ZIP, die sich entpackt als Vault in Obsidian öffnen lässt, siehe unten                               |
| **CSV** (bei Datenbanken) | alle Zeilen mit allen Properties, öffnet sich in Excel und LibreOffice mit Umlauten                  |
| **PDF**                   | über Drucken (Strg+P) und "Als PDF speichern"                                                        |

Exportiert wird nur, was du sehen darfst. Gesperrte Unterseiten fehlen im Export.

Ein Markdown-Export lässt sich wieder in Jotion importieren, ein Obsidian-Vault ebenso.

### Als Obsidian-Vault

Für eine Seite mit ihren Unterseiten über die Seitenoptionen, für alles, was du im Workspace sehen darfst (auch deine privaten Seiten), in der Schnellsuche mit "Workspace als Obsidian-Vault".

- Jede Seite wird eine Notiz, Unterseiten liegen im gleichnamigen Ordner, Verweise sind `[[Wikilinks]]`.
- Jede Datenbankzeile wird eine Notiz mit ihren Eigenschaften im Frontmatter. Dazu kommen eine Notiz mit der ganzen Tabelle und eine CSV-Datei.
- Icon, Erstellungs- und Änderungsdatum stehen im Frontmatter. Enthält ein Titel Zeichen, die in Dateinamen nicht gehen, steht er dort als `title`.
- Bilder und Dateien liegen im Ordner `Anhänge`, beim ganzen Workspace auch deine private [Ablage](Apps#meine-ablage) (`Anhänge/Ablage`).

Höchstens 5.000 Notizen je Export. Formatierung ohne Gegenstück in Markdown (Textfarben, Spalten, Unterstreichung) geht verloren.

## Vollständige Sicherung

Export und Import sind für einzelne Seiten und Umzüge gedacht. Eine vollständige Sicherung des Servers mit allen Workspaces, Rechten, Verlauf und Dateien leistet der Dienst `backup`, siehe [Sicherungen](Sicherungen).
