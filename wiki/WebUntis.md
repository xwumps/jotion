# WebUntis

Jotion holt deinen Stundenplan aus WebUntis: Fächer, Stunden mit Zeit, Stunde, Lehrkraft und Raum, Entfall und Vertretungen, Ferien und, falls deine Schule es freigibt, Klausuren. Hausaufgaben, Klausuren und Noten trägst du selbst in Jotion ein und verknüpfst sie mit Stunden und Fächern. Jotion schreibt nie etwas nach WebUntis zurück.

Jede Person verbindet ihr eigenes WebUntis-Konto. Das Passwort liegt verschlüsselt mit dem `JOTION_MASTER_KEY` in der Datenbank und wird nie angezeigt.

## Verbinden

1. WebUntis im Browser öffnen, die eigene Schule suchen und auf der Anmeldeseite die **Adresse aus der Adresszeile kopieren**. Sie sieht etwa so aus: `https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium#/basic/login`. Wichtig ist der Teil `school=…`.
2. In Jotion: Einstellungen → **Integrationen** → "Hinzufügen" → **WebUntis**.
3. Adresse, Benutzername und Passwort eintragen und "Verbindung testen". Gezeigt werden die Quellen **Fächer**, **Stundenplan**, **Ferien** und, wenn deine Schule sie freigibt, **Klausuren**.
4. Speichern. Auf der Karte der Verbindung erscheint **Bereich Schule anlegen**: privat oder im Team wählen und "Anlegen" klicken. Jotion legt die Seite **Schule** mit allen Datenbanken an, verbindet die Quellen und gleicht sofort ab (siehe unten).

Wer lieber eigene Datenbanken nutzt, lässt den Bereich weg und legt je Quelle eine Ziel-Datenbank an. Für Stunden legt Jotion dann passende Spalten an: Zeit, Stunde, Fach, Status, Lehrkraft, Raum, "Statt Lehrkraft", "Statt Raum", Vertretungstext und Info.

Was nicht geht: Konten, die sich über die Schule (Single Sign-on, z. B. über ein Schulportal) oder mit Zwei-Faktor-Anmeldung anmelden. Dafür bietet WebUntis keinen Zugang mit Passwort über die offizielle Schnittstelle. Eltern-Konten ohne eigenen Stundenplan werden ebenfalls nicht unterstützt; es braucht ein Schüler- oder Klassenkonto.

## Der Stundenplan

Die Seite **Schule** beginnt mit deinem Stundenplan. Schon angelegte Bereiche bekommen ihn mit dem Update von selbst.

- Eine Zeile oben sagt, was gerade läuft, was danach kommt, wann Schluss ist oder wie lange noch Ferien sind.
- Die Woche steht als Raster mit Uhrzeiten, jedes Fach hat seine Farbe. Doppelstunden sind zusammengefasst, eine rote Linie zeigt die aktuelle Zeit.
- **Entfall** ist gestreift und durchgestrichen. Findet stattdessen etwas anderes statt, steht es breit daneben. **Vertretung**, **Anderer Raum**, **Zusatzstunde** und **Klausur** haben ein Schild, sonstige Texte (z. B. "selbstständiges Arbeiten") stehen in der Stunde.
- Gezeigt wird die Woche mit dem nächsten Schultag, nach den Ferien also die erste Schulwoche. Mit den Pfeilen (oder Wischen) blätterst du, "Heute" springt zurück.
- Auf dem Handy und in schmalen Karten siehst du einen Tag und schaltest oben zwischen den Wochentagen um. Ein roter Punkt heißt: an dem Tag gibt es eine Änderung.
- Der Knopf mit den Pfeilen im Kreis gleicht sofort mit WebUntis ab.

**Eine Stunde antippen** öffnet alles dazu: Zeit, Raum, Lehrkraft (falls die Schule sie zeigt), Hinweise und fällige Hausaufgaben. Dort kannst du:

- unter "Was ist auf?" eine **Hausaufgabe** eintragen, fällig zur nächsten Stunde des Fachs,
- eine **Klausur** eintragen (bei Doppelstunden für die ganze Zeit),
- die **Farbe** des Fachs ändern,
- mit "Notizen" die Seite der Stunde öffnen.

Unter dem Plan stehen die Karten **Hausaufgaben** (zum Abhaken), **Klausuren** und **Noten**. Viele Schulen geben Klausuren nicht frei, schreiben aber "Klausur" in den Vertretungstext; auch diese Termine erkennt Jotion.

**Auf der Startseite:** "Auf die Startseite" legt Stundenplan, Hausaufgaben und Klausuren auf dein Dashboard. Einzeln geht es dort über Bearbeiten → "Widget hinzufügen": **Stundenplan**, **Schultag** (die Stunden von heute oder des nächsten Schultags als Liste), **Hausaufgaben** und **Klausuren**.

## Der Bereich Schule

