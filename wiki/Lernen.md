# Lernen

Zwei [Apps](Apps) helfen beim Lernen: **Karteikarten**, die beim normalen Mitschreiben entstehen, und ein **Lernplan** für die nächste Klausur.

# Karteikarten

## Karten schreiben

Eine Seite wird zum **Stapel** über das Seitenmenü (⋯) → **Karteikarten-Stapel**, oder in den Karteikarten mit **Neuer Stapel** → **Vorhandene Seite nehmen**. Auf einer Stapel-Seite zählen als Karte:

- **Toggles**: Der Titel ist die Frage, der Inhalt die Antwort, auch mit Bildern, Listen und Formeln. Im Editor geht das schnell mit `/karteikarte`.
- **Zeilen** mit `Frage :: Antwort`, auch in Listen. Vor und nach `::` gehört ein Leerzeichen.
- Mit `:::` wird in beide Richtungen gefragt, praktisch für Vokabeln: `house ::: Haus`.

Ein Toggle, in dem selbst Karten stehen, ist ein Abschnitt (zum Beispiel "Kapitel 1") und keine eigene Karte. Alles andere auf der Seite bleibt einfach Text.

Schneller geht es mit **+** neben einem Stapel: Frage und Antwort eintippen, Strg+Enter, nächste Karte. Die Karten landen am Ende der Seite.

### Von der KI vorschlagen lassen

Mit eingerichtetem [KI-Assistenten](KI-Assistent): Seitenmenü (⋯) → **Karteikarten daraus machen**. Du siehst die Karten erst als Vorschau, änderst oder streichst sie und übernimmst sie dann. **Frag mich ab** im selben Menü startet stattdessen ein Gespräch mit Fragen zur Seite.

### Aus Quizlet oder Anki übernehmen

Unter **+** → **Importieren** den Text einfügen: eine Karte je Zeile, Frage und Antwort durch Tab oder Semikolon getrennt. Eine Vorschau zeigt, was erkannt wurde.

- **Quizlet**: im Lernset die drei Punkte → Exportieren → Text kopieren.
- **Anki**: Datei → Exportieren → "Notizen in reinem Text", Datei öffnen und Inhalt kopieren. Bilder und Lückentexte werden nicht übernommen.

## Lernen

**Alle fälligen lernen** nimmt alle Stapel, ein Klick auf einen Stapel nur diesen. Auf der Seite selbst startet das Kartensymbol oben rechts.

Erst antwortest du im Kopf, dann zeigst du die Antwort und bewertest dich ehrlich: **Nochmal**, **Schwer**, **Gut** oder **Leicht**. Unter jedem Knopf steht, wann die Karte wiederkommt. Was du gut kannst, siehst du immer seltener, was du vergisst, bald wieder (Verfahren FSRS).

| Taste      | Wirkung                                     |
| ---------- | ------------------------------------------- |
| Leertaste  | Antwort zeigen, danach "Gut"                |
| 1, 2, 3, 4 | Nochmal, Schwer, Gut, Leicht                |
| Z          | Letzte Bewertung zurücknehmen               |
| Esc        | Zur Übersicht, das Gelernte ist gespeichert |

- **Neue Karten am Tag** stellst du unten auf der Übersicht ein (Standard 20). So bleibt die Menge der Wiederholungen in den nächsten Tagen machbar.
- **Alle durchgehen, ohne Wertung** (⋯ am Stapel) zeigt den ganzen Stapel gemischt, etwa am Abend vor der Klausur. Der Plan ändert sich dadurch nicht.
- Die **Statistik** zeigt deine Serie in Tagen und die Wiederholungen der letzten zwölf Wochen.

Dein Lernstand gehört nur dir. Wer eine geteilte Stapel-Seite lesen darf, lernt dieselben Karten mit eigenem Stand. Wenn du den Text einer Karte änderst, bleibt der Stand erhalten.

## Lernspiele

Unter **Apps → Karteikarten** gibt es drei Spiele, für einen Stapel oder alle zusammen:

- **Quiz**: vier Antworten, eine stimmt. Tasten `1` bis `4` gehen auch.
- **Tippen**: Antwort selbst schreiben. Groß- und Kleinschreibung, Satzzeichen und Zusätze in Klammern zählen nicht, kleine Tippfehler gelten als fast richtig. Bei `laufen / rennen` genügt eines von beiden.
- **Zuordnen**: Paare antippen, gegen die Uhr.

Mitspielen können Karten mit kurzer Antwort als Text (keine Bilder). Die Spiele ändern nichts daran, wann eine Karte wieder dran ist. Rekorde merkt sich der Browser.

# Lernplan

Der Lernplan verteilt die Themen einer Klausur auf die Tage davor.

1. **Klausur** wählen: Mit einem Bereich [Schule](WebUntis) stehen die nächsten Klausuren zur Auswahl, samt eingetragener Themen. Sonst Titel und Datum eintippen.
2. **Themen** eintragen, jedes mit Umfang (klein, mittel, groß). Eine kopierte Liste kannst du am Stück einfügen.
3. **Zeit** festlegen: Minuten am Tag, deine Lerntage und wie viele Tage nur zum Wiederholen bleiben sollen. Diese Angaben merkt sich der Browser.

Darunter steht sofort die Vorschau. Gibt es mehr Tage als Themen, kommt jedes Thema mit Abstand mehrmals dran, große öfter. Bei wenig Zeit teilen sich mehrere Themen einen Tag. Der letzte Lerntag vor der Klausur gehört der Wiederholung. Jeden Eintrag kannst du umbenennen, kürzen, verschieben oder entfernen; **Neu verteilen** verwirft deine Änderungen.

**Übernehmen** schreibt die Einträge in deine private Datenbank "Lernplan" (beim ersten Mal wird sie angelegt) mit Datum, Thema, Klausur, Dauer und Erledigt. Dort gibt es einen Kalender, und auf der Startseite stehen die Einträge unter "Anstehend". Die Datenbank ist ganz normal: umbenennen, verschieben und um Spalten ergänzen ist erlaubt.

Planst du mehrere Klausuren, zählt die schon verplante Zeit mit, damit kein Tag überläuft. Für dieselbe Klausur ersetzt ein neuer Plan auf Wunsch die offenen Einträge ab heute, Erledigtes bleibt stehen.
