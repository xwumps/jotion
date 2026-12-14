# Zusammenarbeit

## Mitglieder und Rollen

Einstellungen → **Mitglieder**: Einladungslink erzeugen (Rolle, Ablauf, Anzahl Nutzungen), Rollen ändern, Mitglieder entfernen. Owner können außerdem einen Link zum Zurücksetzen des Passworts für ein Mitglied erzeugen.

Eine Person kann in mehreren Workspaces sein. Gewechselt wird oben in der Seitenleiste.

## Workspace löschen

Owner löschen einen Workspace unter **Einstellungen → Workspace → Gefahrenbereich**, zur Bestätigung tippt man seinen Namen ein. Der Workspace verschwindet sofort für alle Mitglieder, Freigabelinks, Einladungen, Integrationen und Automatisierungen hören auf zu arbeiten.

30 Tage lang lässt er sich unter **Einstellungen → Mein Konto → Gelöschte Workspaces** wiederherstellen (offene Einladungen bleiben widerrufen). Danach löscht Jotion ihn endgültig mit allen Seiten, Datenbanken und Dateien.

## Seiten teilen und Rechte

**Teilen** oben rechts auf einer Seite. Zugriffsstufen:

| Stufe        | Darf                                     |
| ------------ | ---------------------------------------- |
| Volle Rechte | alles, auch Freigaben ändern und löschen |
| Bearbeiten   | Inhalt und Datenbankeinträge ändern      |
| Interagieren | abhaken, Status wählen, Knöpfe drücken   |
| Kommentieren | lesen und kommentieren                   |
| Ansehen      | nur lesen                                |
| Kein Zugriff | Seite ist unsichtbar                     |

- **Interagieren** ist für Listen, die andere nur abhaken sollen: To-dos in Seiten abhaken, in Datenbanken Häkchen, Status und Auswahl setzen (nur vorhandene Optionen) und Knöpfe drücken (in Datenbankzeilen und Knopf-Blöcke auf der Seite, auch als Gast über einen Freigabelink), dazu kommentieren. Text, Titel, Zahlen, Daten, neue Optionen, Zeilen oder Blöcke ändern geht damit nicht, und auf gesperrten Seiten lässt sich nichts abhaken.
- **Wer hat abgehakt?** Auf Seiten, auf denen außer dir noch jemand mindestens interagieren darf, steht neben abgehakten To-dos klein der Vorname der Person, die abgehakt hat (Gäste mit "G"). Bei deinen eigenen Haken steht kein Name. Auf privaten Seiten und bei reinen Leselinks erscheint nichts.
- Stufen gelten für einzelne Mitglieder oder für "Alle Mitglieder des Workspace".
- Unterseiten erben die Stufe, solange auf ihnen nichts anderes eingestellt ist. Die nächstgelegene Angabe gewinnt.
- Seiten unter Geteilt sind ohne Angabe für alle Mitglieder voll nutzbar, private Seiten nur für ihren Owner. Private Seiten lassen sich gezielt mit einzelnen Personen teilen. Sie erscheinen dort unter "Mit mir geteilt".
- Zeilen einer Datenbank erben die Rechte der Datenbank.
- Was jemand nicht sehen darf, taucht auch nicht in Suche, Erwähnungen, Brotkrumen oder Relationen auf.

## Freigabelinks für Gäste

Im Teilen-Dialog unter **Freigabelinks → Link erstellen** entsteht ein Link, mit dem Personen ohne Konto die Seite und ihre Unterseiten öffnen. Je Seite gehen mehrere Links, jeder mit:

- **Stufe**: volle Rechte, bearbeiten, interagieren, kommentieren oder ansehen. Mit vollen Rechten können Gäste zusätzlich sperren und entsperren; Freigaben verwalten können nur Mitglieder.
- **Bezeichnung** (optional), z. B. für wen der Link gedacht ist.
- **Gültigkeit**: unbegrenzt, 1, 7 oder 30 Tage oder bis zu einem gewählten Datum. Ein abgelaufener Link lässt sich durch eine neue Gültigkeit wieder freischalten.

Gäste sehen die Seiten in der normalen Ansicht, mit Datenbanken, Bildern und Dateien. Bei allen Links außer Leselinks geben sie zuerst ihren Namen an, der bei Kommentaren und Live-Cursorn erscheint. Leselinks öffnen ohne Rückfrage. Gäste sehen nur die geteilten Seiten, nicht den restlichen Workspace, und können sich nicht anmelden oder zum Mitglied werden.

Unter jedem Link steht, welche Gäste ihn geöffnet haben und wann zuletzt. **Entfernen** sperrt einen Gast sofort aus, **Link löschen** sperrt alle Gäste dieses Links aus. Wer bereits mit einem Konto angemeldet ist und die Seite ohnehin sehen darf, landet über den Link direkt auf der Seite.

## Kommentare

- Kommentar zur ganzen Seite oder zu markiertem Text (Text markieren → Kommentar).
- Antworten, auflösen, bearbeiten, löschen, `@` erwähnt Personen.
- Die Kommentarleiste rechts zeigt alle Threads, kommentierter Text ist hervorgehoben.

## Posteingang

Seitenleiste → **Posteingang**: Benachrichtigungen, wenn dich jemand in einer Seite oder einem Kommentar erwähnt oder auf deinen Kommentar antwortet. Ungelesene sind markiert, "Alle gelesen" leert die Liste.

## Versionsverlauf

Seitenoptionen → **Versionsverlauf**: frühere Stände der Seite (höchstens alle 10 Minuten einer, die letzten 100), Vorschau, Vergleich mit dem aktuellen Stand und Wiederherstellen. Der aktuelle Stand wird vorher gesichert, Wiederherstellen ist also nicht endgültig.

## Gleichzeitig arbeiten

Alle Änderungen erscheinen sofort bei allen, die die Seite offen haben. Avatare oben rechts zeigen, wer gerade da ist, farbige Cursor, wo jemand schreibt.
