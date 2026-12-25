# Werkzeuge

Größere Funktionen neben Seiten und Datenbanken stehen gesammelt unter **Werkzeuge**, damit die Hauptansicht schlank bleibt.

- **Öffnen**: Profil-Knopf oben links → **Werkzeuge**, oder Strg+K und den Namen eintippen.
- **Anheften**: Mit der Nadel an einem Werkzeug landet es oben in der Seitenleiste (je Browser gespeichert). Noch einmal klicken löst es wieder.

## Befehle in der Schnellsuche

Strg+K findet nicht nur Seiten, sondern auch Befehle: "neue seite", "dunkles design", "papierkorb", "integrationen" oder der Name eines Werkzeugs. Mit `>` am Anfang siehst du nur Befehle, `>` allein zeigt alle.

## Mein Tag

Alles, was heute ansteht, auf einer Seite: Einträge mit Datum aus allen Datenbanken, die du sehen darfst, To-dos mit einem erwähnten Datum (`@24.12.`) und dein Schultag aus dem [Stundenplan](Integrationen).

- **Abhaken**: Der Kreis setzt die Spalte "Erledigt" oder den Status der Datenbank. Als erledigt zählt eine angehakte Checkbox namens "Erledigt", "Fertig", "Abgeschlossen" oder "Done" oder ein Status aus der Gruppe "Erledigt". Einträge ohne solche Spalte sind Termine und haben einen Punkt.
- **Überfällig**: Offene Aufgaben von früher stehen oben. "Alle auf heute" holt sie auf den heutigen Tag. Vergangene Termine erscheinen dort nicht.
- **Verschieben**: Über "…" auf heute, morgen, nächste Woche oder ein genaues Datum mit Uhrzeit. Am Computer kannst du Einträge auch auf einen Wochentag ziehen, auf dem Handy kurz halten und dann ziehen. "Rückgängig" steht kurz im Hinweis.
- **Einplanen**: Ziehe eine Aufgabe auf die Zeitleiste, dann bekommt sie diese Uhrzeit (in Viertelstunden). To-dos in Seiten haben nur ein Datum.
- **Öffnen**: Ein Klick zeigt den Eintrag in der Seitenvorschau, bei To-dos die Stelle in der Seite.
- **Woche**: Der Streifen oben zeigt, wie viel je Tag offen ist; "Woche" listet alle sieben Tage auf.

## Kalender

Alle Einträge mit Datum aus allen Datenbanken, die du sehen darfst, in einem Kalender. Dazu kommen Stundenplan und Ferien aus dem Bereich Schule und To-dos mit einem erwähnten Datum.

- **Ansichten**: Monat, Woche, Tag und Liste. Auf dem Handy zeigt die Woche drei Tage, seitliches Wischen blättert.
- **Kalender**: Jede Datenbank mit einer Datumsspalte ist ein Kalender. Links (auf dem Handy über das Filter-Symbol) blendest du sie ein und aus, über "…" änderst du die Farbe oder zeigst nur diesen einen. Das merkt sich der Browser.
- **Anlegen**: In freie Zeit klicken oder einen Zeitraum aufziehen, Titel eintippen, Kalender wählen. Ein Klick in die ganztägige Zeile oder in den Monat legt einen ganzen Tag an. Gibt es noch keinen Kalender, erstellt Jotion die private Datenbank "Termine".
- **Verschieben**: Einträge ziehen, auch auf andere Tage. In die ganztägige Zeile gezogen, verliert ein Eintrag seine Uhrzeit. An der unteren Kante ziehst du die Dauer länger oder kürzer, bei ganztägigen Balken an der rechten. Auf dem Handy erst kurz halten. Escape bricht ab.
- **Ansehen und ändern**: Ein Klick öffnet ein kleines Fenster mit Titel, Zeit, Haken, Löschen und dem Weg zur Seite.

| Taste    | Wirkung             |
| -------- | ------------------- |
| M, W, L  | Monat, Woche, Liste |
| T oder D | Tag                 |
| ← →      | Blättern            |
| H        | Heute               |
| N        | Neuer Termin        |

Termine in der Kalender-App auf dem Handy: siehe Kalender-Abo unter [Integrationen](Integrationen).

## Aufgaben

Alle offenen Aufgaben an einem Ort, egal in welcher Datenbank sie stehen. Als Aufgabe zählt jeder Eintrag einer Datenbank mit Status-Spalte oder einer Checkbox "Erledigt" (wie in "Mein Tag"), dazu To-dos in Seiten mit einem erwähnten Datum.