Unter dem Stundenplan enthält die Seite **Schule** sechs Datenbanken, die über Relationen zusammenhängen:

| Datenbank           | Woher                                    | Inhalt                                                                                                                                   |
| ------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Fächer              | WebUntis                                 | Fach, Kürzel, Lehrkraft; dazu Notenschnitt, offene Hausaufgaben und Klausurtermine (aus den anderen Datenbanken berechnet)               |
| Stunden             | WebUntis                                 | Zeit, Stunde, Fach (verknüpft), Status, Lehrkraft, Raum, "Statt Lehrkraft", "Statt Raum", Vertretungstext, Info, Hausaufgaben der Stunde |
| Ferien              | WebUntis                                 | Name und Zeitraum                                                                                                                        |
| Hausaufgaben        | selbst eintragen                         | Aufgabe, Fach, aufgegeben in welcher Stunde, fällig in welcher Stunde, Fälligkeitsdatum, Erledigt                                        |
| Klausuren und Tests | WebUntis (wenn freigegeben) und von Hand | Datum, Fach, Art, Themen, Noten                                                                                                          |
| Noten               | selbst eintragen                         | Note, Fach, Klausur, Art (Klausur, Test, Mündlich, Referat, Hausaufgabe, Sonstiges), Gewichtung, Datum, Kommentar                        |

Fertige Ansichten: bei den Stunden "Heute und morgen", "Wochenplan" (Kalender), "Entfall und Vertretung" (alle Abweichungen ab heute) und "Alle Stunden"; bei Hausaufgaben "Offen", "Nach Status" und "Kalender"; bei Klausuren "Anstehend" und "Kalender"; bei Ferien "Kommende Ferien".

Was aus WebUntis kommt, gleicht Jotion ab. Eigene Spalten, Notizen auf der Seite einer Stunde, Hausaufgaben und Noten bleiben unberührt. Die Themen einer Klausur füllt WebUntis nur, solange sie leer sind. Spalten umbenennen, Ansichten ändern und eigene Spalten ergänzen geht wie bei jeder Datenbank.

Beim Anlegen wählst du das Notensystem: **Noten 1 bis 6** oder **Punkte 0 bis 15** (Oberstufe).

### Hausaufgaben und Klausuren aus einer Stunde

Auf der Seite einer Stunde (auch in der Vorschau) gibt es zwei Knöpfe:

- **Hausaufgabe** legt eine Hausaufgabe mit dem Fach der Stunde an, "Aufgegeben in" ist diese Stunde. Fällig ist sie zur **nächsten Stunde desselben Fachs**: an einem späteren Tag, nicht entfallen und nicht in den Ferien. Die Stunde steht in "Fällig in", ihr Tag in "Fällig".
- **Klausur oder Test** legt eine Klausur mit Fach und Zeit der Stunde an.

Danach öffnet sich der neue Eintrag zum Weiterschreiben.

### Noten und Notenrechner

In "Noten" trägst du Note, Fach, Datum und bei Bedarf eine Gewichtung ein (leer zählt wie 1, eine Klausur mit 2 zählt doppelt). Die Spalte "Halbjahr" rechnet Jotion aus dem Datum aus (August bis Januar das erste, Februar bis Juli das zweite).

Auf der Seite eines Fachs siehst du den gewichteten **Notenschnitt**, den Schnitt je Halbjahr und den **Notenrechner**: Wunschschnitt und Gewichtung der nächsten Note eintragen, und Jotion sagt, welche Note du dafür mindestens brauchst (oder dass jede Note reicht oder es mit einer Note nicht mehr geht). In der Datenbank "Fächer" steht der gewichtete Schnitt auch als Spalte.

Der Knopf "Bereich Schule anlegen" erscheint nur, solange noch keine Quelle der Verbindung ein Ziel hat. Klausuren, die die Schule nicht freigibt, trägst du selbst in "Klausuren und Tests" ein.

## Was übernommen wird

| Quelle      | Inhalt                                                                                                                                                                                                                               | Zeitraum (Standard)                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Fächer      | Name, Kürzel, Farbe aus Untis und die Lehrkraft, die das Fach meistens unterrichtet. Nur Fächer aus deinem Stundenplan                                                                                                               | wie der Stundenplan, nie gelöscht    |
| Stundenplan | Jede Stunde mit Zeit, Nummer der Stunde, Fach, Lehrkraft, Raum, Klasse und Status (Normal, Entfall, Vertretung, Raumänderung, Zusatzstunde, Prüfung), dazu ursprüngliche Lehrkraft und ursprünglicher Raum, Vertretungstext und Info | 1 Woche zurück, 5 Wochen voraus      |
| Ferien      | Ferien und freie Tage als ganztägige Zeiträume                                                                                                                                                                                       | alle, die die Schule eingetragen hat |
| Klausuren   | Fach, Art (z. B. Klassenarbeit), Zeit und Text, nur wenn deine Schule das für dein Konto freigibt                                                                                                                                    | 1 Monat zurück, 6 Monate voraus      |

