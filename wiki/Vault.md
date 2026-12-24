# Jotion wie Obsidian benutzen

Jotion lässt sich als vernetztes Notizbuch nutzen, wie ein Obsidian-Vault, nur mit Datenbanken, Rechten und gemeinsamem Bearbeiten dazu.

## Seiten verknüpfen

- `[[` öffnet die Seitenauswahl. Titel tippen, Enter, fertig. Den ganzen Titel mit `]]` zu schließen verlinkt ohne Enter.
- Gibt es keine Seite mit genau diesem Titel, legt "Seite … anlegen" sie als Unterseite der aktuellen an.
- Benennst du eine Seite um, stimmen alle Verweise weiter: Sie hängen an der Seite, nicht am Namen.

### Rückverweise

Unter dem Titel steht, wie viele Seiten hierher verweisen. Aufgeklappt siehst du die Textstellen, ein Klick springt zum Block.

Darunter lassen sich **nicht verlinkte Erwähnungen** aufklappen: Seiten, in deren Text der Titel vorkommt, ohne dass sie verlinken. Hat eine Seite noch keine Rückverweise, geht das über das Seitenmenü (`…`) → **Erwähnungen suchen**. Titel mit weniger als drei Zeichen werden nicht gesucht.

## Graph

**Werkzeuge → Graph** zeigt deine Seiten als Netz. Durchgezogene Linien sind Verweise, gestrichelte verbinden Seiten mit ihren Unterseiten. Je mehr Verbindungen, desto größer der Punkt.

- **Bewegen**: Fläche ziehen, mit Mausrad oder zwei Fingern zoomen, Punkte verschieben.
- **Überfahren** hebt die Nachbarn hervor, ein Klick öffnet die Seite. Auf dem Handy wählt Antippen den Punkt erst aus.
- **Suchen** hebt Treffer hervor, Enter springt zum ersten.
- **Filter**: Bereich (geteilt, privat), Unterseiten verbinden, verwaiste Seiten, Datenbankzeilen (sonst aus).
- **Umgebung einer Seite**: Seitenmenü → **Im Graph zeigen**, bis zu drei Schritte weit.

Du siehst nur Seiten, auf die du Zugriff hast. Bei sehr großen Workspaces zeigt der Graph die 2000 am stärksten verknüpften Seiten.

## Tagesnotizen

**Werkzeuge → Tagesnotizen** oder in der Schnellsuche (`Strg/⌘ K`) "Tagesnotiz": Ein Klick öffnet die Notiz für heute und legt sie beim ersten Mal an.

- Die Notizen liegen unter der privaten Seite **Tagesnotizen**, die neueste oben. Nur du siehst sie, jedes Mitglied hat eigene.
- Je Tag gibt es genau eine. Sie gehört zum Datum, nicht zum Titel: Umbenennen und Verschieben ist erlaubt.
- Im Kalender haben Tage mit Notiz einen Punkt. Ein Klick auf einen anderen Tag öffnet oder erstellt dessen Notiz.
- In der Notiz führen kleine Pfeile zur vorherigen und nächsten.
- **Vorlage**: Wähle eine eigene Seite, dann starten neue Tagesnotizen mit deren Inhalt. `@heute` wird zum Datum der Notiz, `@ersteller` zu deinem Namen.

Liegt eine Tagesnotiz im Papierkorb, legt der nächste Klick auf den Tag eine neue an.

## Tags

Schreibe `#schule` irgendwo in den Text. Der Tag wird farbig, ein Klick darauf zeigt alle Seiten damit.

- Mit `/` entstehen Ebenen: `#schule/mathe` zählt auch zu `#schule`.
- Erlaubt sind Buchstaben, Ziffern, `_`, `-` und `/`. Groß- und Kleinschreibung ist egal.
- Keine Tags sind reine Zahlen (`#1`), Farben mit 3, 6 oder 8 Zeichen (`#fff`), Links und Code.
- **Werkzeuge → Tags** listet alle Tags mit der Anzahl ihrer Seiten.
- In der Schnellsuche (`Strg/⌘ K`) sucht `#` nach Tags.

Tags sind gewöhnlicher Text und bleiben beim Kopieren, Exportieren und Importieren erhalten.

## Vault importieren und exportieren

Einen vorhandenen Vault als ZIP importieren oder Seiten und ganze Workspaces als Vault mitnehmen: siehe [Import und Export](Import-und-Export).