- **Listen**: Eingang (ohne Datum), Heute, Demnächst (nach Tagen), Überfällig und Erledigt, mit Zählern.
- **Anlegen**: Oben eine Zeile tippen, sie versteht dasselbe wie die [Schnellerfassung](#schnellerfassung) und speichert in deren Zieldatenbank.
- **Einplanen**: Auf einen Tag in "Demnächst" oder links auf "Heute" ziehen; auf "Eingang" gezogen verliert die Aufgabe ihr Datum. Oder über das Kalender-Symbol an der Zeile.
- **Mehrere auf einmal**: Über den Kreis rechts an der Zeile, mit Strg+Klick oder Umschalt+Klick auswählen, dann unten Datum setzen oder abhaken.
- **Finden**: Suche über Titel, Datenbank und Tags. Links filterst du nach Datenbank, über das Regler-Symbol nach Priorität und Tag; dort stellst du auch die Gruppierung ein.
- **Tasten**: ↑ ↓ bewegen, Leertaste abhaken, D Datum, X auswählen, Enter öffnen, N neue Aufgabe, / suchen.

## Schnellerfassung

**Strg+Umschalt+Leertaste** (Mac: ⌘⇧ Leertaste) öffnet auf jeder Seite ein kleines Fenster, genauso der Befehl "Aufgabe erfassen" in der Schnellsuche und "+ Aufgabe" in "Mein Tag". Eine Zeile genügt:

> Mathe S. 12 lernen morgen 18 Uhr #schule !hoch

Darunter siehst du, was Jotion verstanden hat. Klickst du auf eine Angabe, bleibt sie stattdessen im Titel.

| Angabe    | Beispiele                                                                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Datum     | heute, morgen, übermorgen, Montag, nächsten Freitag, nächste Woche, am Wochenende, in 3 Tagen, 24.12., 3. Januar, tomorrow, next monday, in 2 weeks, March 3rd |
| Uhrzeit   | 18 Uhr, 18:30, um 7, halb 8, heute Abend, 18-20 Uhr, von 14 bis 16 Uhr, 7pm, in 2 Stunden                                                                      |
| Tag       | `#schule`. Passt auf vorhandene Auswahl-Werte, sonst kommt ein neuer dazu                                                                                      |
| Priorität | `!hoch`, `!mittel`, `!niedrig`, `!!`, `!1` bis `!3`                                                                                                            |

- "Freitag" ist der nächste Freitag, "nächsten Freitag" der in der Kalenderwoche danach. Eine Uhrzeit ohne Tag gilt für heute, oder für morgen, wenn sie schon vorbei ist.
- **Enter** speichert, **Strg+Enter** speichert und lässt das Fenster offen, **Umschalt+Enter** beginnt eine neue Zeile. Mehrere Zeilen (auch eingefügt) werden mehrere Aufgaben.
- **Ziel**: Beim ersten Mal legt Jotion die private Datenbank "Aufgaben" an (Name, Fällig, Erledigt, Priorität, Tags). Unten im Fenster wählst du eine andere Datenbank. Angaben, für die dort keine Spalte da ist, bleiben im Titel.

### Aus anderen Apps

- **Android** (Jotion zum Startbildschirm hinzugefügt): "Teilen" → Jotion legt den Text als Aufgabe vor, Links und längere Texte landen in der Seite der Aufgabe. Langes Drücken auf das Symbol zeigt "Mein Tag", "Schnellerfassung" und "Neue Seite".
- **iPhone**: Safari-Apps können keine geteilten Inhalte empfangen. Dafür geht ein Kurzbefehl mit der Aktion "Inhalte von URL abrufen": `POST https://jotion.example.com/api/workspaces/<ID>/quick-tasks`, Kopfzeile `Authorization: Bearer <API-Token>`, JSON-Inhalt `{"text": "…", "timeZone": "Europe/Berlin"}`. Das Token (Lesen und Schreiben) erstellst du in den Einstellungen, die ID steht in der Adresszeile hinter `/w/`. Mehr dazu unter [REST-API](REST-API).

## Karteikarten

Lernen mit Wiederholung in wachsenden Abständen. Die Karten stehen auf deinen normalen Seiten, siehe [Lernen](Lernen).

## Lernplan

Themen einer Klausur auf die Tage davor verteilen und als Termine übernehmen, siehe [Lernen](Lernen).

## Fokus-Timer

Konzentriert arbeiten mit festen Pausen (Pomodoro): 25/5, 45/10, 50/10 oder 90/20 Minuten. Oben kannst du eintragen, woran du arbeitest.

Der Timer läuft weiter, während du in Jotion blätterst oder neu lädst; unten rechts steht dann die Restzeit. Am Ende einer Phase kommt ein Hinweis mit Ton, die nächste Phase startest du selbst. Darunter siehst du die Fokus-Minuten der letzten sieben Tage. Alles bleibt in diesem Browser.

## KI-Gedächtnis

Claude und andere KI-Programme mit Jotion verbinden: Sie lesen deine Seiten, schreiben mit und merken sich Dinge über Gespräche hinweg, als ganz normale Seiten. Einrichtung und was du beachten solltest: [KI-Gedächtnis](KI-Gedaechtnis).

## Graph

Alle Seiten als Netz ihrer Verweise, siehe [Jotion wie Obsidian benutzen](Vault#graph).

## Tagesnotizen

Jeden Tag eine private Notiz, siehe [Jotion wie Obsidian benutzen](Vault#tagesnotizen).

## Tags

Alle Seiten mit einem `#tag` im Text, siehe [Jotion wie Obsidian benutzen](Vault#tags).

## Gewohnheiten

Für alles, was du regelmäßig tun willst, etwa lesen oder Vokabeln üben. Je Gewohnheit wählst du Symbol, Farbe und die Wochentage, an denen sie dran ist.

- Ein Klick auf den Kreis hakt den Tag ab, auch für die letzten Tage nachträglich.
- Die Flamme zeigt deine Serie. Tage ohne Termin unterbrechen sie nicht, und der heutige Tag zählt erst, wenn er vorbei ist.
- Ein Klick auf den Namen öffnet das ganze Jahr mit bester Serie und Quote der letzten 30 Tage.
- **Pausieren** nimmt eine Gewohnheit aus der Liste, ihre Haken bleiben erhalten.

Deine Liste siehst nur du, auch in einem geteilten Workspace.