Den Zeitraum kannst du je Quelle in den Einstellungen der Quelle ändern.

**Stunden mit ihrem Fach verknüpfen (ohne den Bereich Schule):** In der Stunden-Datenbank ein Property vom Typ Relation auf die Fächer-Datenbank anlegen und im Mapping der Quelle "Stundenplan" das Feld **Fach (Kürzel, für Relationen)** darauf legen, verknüpft mit Einträgen aus "Fächer". Jotion gleicht dann immer zuerst die Fächer ab und verbindet jede Stunde mit ihrem Fach (auch die Gegenseite, z. B. "Stunden" im Fach).

## Wie aktuell

- Abgleich alle 15 Minuten bis 24 Stunden (je Verbindung einstellbar) oder mit "Jetzt synchronisieren".
- Jotion fragt zuerst, ob die Schule seit dem letzten Abruf neue Daten eingespielt hat. Wenn nicht, lädt es den Stundenplan höchstens alle 30 Minuten neu. So bleibt die Last für den Schulserver klein.
- Eine Stunde, die aus dem Plan verschwindet, wird nach der eingestellten Richtlinie markiert, archiviert oder in den Papierkorb gelegt. Hängen eigene Einträge an ihr (etwa eine Hausaufgabe), wird sie nur als entfernt markiert.
- Stunden werden über Datum, Beginn und Fach-Kürzel wiedererkannt, nicht über die internen Nummern von Untis (die sich bei jedem Import der Schule ändern können). Eigene Notizen auf der Seite einer Stunde bleiben erhalten.

## Benachrichtigungen bei Entfall und Vertretung

Steht im Bereich Schule eine Stunde der nächsten sieben Tage neu auf **Entfall**, **Vertretung** oder **Raumänderung**, bekommst du einen Hinweis:

- im Posteingang (mit Fach, Zeit und Details wie "Vertretung · Frau B statt Herr A"),
- als Hinweis in der App, solange Jotion offen ist,
- als Push-Benachrichtigung, wenn du sie in deinem Profil erlaubt hast.

Je Stunde und Status kommt höchstens ein Hinweis. Wird aus einer Vertretung später ein Entfall, kommt ein neuer. Was beim Anlegen des Bereichs schon im Plan steht, wird nicht gemeldet. Jotion prüft alle fünf Minuten, neue Änderungen kommen also spätestens kurz nach dem nächsten Abgleich mit WebUntis.

Benachrichtigt wird, wer den Bereich angelegt hat. Ausschalten lässt sich das auf der Karte der WebUntis-Verbindung (Einstellungen → Integrationen) mit dem Schalter **Bei Entfall, Vertretung und Raumänderung benachrichtigen**.

## Vorschau auf morgen

Auf derselben Karte wählst du unter **Vorschau auf morgen** eine Uhrzeit. Am Abend vor einem Schultag kommt dann eine Push-Nachricht, zum Beispiel "Morgen: 09:50 bis 13:10" mit den Fächern, Entfall, Vertretung, Klausuren und noch offenen Hausaufgaben. Ausgefallene Stunden am Rand zählen nicht mit, du siehst also, wann du wirklich da sein musst. Vor freien Tagen kommt nichts. Voraussetzung ist, dass du Push in deinem Profil erlaubt hast; die Uhrzeit gilt in der Zeitzone des Servers (`JOTION_TIMEZONE`).

Hinweis: Automatisierungen der Datenbank (z. B. "wenn Status sich ändert") reagieren nicht auf Änderungen, die der Abgleich mit WebUntis schreibt. Für Entfall und Vertretung sind deshalb diese Hinweise da.

## Datenschutz

- Jotion nutzt nur die offizielle JSON-RPC-Schnittstelle von WebUntis und meldet sich nach jedem Abruf wieder ab.
- Übernommen wird nur, was du in WebUntis selbst sehen kannst. Noten werden nicht abgerufen.
- Die Daten landen nur in deiner Jotion-Instanz.

## Fehler

| Meldung                                               | Bedeutung                                                                                                         |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| "In der Adresse fehlt die Schule"                     | Die kopierte Adresse enthält kein `school=…`. Auf der Anmeldeseite der Schule kopieren, nicht auf der Startseite. |
| "Benutzername oder Passwort falsch"                   | Zugangsdaten prüfen. Konten mit Anmeldung über die Schule oder Zwei-Faktor gehen nicht.                           |
| "Schule nicht gefunden"                               | Der Schulname in der Adresse passt nicht zum Server.                                                              |
| "Für dieses Konto gibt es keinen eigenen Stundenplan" | Eltern- oder Verwaltungskonto. Ein Schülerkonto verwenden.                                                        |
| "Klausuren sind für dieses Konto nicht freigegeben"   | Die Schule zeigt Klausuren in WebUntis nicht für Schüler. Klausuren selbst eintragen.                             |
