# Änderungen

Alle nennenswerten Änderungen an Jotion. Versionen nach [Semantic Versioning](https://semver.org/lang/de/):
eine neue Hauptversion kann Handarbeit beim Update verlangen (steht dann unter "Update-Hinweise").

Update: `scripts/update.sh` (siehe [Betrieb](docs/operations.md)). Vor jedem Update wird automatisch
gesichert; zurück geht es mit `scripts/restore.sh latest` und dem alten Stand.

## [Unveröffentlicht]

## [1.3.16] - 2026-12-26

### Neu

- **KI-Assistent** (Apps → Assistent): Fragen zu deinen Notizen stellen und Antworten mit anklickbaren Quellen
  bekommen. Neue Seiten und Ergänzungen schlägt er vor, gespeichert wird erst nach deinem Klick. Im Editor
  verbessert, kürzt, erklärt und übersetzt er markierten Text mit Vorschau, `/ki` schreibt neuen. Seiten lassen
  sich zusammenfassen, in Karteikarten verwandeln oder abfragen. Du wählst den Anbieter selbst (Anthropic,
  OpenAI-kompatible Dienste oder Ollama auf dem eigenen Rechner), Admins können einen für alle mit Tageslimit
  hinterlegen. Ohne Einrichtung bleibt alles KI-frei und kein Text verlässt den Server.
- Aus den versteckten "Werkzeugen" sind richtige Apps geworden: mit eigener Farbe, direkt in der Seitenleiste
  und mit der Zahl der Dinge, die heute noch offen sind. "Alle Apps" zeigt zu jeder den Stand von heute.
- Neue Startseite: großes Banner mit deinem Tag in einem Satz, Knöpfe für die häufigsten Handgriffe und Kacheln
  für Aufgaben, Gewohnheiten und Karteikarten, die du gleich dort abhakst.
- Einstellungen, Darstellung: sechs Farbwelten (z. B. Papier, Meer, Wald), acht Akzentfarben und acht Banner. Du
  entscheidest auch, welche Abschnitte die Startseite zeigt.
- Lernspiele für Karteikarten: Quiz mit vier Antworten, Antworten selbst tippen und Zuordnen gegen die Uhr, mit
  Punkten, Serien und Rekorden. Falsche Antworten übst du gleich noch einmal.
- Jede Seite als Mindmap: Überschriften, Listen und Toggles werden zu bunten Ästen, zum Zoomen, Zuklappen und als
  Bild zum Speichern (Seitenmenü, "Als Mindmap zeigen").
- Noten (Apps → Noten): persönlicher Notenmanager mit Schnitt je Fach und gesamt, Verlauf,
  Verteilung und Zielen. Er sagt dir, welche Note du für dein Ziel brauchst, rechnet gedachte Noten
  durch und schätzt mit dem Abi-Rechner deine Abiturnote. Noten 1 bis 6 oder 0 bis 15 Punkte, Fächer
  auf Wunsch aus dem Bereich Schule. Nur du siehst deine Noten.
- Geld (Apps → Geld): Tippe "Döner 7,50 essen gestern" oder "+50 Oma", und Jotion trägt es ein. Mit
  Konten und Umbuchungen, Monatsbudgets samt "noch so viel pro Tag", Taschengeld und Abos, die sich von
  selbst buchen, Sparzielen mit Bild und Termin, offenen Beträgen mit Freunden, Auswertung für Monat
  und Jahr und einem Import für Kontoauszüge, der Dubletten erkennt. Nur du siehst dein Geld.
- Rückblick (Apps → Rückblick): dein Jahr als Kachelkalender, Wochen und Monate im Vergleich,
  Serien, aktivste Zeit, meistbesuchte Seiten sowie Stufen und Abzeichen, die du ausblenden kannst.
  Eine Woche oder ein Monat wird mit einem Klick zur Seite.
- **Whiteboards** (Apps → Whiteboards): unendliche Fläche zum Skizzieren und Ideen sammeln, mit
  Stift, Textmarker, Haftnotizen, Formen, Pfeilen, die an Elementen haften, Bildern, Rahmen und Karten,
  die zu Jotion-Seiten führen. Mehrere Personen zeichnen gleichzeitig und sehen sich dabei zu. Als
  Anfang gibt es Vorlagen für Mindmap, Pro und Contra, Kanban-Zettel und Lernplakat, zum Mitnehmen den
  Export als PNG und SVG. Texte auf dem Board findet auch die Suche.
- Neue App "Bibliothek": Artikel, Bücher, Filme, Serien und Podcasts an einem Ort. Ein eingefügter Link bringt
  Titel, Bild und Artikeltext mit und lässt sich im Lesemodus in Ruhe lesen und markieren, auch wenn die Seite
  später verschwindet. Dazu Regale, Fortschritt, Bewertung, Schlagworte, Notizen und ein Jahresziel für Bücher.
  Aus jedem Eintrag wird auf Wunsch eine Seite. Nur du siehst deine Bibliothek.
- Geteilte Links aus anderen Apps kommen mit einem Tipp auf "In die Bibliothek" zum späteren Lesen.
- Neue App "Kochbuch" für alle im Workspace: Rezepte per Link holen, als Text einfügen oder selbst schreiben,
  Portionen umrechnen und nach dem suchen, was gerade da ist. Einzelne Rezepte bleiben auf Wunsch nur für dich.
- Kochmodus: Schritt für Schritt in groß, der Bildschirm bleibt an, Zeiten im Text werden zu Timern.
- Wochenplan fürs Essen und gemeinsame Einkaufsliste: Zutaten werden zusammengerechnet, nach Abteilung
  sortiert und live zwischen allen abgehakt.
- Kalender: Alle Einträge mit Datum aus allen Datenbanken in einem Kalender, dazu Stundenplan, Ferien
  und To-dos mit erwähntem Datum. Monat, Woche, Tag und Liste, Mini-Monat und Kalender mit eigener
  Farbe zum Ausblenden. Ziehen verschiebt, die untere Kante ändert die Dauer, ein Klick oder Ziehen
  ins Freie legt einen Termin an. Mit Tastenkürzeln und auf dem Handy mit Wischen.
- Aufgaben: Alle offenen Aufgaben aus allen Datenbanken in den Listen Eingang, Heute, Demnächst,
  Überfällig und Erledigt. Schnell anlegen, suchen, filtern, gruppieren, auf einen anderen Tag ziehen
  und mehrere auf einmal verschieben oder abhaken, jeweils mit "Rückgängig".
- Startseite: Leiste mit den nächsten sieben Tagen und "Weitermachen" mit angefangenen Büchern und Artikeln,
  deinem Notenschnitt und dem letzten Whiteboard. Beides lässt sich ausblenden.
- Schnellsuche (Strg+K): findet auch Bücher, Artikel, Fächer und Gewohnheiten aus deinen Apps.
- Handy: Leiste am unteren Rand mit Start, Kalender, Schnellerfassung, Aufgaben und Apps. Auf Seiten bleibt der
  Platz dem Text.
- Neue Blöcke im `/`-Menü unter "Extras":
  - Reiter: mehrere Inhalte an einer Stelle, mit umbenennen, sortieren und löschen. Welcher Reiter offen ist,
    entscheidet jeder für sich.
  - Countdown: Tage bis zu einem Datum, mit Uhrzeit am letzten Tag sogar Stunden, Minuten und Sekunden.
  - Fortschritt: Balken oder Ring, von Hand eingestellt oder live aus den To-dos der Seite.
  - Quiz: Frage mit einer oder mehreren richtigen Antworten und Erklärung, direkt auf der Seite zu beantworten.
  - Sprachnotiz: mit dem Mikrofon aufnehmen, danach steht ein normaler Audio-Block auf der Seite (braucht HTTPS).
- Zuhause (Apps → Zuhause): dein Home Assistant in Jotion. Licht mit Helligkeit, Schalter, Szenen, Skripte,
  Rollläden, Heizung und Musik bedienen, dazu Sensoren mit Verlauf, Wetter und wer zu Hause ist, nach Räumen
  sortiert. Favoriten stehen von selbst auf der Startseite und als Karte im Dashboard, und der Fokus-Timer kann zu Beginn und Ende einer
  Phase eine Szene auslösen. Jede Person verbindet ihr eigenes Zuhause; bedienen lässt sich nur, was du
  ausgewählt hast, Schlösser und Alarmanlagen zeigt Jotion nur an.
- **Dateien** (Apps → Dateien): alles Hochgeladene von deinen Seiten an einem Ort, als Raster, als Fotos nach
  Monaten oder als Liste, mit Suche, Filtern und Vollbild-Betrachter. Dazu eine private Ablage mit Ordnern für
  Dateien ohne Seite: hineinziehen, hochladen oder am Handy gleich fotografieren und später mit einem Klick in eine
  Seite einfügen. Mehrere Dateien lädst du zusammen als ZIP, und die Übersicht zeigt, was wie viel Platz belegt.
- Neue App "Training": Pläne aus rund 60 Übungen und eigenen zusammenstellen oder einen fertigen übernehmen, dann
  im Trainingsmodus Satz für Satz abhaken, mit den Werten vom letzten Mal und Pausen-Timer mit Ton, am Handy mit dem
  Daumen bedienbar. Laufen, Radfahren, Schwimmen und anderen Sport trägst du frei ein. Dazu Wochenziel mit
  Serie, Trainingstage als Kachelkalender, Verlauf je Übung und Rekorde. Nur du siehst dein Training.
- **Kontakte** (Apps → Kontakte): Nummern, Adressen, Geburtstage, Geschenkideen und Notizen zu den Menschen, die dir
  wichtig sind. Die Übersicht zeigt die nächsten Geburtstage mit Alter und wer mal wieder von dir hören sollte.
  Geburtstage stehen von selbst im Kalender (dort ausblendbar) und in "Mein Tag". Kontakte vom Handy, aus Google
  oder iCloud kommen als vCard herein und wieder hinaus. Nur du siehst deine Kontakte.
- **Familie** (Apps → Familie): Familienplaner für alle im Workspace. Die Woche zeigt je Person eine Spalte, dazu das
  Essen aus dem Kochbuch und die Ferien. Termine gehen in einer Zeile ("Mia Fußball jeden Dienstag 17:00"),
  wiederholen sich und lassen sich für einen Tag verschieben oder streichen, auf Wunsch steht dabei, wer bringt.
  Kinder brauchen kein Konto. Die Termine stehen auch im Kalender und in "Mein Tag".
- Familie: Aufgaben im Haushalt reihum oder wochenweise verteilen, abhaken, Sterne sammeln und gegen eigene
  Belohnungen einlösen. Dazu eine Pinnwand und eine Wandansicht für das Tablet in der Küche.

### Verbessert

- Fokus-Timer: Deine Fokus-Minuten zählen jetzt über alle Geräte zusammen. Was schon im Browser
  steht, wird einmalig übernommen.
- Fokus-Timer: Klänge zum Konzentrieren (Regen, Meer, Wind, Kaminfeuer, Sommernacht, Rauschen) zum Mischen, auf
  Wunsch zusammen mit dem Timer, und ein Vollbild nur mit Uhr und Aufgabe, bei dem der Bildschirm an bleibt.

### Behoben

- "Mein Tag" bietet Abhaken und Verschieben nur noch an, wenn das Recht dafür auf der Datenbank
  vorhanden ist. Ist nur ein einzelner Eintrag geteilt, bleibt der Name der Datenbank verborgen.
- Wer sein Konto löscht, nimmt jetzt auch Gewohnheiten, Lernstand, Bibliothek und Kalender-Abos mit.
- Blöcke lassen sich wieder mit der Maus am Griff verschieben. Bisher öffnete schon das Drücken das Blockmenü.
- PDFs, Audios, Videos und andere Dateien, die du in eine Seite ziehst oder einfügst, erscheinen nach dem
  Hochladen wieder als fertiger Block. Bisher blieb ein leerer Platzhalter stehen (nur Bilder gingen).
- Seiten in einen anderen Workspace verschieben: Dateien aus Datei-Spalten wandern jetzt mit. Und wird der alte
  Workspace später endgültig gelöscht, bleiben die Dateien der verschobenen Seiten erhalten.
- Die Suche findet jetzt auch die Titel von Toggles, auf älteren Seiten nach der nächsten Änderung.
- "Nach Updates suchen", `scripts/update.sh` und `scripts/install.sh` finden die neueste Version auch
  dann, wenn GitHub den Internetanschluss wegen zu vieler Abfragen vorübergehend bremst.
- Das Kochbuch lässt sich in der Schnellsuche auch über Wörter wie "Einkaufsliste" oder "Essensplan" finden.

## [1.3.15] - 2026-12-25

### Neu

- "Nach Updates suchen" (Einstellungen → Server): Ein gerade erschienenes Release taucht sofort auf,
  statt erst nach der täglichen Prüfung.

## [1.3.14] - 2026-12-25

### Neu

- Werkzeuge: Größere Funktionen stehen ab jetzt gesammelt unter "Werkzeuge" im Profil-Menü. Was du
  oft brauchst, heftest du an die Seitenleiste; ohne Anheften bleibt sie wie bisher.
- KI-Gedächtnis: Claude Code, Claude Desktop und andere KI-Programme (MCP) lassen sich mit Jotion
  verbinden. Sie suchen, lesen und schreiben mit deinen Rechten und merken sich Dinge auf einer
  privaten Seite, die du jederzeit lesen und ändern kannst. Einrichtung unter Werkzeuge.
- KI-Gedächtnis mit claude.ai: Als eigener Connector ohne Token verbinden. Du meldest dich in Jotion
  an, siehst, wohin der Zugang geht, wählst Lesen oder Lesen und Schreiben und kannst ihn jederzeit
  widerrufen. Abschaltbar mit `JOTION_MCP_OAUTH=false`.
- REST-API: Seiten als Markdown lesen, Text anhängen und gezielt ersetzen, auch während jemand die
  Seite offen hat.
- Graph (Werkzeuge → Graph): alle sichtbaren Seiten als Netz mit ihren Verweisen, zum Ziehen,
  Zoomen, Suchen und Filtern. "Im Graph zeigen" im Seitenmenü zeigt nur die Umgebung einer Seite.
- Tagesnotizen (Werkzeuge → Tagesnotizen oder "Tagesnotiz" in der Schnellsuche): ein Klick öffnet die
  private Notiz für heute und legt sie bei Bedarf an. Mit Kalender, eigener Vorlage und Pfeilen zur
  Notiz davor und danach.
- Tags: `#schule` oder `#schule/mathe` im Text wird erkannt. Ein Klick zeigt alle Seiten damit,
  Werkzeuge → Tags listet alle mit Anzahl, `#` in der Schnellsuche sucht nach Tags.
- Nicht verlinkte Erwähnungen: Unter den Rückverweisen (oder über das Seitenmenü "Erwähnungen
  suchen") siehst du Seiten, die den Titel nennen, ohne die Seite zu verlinken.
- Import eines Obsidian-Vaults (ZIP): Ordner, Wikilinks, eingebettete Bilder und Dateien,
  Frontmatter, Callouts und Markierungen kommen an.
- Export als Obsidian-Vault, für eine Seite oder den ganzen Workspace, mit Wikilinks, Eigenschaften
  im Frontmatter und Anhängen. Lässt sich wieder importieren.
- Mein Tag: Neues Werkzeug mit allem, was heute ansteht: Aufgaben und Termine aus allen Datenbanken,
  To-dos mit erwähntem Datum, Überfälliges und der Schultag, daneben eine Zeitleiste. Du hakst direkt
  ab, verschiebst auf morgen oder nächste Woche und ziehst Aufgaben auf eine Uhrzeit. Dazu ein
  Überblick über die Woche.
- Schnellerfassung: Strg+Umschalt+Leertaste öffnet auf jeder Seite eine Zeile. "Mathe S. 12 lernen
  morgen 18 Uhr #schule !hoch" wird zu Titel, Datum, Tag und Priorität, auf Deutsch und Englisch und
  mit Vorschau. Die Aufgaben landen in deiner Liste "Aufgaben" oder in einer Datenbank deiner Wahl;
  mehrere Zeilen legen mehrere Aufgaben an.
- Kalender-Abo: Unter Einstellungen → Integrationen bekommst du eine geheime Adresse, die iPhone,
  Google Kalender, Thunderbird und Home Assistant abonnieren können, für alle deine Termine samt
  Stundenplan oder für eine Datenbank. Jede Adresse lässt sich einzeln widerrufen und zeigt immer
  nur, was du gerade selbst sehen darfst.
- Gewohnheiten (unter "Werkzeuge"): Was du regelmäßig tun willst, hakst du je Tag ab. Du siehst
  deine Serie, die letzten 30 Tage und das ganze Jahr auf einen Blick. Nur du siehst deine Liste.
- Karteikarten: Jede Seite kann ein Stapel sein. Toggles und Zeilen mit "Frage :: Antwort" (":::" für
  beide Richtungen) werden zu Karten, gelernt wird mit Wiederholung in wachsenden Abständen, mit
  Tastatur oder am Handy. Dazu Import aus Quizlet und Anki, Tageslimit für neue Karten, Serie und
  Statistik. Auf geteilten Seiten lernt jede Person mit eigenem Stand.
- Lernplan: Klausur wählen (auch direkt aus dem Bereich Schule), Themen und Lerntage angeben, und
  Jotion verteilt alles auf die Tage davor, mit Wiederholung am Schluss. Die Vorschau lässt sich
  anpassen, danach stehen die Einträge im Kalender und auf der Startseite unter "Anstehend".
- Fokus-Timer: Arbeiten mit festen Pausen, läuft beim Blättern weiter und zählt die Minuten je Tag.
- Stundenplan: Die Seite "Schule" beginnt jetzt mit einem richtigen Stundenplan als Wochenraster mit
  Uhrzeiten, Farben je Fach und Linie für die aktuelle Zeit. Doppelstunden sind zusammengefasst,
  Entfall ist durchgestrichen und steht neben seinem Ersatz, Vertretung, Raumänderung und Klausur
  haben ein Schild. In den Ferien springt der Plan von selbst zur ersten Schulwoche danach. Auf dem
  Handy zeigt er einen Tag, Wischen blättert. Das gilt auch für schon angelegte Bereiche.
- Stunde antippen: Ein Fenster zeigt Zeit, Raum, Lehrkraft, Hinweise und fällige Hausaufgaben. Dort
  trägst du Hausaufgaben ("Was ist auf?") und Klausuren ein, ohne den Plan zu verlassen, und änderst
  die Farbe des Fachs.
- Schul-Karten: Unter dem Stundenplan stehen offene Hausaufgaben zum Abhaken, kommende Klausuren
  und der Notenschnitt, darüber was gerade läuft und was als Nächstes kommt. Für die Startseite gibt
  es die Karten "Stundenplan", "Schultag", "Hausaufgaben" und "Klausuren"; "Auf die Startseite" legt
  sie mit einem Klick an.
- Klausuren, die eine Schule nur in den Vertretungstext schreibt, erkennt Jotion und zeigt sie im
  Stundenplan und bei den Klausuren.
- Schule: Vorschau auf morgen als Push am Abend. Wann es wirklich losgeht, was ausfällt, welche
  Klausur ansteht und welche Hausaufgabe noch offen ist (Einstellungen, Integrationen, WebUntis).
- Präsentieren: Jede Seite lässt sich als Präsentation zeigen (Seitenmenü oder Strg+Alt+P). Neue
  Folien beginnen bei Überschriften und Trennlinien. Ein zweites Fenster zeigt deine Notizen, die
  nächste Folie und die Zeit.
- Suchen und Ersetzen auf einer Seite (Strg+H oder Seitenmenü), auch alle Stellen auf einmal.
- Schnellsuche: Strg+K findet auch Befehle wie "neue Seite", "dunkles Design" oder "Papierkorb".
  Mit ">" am Anfang siehst du nur Befehle.
- App auf dem Handy: Text und Links aus anderen Apps lassen sich unter Android an Jotion teilen und
  werden zur Aufgabe. Langes Drücken auf das App-Symbol bietet "Mein Tag", "Schnellerfassung" und
  "Neue Seite".

### Verbessert

- Rückverweise zeigen aufgeklappt die Textstelle, ein Klick springt zum Block. Auch Text, der auf
  eine Seite verlinkt, zählt jetzt als Rückverweis.
- `[[` schlägt eine Seite mit genau diesem Titel zuerst vor und legt sie sonst direkt an. Wer
  `[[Titel]]` ausschreibt, verlinkt ohne Enter.
- Leere Seiten: Unter der ersten Zeile stehen Knöpfe für To-do-Liste, Aufzählung, Tabelle, Datenbank
  und Bild. Sobald etwas auf der Seite steht, sind sie weg.
- Slash-Menü: Alle Blöcke sind nach Text, Medien, Aufbau, Daten und Farben gegliedert, die zuletzt
  benutzten stehen oben. Bisher sah man ohne Suche nur die ersten 20.
- Handy: Seiten haben nur noch eine Kopfzeile statt zwei übereinander, der Menü-Knopf sitzt links
  darin. Bei tiefen Seiten bleibt der Titel lesbar.
- Vorlagen: Karten in Board, Liste und Galerie zeigen gleich die wichtigsten Angaben wie Fälligkeit
  und Priorität, nicht nur den Titel.
- Startseite: "Anstehend" sagt "Heute" und "Morgen" statt nur das Datum. Neue Dashboards beginnen
  ohne die Karten "Zuletzt besucht" und "Favoriten", die Startseite und Seitenleiste schon zeigen.
- Tastenkürzel in Menüs erscheinen auf dem Mac als ⌘ und auf Englisch als Ctrl.
- Bereich Schule: Fächer erscheinen im Stundenplan ohne Kursnummer ("Biologie" statt
  "Biologie 11.5"), Ferien ohne Namen heißen "Ferien" statt "21.12.2026-31.12.2026".
- Startseite: Die Karten "Anstehend" und "Überfällig" zeigen keine einzelnen Schulstunden mehr, dafür
  gibt es den Stundenplan.

### Behoben

- Export aus dem Menü eines Datenbank-Eintrags: Der Eintrag selbst fehlte in der ZIP-Datei.
- Markdown-Import: Listen, die Aufgaben und normale Punkte mischen, behalten ihre Haken.
- Anmeldung: Ein präparierter Link konnte nach dem Anmelden auf eine fremde Seite weiterleiten.
- "Anstehend" auf der Startseite zeigte auch schon Erledigtes.
- Schnellsuche: Die Auswahl sprang beim Öffnen auf den Eintrag unter der ruhenden Maus.
- Eine eingefügte Datenbank blieb blau markiert, und das nächste getippte Zeichen hätte sie ersetzt.
  Jetzt geht es darunter weiter.
- Hausaufgaben aus einer Stunde wurden auch auf Stunden fällig, die nicht mehr im Plan stehen.

## [1.3.13] - 2026-12-17

### Neu

- Update per Knopf: Im Admin-Bereich (Einstellungen → Server) gibt es bei einer neuen Version
  "Jetzt aktualisieren". Jotion sichert zuerst, lädt die neue Version und startet neu; der
  Admin-Bereich zeigt Fortschritt und Protokoll und lädt danach von selbst neu. Das geht bei
  Installationen mit fertigen Images. Dafür gibt es den neuen Dienst `updater`, der Zugriff auf
  Docker bekommt; `JOTION_WEB_UPDATE=false` schaltet den Knopf ab.
- Integrationen: Ein Relation-Property kann im Mapping Einträge aus einer anderen Quelle derselben
  Verbindung verknüpfen, etwa Stunden mit ihrem Fach. Die verknüpfte Quelle wird dafür immer zuerst
  abgeglichen, die Gegenseite einer zweiseitigen Relation wird mitgepflegt.
- WebUntis-Anbindung: In Einstellungen → Integrationen lässt sich WebUntis mit der Adresse der
  Anmeldeseite der Schule, Benutzername und Passwort verbinden. Jotion übernimmt Fächer, den
  Stundenplan mit Stunde, Lehrkraft, Raum und Status (Entfall, Vertretung, Raumänderung,
  Zusatzstunde), Ferien und, wenn die Schule es freigibt, Klausuren. Nur lesend über die offizielle
  Schnittstelle; Stunden lassen sich per Relation mit ihrem Fach verknüpfen.
- Bereich Schule: Auf der Karte einer WebUntis-Verbindung legt "Bereich Schule anlegen" eine Seite
  mit Fächern, Stunden, Ferien, Hausaufgaben, Klausuren und Noten an. Alles ist untereinander
  verknüpft (Stunde und Hausaufgabe mit ihrem Fach, Note mit Fach und Klausur), die Fächer zeigen
  Notenschnitt und offene Hausaufgaben, und es gibt fertige Ansichten wie "Heute und morgen",
  Wochenplan und "Entfall und Vertretung". Die WebUntis-Quellen werden gleich verbunden und
  abgeglichen.
- Schule im Alltag: Auf der Seite einer Stunde legen "Hausaufgabe" und "Klausur oder Test" einen
  verknüpften Eintrag an. Die Hausaufgabe ist automatisch zur nächsten Stunde des Fachs fällig
  (Entfall und Ferien werden übersprungen). Auf der Seite eines Fachs stehen der gewichtete
  Notenschnitt, der Schnitt je Halbjahr und ein Notenrechner ("welche Note brauche ich?"), für
  Noten von 1 bis 6 oder Punkte von 0 bis 15.
- Optionen aus einer Datenbank: Auswahl- und Mehrfachauswahl-Spalten können ihre Optionen aus den
  Einträgen einer anderen Datenbank übernehmen, etwa die Fächer als Auswahl in einem Lernplan. Neue
  und umbenannte Einträge (auch aus Integrationen) kommen automatisch an.
- Hinweise zum Stundenplan: Steht im Bereich Schule eine Stunde der nächsten sieben Tage neu auf
  Entfall, Vertretung oder Raumänderung, kommt ein Hinweis in den Posteingang, in die App und, falls
  erlaubt, als Push, etwa "Vertretung: Englisch · Frau B statt Herr A". Ein Schalter auf der Karte
  der WebUntis-Verbindung schaltet das ab.

### Verbessert

- Update mit `scripts/update.sh`: Die neue Version wird erst in die `.env` eingetragen, wenn ihre
  Images geladen sind. Scheitert der Download, bleibt die bisherige Version eingetragen.
- Integrationen: Verschwindet ein Eintrag aus der Quelle, an dem eigene Zeilen hängen (z. B. eine
  Hausaufgabe per Relation), wird er nur noch als entfernt markiert statt archiviert oder in den
  Papierkorb gelegt. So bleiben eigene Daten und ihre Verknüpfungen erhalten.

### Behoben

- Handy und Tablet: Die Tastatur schloss sich beim Schreiben nach jedem Buchstaben, nach jedem
  Löschen und beim Enter in einer Überschrift. Scrollte die Seite die Zeile über die Tastatur,
  hielt Jotion das für eine geschlossene Tastatur und nahm dem Editor den Fokus. Jetzt zählt nur
  noch die echte Höhe der Tastatur; Enter in einer Überschrift springt wie gewohnt in eine neue
  Zeile darunter.

### Update-Hinweise

- Das Update auf diese Version geht noch einmal mit `scripts/update.sh`, alle weiteren dann per
  Knopf im Admin-Bereich.

## [1.3.12] - 2026-12-15

### Neu

- 53 neue Vorlagen in der Galerie, sortiert nach den neuen Bereichen Management, Arbeit, Schule,
  Organisation und Privat. Darunter OKRs mit automatisch berechnetem Fortschritt, Projekte mit
  verknüpften Aufgaben, Risiko-Register, Kennzahlen mit Ampel, Besprechungsprotokolle,
  Entscheidungslog, Recruiting, CRM mit gewichteter Pipeline, Rechnungen mit Überfällig-Erkennung,
  Zeiterfassung, Fehler-Tracker, Notenübersicht mit gewichtetem Durchschnitt je Fach, Lernplan,
  Vokabeltrainer, Klassenfahrt, Unterrichtsplanung, Studienplaner, Haushaltsplan, Umzug,
  Veranstaltungen, Vereinsverwaltung, Inventar, Verträge, Dienstplan, Haushaltsbuch,
  Gewohnheiten und viele mehr. Die Vorlagen bringen Relationen, Rollups und Formeln mit, die
  sofort rechnen.
- Vorlagen-Galerie: Suchfeld über alle Vorlagen. Im Dialog "Neue Seite" erscheinen zuerst sechs
  Vorlagen, der Rest über "Alle anzeigen".

### Behoben

- Handy und Tablet: Abhaken eines To-dos öffnete die Tastatur mit der Schreibmarke an der zuletzt
  bearbeiteten Stelle. Kästchen und Toggle-Pfeil reagieren jetzt direkt auf die Berührung, der
  Editor bekommt dabei keinen Fokus.

## [1.3.11] - 2026-12-15

### Behoben

- iPad und Handy: To-do-Kästchen ließen sich oft nicht abhaken. Die gedrückt-Rückmeldung beim
  Antippen ließ den Editor das To-do mitten im Tipp neu zeichnen, und iOS verlor dabei das Ziel.
  Außerdem ist die Tippfläche um das kleine Kästchen jetzt etwas größer.
- iPad und Handy: Wurde die Tastatur über ihre eigene Taste geschlossen, während der Editor den
  Fokus behielt, reicht jetzt wieder ein Tippen in den Text, um sie zu öffnen.
- Handy und Tablet: Der Pfeil eines Toggles klappt um, ohne die Tastatur zu öffnen, und hat eine
  größere Tippfläche.
- Handy: "+" und "@" in der Werkzeugleiste öffnen ihr Menü auch direkt nach einem Wort.
- Handy: Beim Schreiben am unteren Rand rutscht die Zeile über die Werkzeugleiste, statt dahinter
  zu verschwinden.
- Handy: Die Untermenüs "Umwandeln in" und "Farbe" am Block-Griff bleiben im Bildschirm. Menüs
  zeigen auf Touch keine Tastenkürzel mehr, der Block-Griff ist größer und die Kopfzeile der Seite
  weniger durchscheinend.
- Handy: Kommentare öffnen als ganzer Bildschirm, statt den Text auf wenige Pixel zu quetschen.
- Handy: Das Suchfeld einer Datenbank füllt die Zeile, statt "Neu" aus dem Bild zu schieben.
- Handy und Tablet: Der Zeilen-Griff in Tabellen (Zeilenmenü) ist ohne Drüberfahren sichtbar.
- Handy und Tablet: "Verschieben nach" öffnet die Auswahl ohne Tastatur und mit passendem Hinweis
  ("Zielseite suchen").
- Seiten unter "Kürzlich verwendet" und "Favoriten" lassen sich über "⋯" umbenennen.
- Tablet hochkant startet ohne Seitenleiste, damit Tabellen Platz haben (einblenden bleibt
  gespeichert).
- Handy und Tablet: Kleine Knöpfe (Seitenkopf, Menü, Aufklappen, Datenbank-Werkzeuge, Häkchen,
  Öffnen in Tabellen, Abschnittstitel, Einstellungs-Reiter) haben größere Tippflächen.
- Zeitleiste: Die Spalte links heißt wie die Namens-Eigenschaft statt "Titel der Datenbank". In
  der Zeilenseite stehen Zahlen links wie die anderen Werte. Die Auswahl im Seitenmenü-Blatt wird
  oben nicht mehr abgeschnitten.

## [1.3.10] - 2026-12-15

### Behoben

- Handy: To-dos ließen sich nicht abhaken. Der Block-Griff links lag über dem Kästchen und fing das
  Antippen ab, und das Sperren gegen die Tastatur aus 1.3.9 ließ den Tipp auf dem iPhone ins Leere
  laufen. Auf Touch zeigt der Griff jetzt nur noch die sechs Punkte neben dem Block (Einfügen gibt
  es in der Werkzeugleiste), und Antippen des Kästchens hakt direkt ab, ohne die Tastatur zu öffnen.
- iPad und Handy: Wer die Bildschirmtastatur über ihre eigene Taste schloss, musste danach zweimal in
  den Text tippen. Das erste Antippen zeigte nur die Werkzeugleiste unten, erst das zweite öffnete
  die Tastatur. Jetzt verlässt der Editor beim Schließen der Tastatur den Text, und ein Tippen
  reicht wieder.

## [1.3.9] - 2026-12-14

### Neu

- Neue Freigabestufe "Interagieren" zwischen Kommentieren und Bearbeiten, für Mitglieder und für
  Freigabelinks. Erlaubt: To-dos abhaken, in Datenbanken Häkchen, Status und Auswahl setzen (nur mit
  vorhandenen Optionen), Knöpfe drücken (auch Knopf-Blöcke auf Seiten, für Gäste mit Freigabelink) und kommentieren. Text, Zahlen, Daten, Titel, neue Optionen,
  neue Zeilen, Blöcke oder Seiten sowie Ansichten und Eigenschaften bleiben "Bearbeiten"
  vorbehalten. Der Editor bleibt dabei schreibgeschützt, das Abhaken läuft über den Server.
- Freigabelinks auch mit "Volle Rechte". Gäste können damit zusätzlich sperren und entsperren,
  Freigaben verwalten bleibt Mitgliedern vorbehalten. Die Stufen stehen jetzt in derselben Reihenfolge
  wie bei Mitgliedern.
- Gäste in Personen-Spalten: Gäste lassen sich eintragen (auch per Automatisierung, z. B. "Besorgt
  von") und erscheinen mit ihrem Namen und einem kleinen grauen "G".

- Geteilte To-do-Listen zeigen klein und grau neben einem abgehakten To-do, wer es abgehakt hat
  (Vorname, voller Name beim Darüberfahren, Gäste mit "G"). Eigene Haken bekommen keinen Namen.
  Das erscheint nur, wenn außer dir noch jemand auf der Seite mindestens "Interagieren" hat, nicht
  bei privaten Seiten oder reinen Leselinks.

### Geändert

- Sperren und Entsperren von Seiten und Datenbanken nur noch mit "Volle Rechte", nicht mehr mit
  "Bearbeiten".
- Gesperrte Seiten und Datenbanken lassen sich nicht in den Papierkorb verschieben, ebenso Seiten, unter
  denen etwas Gesperrtes liegt. Zeilen einer gesperrten Datenbank bleiben löschbar.

### Verbessert

- Handy und Tablet: Menüs als Blatt (z. B. "Weitere Aktionen") gleiten jetzt immer kurz von unten
  herein, statt aufzuploppen.

### Behoben

- Tablet: Antippen in Inline-Datenbanken auf einer Seite (Ansicht wechseln, Häkchen, Knöpfe)
  öffnete die Tastatur, setzte die Schreibmarke irgendwohin oder markierte den Block blau. Nach dem
  Schließen der Tastatur brauchte der nächste Tipp zwei Anläufe. Das gilt jetzt auch für Tablets mit
  Tastatur oder Trackpad.
- Handy und Tablet: Langes Drücken auf Seiten unter "Kürzlich verwendet" und "Favoriten" öffnet
  jetzt dasselbe Menü wie im Seitenbaum.
- Handy: In Datenbanken quetschten die Knöpfe die Ansichts-Reiter zusammen, sodass Symbol und
  "N weitere" übereinander lagen. Auf schmalen Bildschirmen stehen die Reiter jetzt in einer
  eigenen Zeile über den Knöpfen.
- Handy: In Tabellen blieb beim seitlichen Wischen die Namensspalte stehen, man sah kaum etwas von
  den anderen Spalten. Auf schmalen Bildschirmen scrollt der Name jetzt mit. "Öffnen" zeigt dort nur
  noch das Symbol, damit der Name mehr Platz hat.
- Handy: In der Zeitleiste ist die Liste links schmaler, damit die Balken Platz haben.
- Handy und Tablet: Nach dem Schließen eines Popups (z. B. "N weitere") blieb ein blauer Rahmen am
  Knopf stehen.

## [1.3.8] - 2026-12-14

### Neu

- Freigabelinks statt Lese-Link: Im Teilen-Dialog lassen sich pro Seite mehrere Links anlegen, je mit
  eigener Stufe (ansehen, kommentieren, bearbeiten), optionaler Bezeichnung und Gültigkeit
  (unbegrenzt, 1, 7 oder 30 Tage oder bis zu einem Datum). Links lassen sich jederzeit ändern oder
  löschen.
- Gäste ohne Konto: Wer einen Link öffnet, sieht die Seite samt Unterseiten in der normalen
  App-Ansicht, mit Datenbanken, Diagrammen, Bildern und Dateien. Mit einem Kommentieren- oder
  Bearbeiten-Link gibt der Gast seinen Namen an und arbeitet live mit. Gäste haben eine eigene
  schlanke Seitenleiste mit den geteilten Seiten, können ihren Namen ändern und den Gastzugang
  beenden.
- Gäste verwalten: Am Link steht, wer ihn geöffnet hat und wann zuletzt. Einzelne Gäste lassen sich
  entfernen. Abgelaufene oder gelöschte Links sperren ihre Gäste sofort aus.

### Verbessert

- Popups und Menüs: Ein Klick oder Tippen außerhalb schließt sie sofort, löst darunter aber nichts
  aus. Man landet also nicht versehentlich in einem Textfeld oder auf einem Knopf.
- Handy und Tablet: Suchfelder in Menüs (z. B. Emojis und Icons, Cover, Optionen, Filter,
  Code-Sprache) bekommen den Fokus erst beim Antippen, damit nicht sofort die Tastatur aufgeht. Am
  Computer kann man wie bisher direkt lostippen.
- Handy und Tablet: Auch Dialoge (z. B. Papierkorb, Vorlagen, Import) öffnen ohne Tastatur.
- Datenbanken: Das Filter-Icon klappt bei aktiven Filtern die Filterleiste ein und aus. Die Filter
  bleiben dabei aktiv, das Icon bleibt blau. Der volle Filtereditor mit Gruppen liegt unter
  „+ Filter“ → „Erweiterter Filter“.
- Cover: Autor und Lizenz stehen jetzt klein und unauffällig oben links, die Knöpfe Ändern,
  Positionieren und Herunterladen oben rechts.

### Behoben

- Über einen Lese-Link geteilte Seiten zeigten Datenbanken und einige andere Blöcke nur als
  Platzhalter. Bestehende Lese-Links funktionieren weiter und werden zu Freigabelinks mit der Stufe
  „ansehen“.
- Handy und Tablet: Das Drei-Punkte-Menü bei „Kürzlich verwendet“ ließ sich nicht öffnen.
- Handy und Tablet: Antippen in Datenbanken (Ansicht wechseln, Haken links an der Zeile, Knöpfe der
  Werkzeugleiste) öffnete die Tastatur.
- Im Browser-Tab stand nach dem Öffnen einer Seite manchmal nur „Jotion“ statt des Seitennamens.

## [1.3.7] - 2026-12-14

### Verbessert

- Der Dialog „Neue Seite“ öffnet sich jetzt auch über das Plus an „Privat“ und „Geteilt“, über das
  Plus an einer Seite (dann landet die neue Seite, Datenbank oder Vorlage darunter) und über die
  Kachel „Neue Seite“ auf der Startseite.
- Unter den Seiten jedes Bereichs der Seitenleiste steht jetzt immer „Neu hinzufügen“.
- Der Bereich „Team“ heißt jetzt „Geteilt“.
- Anmelde-Limit pro IP zählt nur noch Fehlversuche. Viele Personen hinter einer Adresse (Haushalt,
  Schule) können sich anmelden, ohne gesperrt zu werden; Passwort-Raten bleibt begrenzt.

### Behoben

- Cover: Die Leiste mit „Ändern“, „Neu positionieren“ und „Herunterladen“ verschwand bei Seiten mit
  Icon, sobald die Maus darauf zeigte, und „Position speichern“ ließ sich nicht anklicken.

### Update-Hinweise

- Keine Handarbeit nötig, keine Datenbank-Migration.

## [1.3.6] - 2026-12-13

### Neu

- Eigene Farben: In den Farbmenüs von Optionen und Board-Spalten gibt es unter den Notion-Farben
  „Eigene Farbe“ mit einem Farbwähler (Fläche, Farbtonregler, Hex-Feld).
- Spaltenmenü der Tabelle: „Berechnen“ setzt Summe, Anzahl, Durchschnitt und mehr für die Spalte.
- Erinnerungen an Datumswerte wie in Notion: Im Datumsmenü unter „Erinnern“ am Tag um 09:00, 1 oder
  2 Tage bzw. 1 Woche vorher; mit Uhrzeit auch 5 Minuten bis 2 Stunden vorher. Jeder Nutzer stellt
  seine eigene Erinnerung ein. Sie kommt in den Posteingang und als Hinweis in der App, bei
  erlaubten Benachrichtigungen auch vom System, solange Jotion in einem Tab offen ist.
- Datumsformat direkt im Datumsmenü: Vollständig, Kurz, Monat/Tag/Jahr, Tag/Monat/Jahr,
  Jahr/Monat/Tag und Relativ („Morgen“, „In 3 Tagen“).
- Push-Benachrichtigungen: Erinnerungen kommen auch dann aufs Gerät, wenn Jotion geschlossen ist.
  Einschalten unter Einstellungen › Konto › Benachrichtigungen (oder beim ersten Setzen einer
  Erinnerung). Funktioniert auf Android und am Computer, auf iPhone und iPad ab iOS 16.4, wenn
  Jotion zum Home-Bildschirm hinzugefügt ist. Die Schlüssel dafür erzeugt der Server selbst.
- Zeilenmenü am Griff (6 Punkte) in Tabellen wie in Notion: Aktionen suchen, zu Favoriten,
  Icon bearbeiten, Eigenschaft bearbeiten, Öffnen in (Seitenvorschau, ganze Seite, neuer Tab),
  Kommentieren, Link kopieren, Duplizieren und in den Papierkorb, dazu wer zuletzt bearbeitet hat.
  Ziehen am Griff verschiebt die Zeile wie bisher.
- Cover wie in Notion: Leiste mit „Ändern“, „Neu positionieren“ (Bild mit der Maus oder dem Finger
  verschieben) und „Herunterladen“. Der Cover-Picker hat jetzt die Bereiche Galerie, Hochladen und
  Bilder. In der Galerie gibt es 12 Farben, 18 Farbverläufe und 9 Muster; „Cover hinzufügen“ wählt
  zufällig daraus.
- Stockbilder für Cover ohne API-Key: Suche über Openverse (frei lizenzierte Bilder), Vorschläge
  passend zum Seitentitel. Das gewählte Bild wird auf dem eigenen Server gespeichert, Urheber und
  Lizenz stehen am Cover. Abschaltbar mit `JOTION_STOCK_IMAGES=false`.
- Einladungslinks für den Server: Unter Einstellungen › Server erstellt ein Admin Links mit Notiz,
  Nutzungszahl und Ablauf. Wer sich darüber registriert, ist sofort freigeschaltet und bekommt einen
  eigenen Workspace, tritt aber keinem anderen Workspace bei. Das klappt auch bei geschlossener
  Registrierung. Einladungen zu einem Workspace bleiben davon getrennt.
- Konten löschen: Admins löschen Konten unter Einstellungen › Server › Konten, jeder kann sein
  eigenes Konto unter Einstellungen › Mein Konto löschen (mit Name und Passwort bestätigt). Private
  Seiten kommen in den Papierkorb, Seiten in Team-Bereichen bleiben erhalten. Workspaces, deren
  einziger Owner gelöscht wird, gehen an das älteste Mitglied; ohne Mitglieder werden sie gelöscht.
  Die E-Mail-Adresse ist danach wieder frei.

### Verbessert

- Tabelle wie in Notion: Griff und Auswahlkästchen stehen links neben der Tabelle statt in ihr.
- Admin-Recht vergeben oder entziehen und Registrierungen ablehnen geht nur noch mit Bestätigung.
- Nach „Position speichern“ springt das Cover nicht mehr kurz auf die alte Position zurück.
  Die Zeile für Berechnungen erscheint nur, wenn eine gesetzt ist; die Anzahl der Einträge lässt
  sich in den Ansichtsoptionen einschalten. Unter der Tabelle bleibt so keine leere Lücke.
- Kalender: Wochenenden sind wie in Notion grau hinterlegt.
- Seitenleiste: Einträge unter „Kürzlich verwendet“ und „Favoriten“ haben dasselbe
  Drei-Punkte-Menü wie Seiten im Seitenbaum.
- Tablet und Handy: Die Rahmenauswahl von Blöcken startet nur noch mit Maus oder Trackpad, nicht
  mehr beim Wischen mit dem Finger.

### Update-Hinweise

- Zwei Datenbank-Migrationen (Tabellen für Erinnerungen und Push-Anmeldungen) laufen beim Update
  automatisch. Der Worker muss laufen, damit Erinnerungen verschickt werden. Für Push braucht der
  Worker ausgehende Verbindungen zu den Push-Diensten der Browser (Google, Mozilla, Apple,
  Microsoft), und Jotion muss über HTTPS erreichbar sein.
- Eine weitere Migration (Server-Einladungslinks, Kennzeichen für gelöschte Konten) läuft beim
  Update automatisch.

## [1.3.5] - 2026-12-13

### Neu

- Optionen bearbeiten wie in Notion: In Auswahl- und Status-Feldern hat jede Option drei Punkte.
  Dort lässt sie sich umbenennen, löschen und aus einer Farbliste umfärben.
- Eigene Datumsauswahl wie in Notion: Feld zum Tippen, Monatskalender mit „Heute“, Enddatum und
  Uhrzeit als Schalter. Auch Filter, Automationen und Diagramme nutzen sie.
- Seiten in Datenbanken haben in der Vorschau dasselbe Drei-Punkte-Menü wie normale Seiten
  (Favorit, Link kopieren, Sperren, Export, Drucken, Papierkorb).

### Verbessert

- Alle Auswahllisten öffnen ein eigenes, rundes Menü statt der Liste des Browsers. Auf Handys bleibt
  die gewohnte Auswahl des Systems.
- Kalender: Die in den Ansichtsoptionen gewählten Eigenschaften stehen jetzt auf den Einträgen, auch
  in der Monatsansicht.

### Behoben

- Inline-Datenbanken erscheinen wieder wie in Notion als Unterseiten ihrer Seite in der
  Seitenleiste, zum Beispiel nach dem Import einer Notion-Seite mit eingebetteten Datenbanken.
- Tabelle: Beim Überfahren einer Zeile schien die Spalte hinter der fixierten Namensspalte durch.

### Update-Hinweise

- Keine Handarbeit nötig, keine Datenbank-Migration.

## [1.3.4] - 2026-12-13

### Verbessert

- Board: Neben dem Namen jeder Spalte stehen jetzt immer drei Punkte. Das Menü kann alle Seiten der
  Spalte auf einmal in den Papierkorb verschieben. Das Board sieht aus wie in Notion: Kopf und
  Spalte bilden eine farbige Fläche, Status als runde Pille mit Punkt, Knopf „Neue Seite“ in der
  Spaltenfarbe.
- Weichere Ecken in der ganzen App wie in Notion: Ansichten (Tabelle, Kalender, Board) als runde
  Pillen, runde Symbolknöpfe in den Leisten, Status als Pille mit farbigem Punkt, rundere Menüs,
  Knöpfe, Felder und Karten.
- Import aus Notion: Datenbanken mit Status-Spalte bekommen zusätzlich ein Board nach Status, mit
  allen drei Status-Gruppen wie in Notion. Die Spalten stehen in der Reihenfolge der Notion-Ansicht.
  Notion selbst exportiert keine Ansichten; Kalender und Board werden aus den Spalten abgeleitet.

### Behoben

- Import aus Notion: Exportiert man in Notion eine einzelne Seite, liegen alle Dateien ohne Ordner
  nebeneinander. Daraus entstand bisher je Datei eine eigene Seite in der Seitenleiste. Jetzt wird
  wie in Notion die Seite mit ihren eingebetteten Datenbanken aufgebaut, und die Zeilenseiten
  landen in ihrer Datenbank.

### Update-Hinweise

- Keine Handarbeit nötig, keine Datenbank-Migration. Seiten, die mit einer älteren Version aus
  einem Notion-Export einer einzelnen Seite importiert wurden, am besten löschen und den Export
  erneut importieren.

## [1.3.3] - 2026-12-13

### Neu

- Export als Markdown oder HTML: Dateien aus Dateien-Eigenschaften liegen jetzt wie bei Notion im
  Ordner der Zeile bei, die CSV enthält den Pfad. Ein erneuter Import hängt sie wieder an. Externe
  Dateien (Links) bleiben als Adresse erhalten und werden beim Import auch erkannt.
- Export als HTML: Datenbanken liegen wie bei Notion zusätzlich als HTML-Tabelle bei, die sich im
  Browser ansehen lässt. Die Titel verlinken die Zeilenseiten, Links auf die Datenbank zeigen auf
  die Tabelle. Die CSV-Datei bleibt dabei.
- Strg/⌘+K mit markiertem Text öffnet wie in Notion das Link-Feld. Ohne Auswahl bleibt es die
  Suche.
- Das Seitenmenü (⋯ oben rechts) zeigt wie in Notion die Anzahl der Wörter auf der Seite.
- Neue Datenbankansicht "Feed" wie in Notion: Die Einträge stehen als Beiträge untereinander,
  mit Titel, den gewählten Eigenschaften, dem Anfang des Seiteninhalts und dem ersten Bild. Ein
  Klick öffnet die Seite.
- Import aus Notion und CSV erkennt Personen: Passen alle Namen (oder E-Mail-Adressen) einer Spalte
  zu Mitgliedern des Workspace, wird sie eine Personen-Eigenschaft. So kommt auch der eigene
  CSV-Export mit Personen wieder richtig an.
- Export als Markdown oder HTML enthält jetzt auch die Inhalte von Datenbankzeilen: Jede Zeile mit
  Inhalt wird wie bei Notion eine eigene Datei im Ordner der Datenbank, mit ihren Eigenschaften
  oben. Ein erneuter Import stellt die Inhalte wieder her.
- Codeblöcke wie in Notion: Beim Überfahren erscheinen oben eine Sprachauswahl mit Suche und ein
  Knopf zum Kopieren. Mit der Sprache "Mermaid" zeigt der Block das Diagramm direkt darunter an
  (Flussdiagramme, Sequenz-, Gantt- und weitere Diagramme), passend zum hellen oder dunklen Modus.
- Import aus Notion: Eine Spalte "Status" wird ein echter Status mit den Gruppen Zu erledigen,
  In Arbeit und Erledigt (erkannt an Namen wie "Not started", "In progress", "Done", "Submitted"
  oder den deutschen Entsprechungen) statt einer einfachen Auswahl.
- Zellen kopieren und einfügen wie in Notion: Strg/⌘+C auf einer ausgewählten Tabellenzelle kopiert
  den Wert als Text, Strg/⌘+V fügt ihn ein. Auswahl und Status werden über den Namen der Option
  gefunden, Datumswerte im Format JJJJ-MM-TT. Passt der Text nicht, bleibt die Zelle unverändert.
- Tabellen per Tastatur wie in Notion: Pfeiltasten wechseln zwischen den Zellen, Tippen beginnt
  die Bearbeitung, Enter speichert und bleibt auf der Zelle, Escape bricht ab, Entf oder Rücktaste
  leert Text- und Zahlenzellen. Die gewählte Zelle ist blau umrandet.
- Import aus Notion übernimmt Relationen: Verweise auf Zeilen anderer oder derselben Datenbank
  werden echte Relationen statt Text. "Parent item" und "Sub-items" werden zu Unterelementen, die
  Tabelle zeigt sie gleich verschachtelt.
- Unterelemente in Tabellen wie in Notion: in den Ansichtsoptionen einschalten. Jotion legt dazu
  die Relation "Übergeordnetes Element" mit der Gegenseite "Unterelemente" an (oder nimmt eine
  vorhandene einseitige Selbst-Relation). Einträge erscheinen eingerückt unter ihrem Eltern-Eintrag,
  lassen sich auf- und zuklappen, und "Neues Unterelement" legt direkt darunter einen an.
- Zahlen als Balken oder Ring anzeigen wie in Notion: im Menü der Zahlen-Eigenschaft unter
  "Anzeigen als", mit Farbe, "Teilen durch" (Wert für einen vollen Balken) und "Zahl anzeigen".
- Emojis im Text wie in Notion: ":" und mindestens zwei Buchstaben (z. B. ":rak") schlagen passende
  Emojis vor, auf Deutsch und Englisch. Enter oder Tab fügt das gewählte ein. Uhrzeiten wie "10:30"
  öffnen kein Menü.
- Toggle-Überschriften 1 bis 3 wie in Notion: über das Slash-Menü ("/toggle überschrift"), über
  "Umwandeln in" oder mit "> " am Anfang einer Überschrift. Backspace am Anfang macht wieder eine
  normale Überschrift daraus. Markdown- und HTML-Export behalten die Stufe.
- Blocktyp-Kürzel wie in Notion: Strg/⌘+Alt+4 To-do, 5 Aufzählung, 6 nummerierte Liste,
  7 Toggle, 8 Codeblock (0 und 1 bis 3 gab es schon). Strg/⌘+Enter hakt ein To-do ab oder klappt
  einen Toggle auf und zu. Die Kürzel-Übersicht listet alles.
- Blöcke per Tastatur verschieben wie in Notion: Strg/⌘+Shift+↑/↓ schiebt den Block am Cursor
  (oder die markierten Blöcke) eine Stelle nach oben oder unten. Toggles und Listenpunkte wandern
  als Ganzes, der Cursor bleibt im Block.
- Farben im Slash-Menü wie in Notion: "/rot" färbt den Text des Blocks, "/blau hintergrund" setzt
  den Hintergrund ("/farbe" listet alle). Die Slash-Suche vergleicht dafür jetzt wortweise.
- "[[" wie in Notion: sucht eine Seite und fügt einen Verweis darauf ein, auch mitten im Text.
  Gibt es die Seite noch nicht, kann sie direkt angelegt werden.

### Behoben

- Export als Markdown oder HTML: Eingebettete Datenbanken fehlten im Text der Seite. Jetzt steht
  dort wie bei Notion ein Link auf die CSV-Datei, und ein erneuter Import bettet die Datenbank
  wieder an derselben Stelle ein.
- Tab im Codeblock rückt jetzt um zwei Leerzeichen ein, Shift+Tab rückt aus (wie in Notion).
  Vorher sprang der Fokus aus dem Editor und weiter Getipptes ging verloren.
- Die Formatierungsleiste erschien beim ersten Öffnen mancher Seiten (etwa direkt nach einem
  Import mit zwei Datenbanken) mitten auf der Seite, ohne dass etwas markiert war. Sie erscheint
  jetzt wie in Notion nur bei einer Auswahl im Editor.
- Import von ZIP-Dateien ohne UTF-8-Kennzeichen (viele Packprogramme, auch neu gepackte
  Notion-Exporte): Dateinamen mit Umlauten wurden falsch gelesen, Anhänge, Bilder und Links darauf
  fehlten dann. Auch zerlegte Umlaute aus macOS werden jetzt erkannt.
- Ein neuer Toggle (mit "> " oder Strg/⌘+Alt+7) klappte manchmal gleich wieder zu, wenn sofort
  weitergetippt wurde. Das Getippte landete dann unsichtbar im Inhalt.
- HTML-Export: Inline-Formeln ($x^2$) fehlten, Text- und Hintergrundfarben gingen verloren.
  Außerdem stehen Checkboxen neben dem Text, Callouts haben Hintergrund, Toggle-Inhalte sind
  eingerückt und Tabellenzellen nicht mehr unnötig hoch.
- CSV-Export einer Datenbank zeigt Personen mit Namen statt interner IDs, füllt "Erstellt am",
  "Erstellt von", "Zuletzt bearbeitet" und "Zuletzt bearbeitet von", gibt eindeutige IDs mit Präfix
  aus (T-1) und Formeln und Rollups als lesbaren Text (Ja/Nein, Seitentitel). Die Datei heißt wie
  die Datenbank statt "export.csv".
- Import: Ein Notion-Export im HTML-Format wird mit einem klaren Hinweis abgelehnt ("Markdown &
  CSV" wählen), statt nur einzelne Tabellen ohne Seiten zu übernehmen.
- Import aus Notion und CSV: Uhrzeiten ohne Zeitzone galten als UTC und lagen deshalb in
  Deutschland eine oder zwei Stunden daneben. Sie gelten jetzt als Ortszeit der Instanz
  (`JOTION_TIMEZONE`), ein Zusatz wie "(GMT+1)" oder ein ISO-Versatz hat Vorrang.
- "Tippe / für Befehle" stand auf leeren Zeilen auch ohne Cursor, etwa nach dem Öffnen einer Seite.
  Wie in Notion erscheint der Hinweis jetzt nur, solange der Editor den Fokus hat.
- Tabellen lassen sich jetzt wirklich gruppieren wie in Notion: Die Einstellung "Gruppieren" in den
  Ansichtsoptionen hatte bei Tabellen keine Wirkung. Jetzt erscheint je Gruppe ein einklappbarer
  Abschnitt mit eigener Tabelle und Berechnungen, und "Neue Zeile" setzt den Wert der Gruppe.
- Auf dem Handy überlappte der Ansichts-Tab einer Datenbank die Symbole daneben (Filter,
  Sortieren). Der Tab wird jetzt gekürzt, der volle Name steht im Tooltip.
- Slash-, @- und Emoji-Menü: Ging das Menü unter dem ruhenden Mauszeiger auf, sprang die Auswahl
  auf den Eintrag unter dem Zeiger und Enter fügte etwas anderes ein als angezeigt. Die Maus wählt
  jetzt erst, wenn sie sich bewegt.

### Verbessert

- Import aus Notion: Callouts (`<aside>` mit Icon), Toggles (`<details>`) und Formeln (`$$…$$` als
  Block, `$…$` im Text) werden zu echten Blöcken statt zu rohem Text. Beträge wie "5 $ bis 10 $"
  bleiben normaler Text.
- Der Markdown-Export schreibt Callouts und Toggles im selben Format, sodass Export und erneuter
  Import nichts mehr verlieren. Ein `$` im Text wird dabei maskiert.
- CSV-Import (auch aus Notion): Beträge wie "$1,200.00", "1.234,50 €" oder "12 %" werden zu
  Zahlen-Spalten mit passendem Format, Zeiträume "Datum → Datum" behalten ihr Ende, und Werte mit
  führender Null wie Postleitzahlen bleiben Text.

### Update-Hinweise

- Keine Handarbeit nötig. Eine Datenbank-Migration ergänzt den Ansichtstyp "Feed"; sie läuft beim
  Update automatisch. Für Importe aus Notion mit Uhrzeiten gilt die Zeitzone aus
  `JOTION_TIMEZONE` (Standard: Europe/Berlin).

## [1.3.2] - 2026-12-11

### Neu

- Seitenleiste per Tastatur: Pfeiltasten wandern durch die Seiten, links und rechts klappen zu und
  auf, Enter öffnet. F2 oder Doppelklick benennt direkt in der Leiste um, Strg/⌘+D dupliziert,
  Strg/⌘+Shift+↑/↓ verschiebt unter Geschwistern und Strg/⌘+Entf legt die Seite in den Papierkorb.
  Der Hinweis danach hat "Rückgängig".
- Das Menü "⋯" einer Seite in der Seitenleiste hat jetzt auch Umbenennen, Duplizieren,
  "Verschieben nach …" und "In neuem Tab öffnen", mit dem Kürzel rechts daneben.
- Neue Tastenkürzel: Strg/⌘+Alt+N neue Seite, Strg/⌘+Shift+L hell und dunkel, Strg/⌘+L Link der
  Seite kopieren, Strg/⌘+Shift+D Seite duplizieren, Strg/⌘+Shift+U zur übergeordneten Seite,
  Strg/⌘+[ und ] zurück und vor. Die Übersicht (Strg/⌘+/) ist nach Allgemein, Seitenleiste und
  Editor gegliedert und zeigt auf dem Mac ⌘.
- Seitenmenü oben rechts und das Blatt auf dem Handy: Knöpfe für "Rückgängig" und
  "Wiederherstellen". Sie sind ausgegraut, wenn es nichts zu tun gibt, und das Menü bleibt offen.
- "Neue Seite" in der Seitenleiste öffnet einen Dialog wie in Notion: leere Seite oder leere
  Datenbank, bestehende Datenquellen mit kleiner Tabellen-Vorschau (legt eine verknüpfte Ansicht
  an) und Vorlagen mit Vorschau. Oben wählst du Privat oder Team und kannst suchen. Enter nimmt den
  ersten Treffer, ohne Treffer entsteht eine leere Seite mit dem Suchtext als Titel.
- Icon-Auswahl: neuer Reiter "Icons" mit über 7.000 Material Design Icons in zehn Farben, ein
  Suchfeld für Emojis und Icons (deutsch und englisch, "haus" findet auch das Icon "home"), alle
  Emojis nach Gruppen und eine Zeile "Zuletzt verwendet". Die Daten werden erst beim Öffnen geladen.
- Board: Die Spalte "Kein Wert" ist standardmäßig ausgeblendet. In den Ansichtsoptionen schaltet
  "Einträge ohne Wert anzeigen" sie wieder ein (auch für Swimlanes). Über das Spaltenmenü lässt sie
  sich pro Ansicht umbenennen.

### Behoben

- Der Textcursor (das "I") über Eingabefeldern und im Editor war im hellen Modus je nach System
  kaum zu sehen. Jotion zeichnet ihn jetzt selbst: dunkel mit hellem Rand, im dunklen Modus
  umgekehrt.
- Strg/⌘+D im Editor dupliziert den Block (bzw. alle markierten Blöcke). Das Blockmenü zeigte das
  Kürzel an, es war aber nicht verknüpft.
- Ein über das Slash-Menü eingefügter Block (z. B. eine Datenbank) blieb blau markiert, auch wenn
  man hineinklickte. Ein Klick in den Block hebt die Markierung jetzt auf.
- Menüs und Aufklappfenster (z. B. die Ansichtsoptionen) wurden am Fensterrand abgeschnitten oder
  ließen sich seitlich scrollen. Sie passen sich jetzt dem freien Platz an und scrollen bei Bedarf
  nur noch nach unten.

### Update-Hinweise

- Keine Handarbeit nötig. Es gibt keine Datenbank-Migration. Der neue Icon-Typ ist nur eine
  Erweiterung, bestehende Icons bleiben unverändert. Im Board ist die Spalte "Kein Wert" nach dem
  Update ausgeblendet; "Einträge ohne Wert anzeigen" in den Ansichtsoptionen holt sie zurück.

## [1.3.1] - 2026-12-11

### Neu

- Erwähnungen (`@`) bieten einen Abschnitt "Neue Seite": "Neue Unterseite" legt eine Unterseite
  der aktuellen Seite mit dem eingegebenen Titel an, "Neue Seite in Privat" eine private Seite.
  Die neue Seite wird gleich erwähnt.
- Datenbanken: Passen nicht alle Ansichts-Reiter in die Breite, erscheint "N weitere …" mit
  einer Liste aller Ansichten. Sie lässt sich durchsuchen und per Ziehen umsortieren, jede Ansicht
  hat ihr Menü (Umbenennen, Duplizieren, Löschen), unten steht "Neue Ansicht".
- Filter- und Sortier-Chips unter den Reitern wie in Notion: ein Chip je Filterregel
  ("Status: In Arbeit"), bei Gruppen ein Chip "N Regeln", dazu ein Chip für die Sortierung.
  Ein Klick öffnet nur diese Regel, "+ Filter" legt eine neue an, "Filter löschen" und
  "Sortierung löschen" räumen auf.
- Neue Ansichtsoptionen: senkrechte Linien in Tabellen ein- und ausblenden, alle Spalten
  umbrechen, Seitensymbol anzeigen und "Seiten öffnen in" (Seitenvorschau, Mittelfenster oder
  ganze Seite).
- Zeilenseiten wie in Notion: Ein Klick auf den Namen einer Eigenschaft wählt "Immer anzeigen",
  "Bei leerem Wert ausblenden" oder "Immer ausblenden" (gilt für alle Zeilen der Datenbank).
  Ausgeblendete Eigenschaften stecken unter "N weitere Eigenschaften". Darunter stehen
  "+ Eigenschaft hinzufügen" und "Kommentar hinzufügen". Eine leere Zeile zeigt "Drücke Enter für
  eine leere Seite oder erstelle eine Vorlage".
- Rückverweise: Unter dem Titel steht "N Rückverweise", aufklappbar zur Liste der Seiten, die
  diese Seite erwähnen oder verlinken. Seiten ohne Leserecht erscheinen nicht. Im Seitenmenü
  lässt sich das mit "Rückverweise anzeigen" ausschalten.
- Seitenleiste: Jeder Abschnitt (Favoriten, Kürzlich verwendet, Team, Privat, Geteilt) hat ein
  Menü "⋯" mit Sortieren (manuell, alphabetisch, zuletzt bearbeitet), Anzeigen (5, 10, 15, 20
  oder alle Einträge) und Abschnitt nach oben oder unten verschieben. Gekürzte Abschnitte enden
  mit "Mehr", das die ganze Liste mit Suche neben der Seitenleiste öffnet. Die Einstellungen
  bleiben im Browser gespeichert.
- Einbettungen (YouTube, Figma und andere) zeigen beim Darüberfahren den Anbieter, einen Knopf
  zum Öffnen im Browser und "Vergrößern" für ein großes Fenster.
- Zeitleiste: Abhängigkeiten zwischen Einträgen. "Abhängigkeiten" legt die Relation
  "Blockiert durch" (mit Gegenseite "Blockiert") an, danach verbindet man Einträge, indem man den
  Punkt am Balkenende auf einen anderen Balken zieht. Pfeile zeigen die Abhängigkeit, rot, wenn ein
  Eintrag vor dem Ende seines Vorgängers beginnt. Über der Heute-Linie steht das Datum im roten
  Kreis.
- Seitenmenü: "Rückgängig" und "Verschieben nach …" (Ziel über die Seitensuche).
- Handy und Tablet: Das Seitenmenü "⋯" öffnet ein Blatt von unten mit Schrift-Kacheln, Schaltern,
  "Rückgängig" und den Aktionen in Gruppen; nach unten wischen schließt es. Auch das "⋯" und das
  lange Drücken auf eine Seite in der Seitenleiste öffnen ein solches Blatt. Beim Schreiben sitzt
  über der Tastatur eine Leiste mit Block einfügen, Bild, Erwähnung, Fett, Kursiv, Kommentar,
  Rückgängig, Wiederholen und Tastatur schließen.

### Verbessert

- Sichtbares Klick-Feedback überall: Was beim Darüberfahren grau wird, wird beim Drücken sofort
  dunkler, blaue Knöpfe werden dunkelblau. Auf iPad und Handy bleibt der gedrückte Zustand auch
  bei kurzen Taps kurz sichtbar, der graue iOS-Kasten entfällt.
- Knöpfe, die auf den Server warten ("Neu", "+ Neue Seite", "Neue Seite" in der Seitenleiste und
  auf der Startseite), zeigen einen kleinen Kreisel und reagieren nicht doppelt. "Kopieren" beim
  öffentlichen Link zeigt kurz einen Haken.
- Aussehen näher an Notion: Notion-Farben für Text, Rahmen und Seitenleiste, Systemschrift wie in
  Notion, flache Knöpfe und Button-Blöcke ohne Verlauf, Menüs mit 28 px hohen Einträgen und
  Abschnittstiteln in Großbuchstaben, Karten im Board und in der Galerie mit weichem Schatten.
- Datenbanken: Ansichts-Reiter als graue Pille statt Unterstrich, Filter, Sortieren, Suche und
  Eigenschaften nur als Symbol (Text als Tooltip). Eine neue Tabelle zeigt
  "+ Eigenschaft hinzufügen" im Kopf.
- Schalter statt Häkchen in den Ansichtseinstellungen, beim öffentlichen Link, bei
  Automatisierungen, Integrationen und in der Benutzerverwaltung.

### Behoben

- Die Beschriftung von Bildern, Videos und Dateien wird beim Tippen gespeichert und geht nicht mehr
  verloren, wenn der Block vor dem Verlassen des Feldes neu aufgebaut wird.

### Update-Hinweise

- Keine Handarbeit nötig. Beim Start läuft automatisch eine Datenbank-Migration, die für
  Eigenschaften die Sichtbarkeit auf der Zeilenseite ergänzt (Standard: "Immer anzeigen").

## [1.3.0] - 2026-12-10

### Verbessert

- Notion-Import: Datenbanken, die in eine Seite eingebettet sind, werden wie in Notion als
  Inline-Datenbank an derselben Stelle eingefügt statt als eigene Unterseite. Neuere Notion-Exporte
  (Ordner ohne ID) landen im richtigen Seitenbaum, Einträge mit gleichem Titel bekommen ihren
  eigenen Inhalt, gekürzte Dateinamen werden zugeordnet, Datei-Spalten übernehmen die Anhänge und
  deutsche Datumsangaben wie "27. November 2026" werden erkannt. Datenbanken mit Datum bekommen
  zusätzlich eine Kalender-Ansicht.
- Seitenleiste: Inline-Datenbanken erscheinen nicht mehr als eigene Einträge, nur ihre Seite.
- Button-Block in Seiten: Legt die Automatisierung einen Eintrag an ("Zeile anlegen"), öffnet
  er sich direkt in der Seitenansicht, wie bei einem "+ Hausaufgabe"-Knopf in Notion. Der Knopf
  führt die Automatisierung dafür sofort aus statt über die Warteschlange.
- Button-Block sieht feiner aus: leicht gläserner Knopf mit Lichtkante und weichem Schatten,
  hebt sich beim Hovern und sinkt beim Klicken ein (hell und dunkel). Ein "+" am Anfang der
  Beschriftung wird zum Plus-Symbol, das Zahnrad erscheint nur beim Darüberfahren.
- Feineres Aussehen der ganzen Oberfläche: Menüs, Popover, Suche, Slash-Menü und Dialoge als
  Milchglas mit weichem Schatten und sanftem Einblenden, Akzent-Knöpfe mit leichtem Verlauf,
  einfache Knöpfe und Eingabefelder mit feiner Kontur und weichem Fokus-Ring. Hinter Dialogen
  wird die Seite leicht unscharf. Anmeldung, Registrierung und Einrichtung als Karte auf
  dezentem Hintergrund. Hell und dunkel, reduzierte Bewegung wird beachtet.
- Neues Layout der Seitenleiste wie in der Notion-App: oben runde Knöpfe für Profil,
  Startseite, Posteingang und Vorlagen, unten eine Suchleiste und ein Knopf für eine neue Seite.
  Das Profil-Menü bündelt Workspace wechseln, Einstellungen, Mitglieder, Papierkorb, Import,
  Feedback, Tastenkürzel, Darstellung, Sprache und Abmelden. Neu ist der Abschnitt "Kürzlich
  verwendet"; alle Abschnitte lassen sich einklappen.
- Kopfzeile einer Seite mit Knopf zum Ein- und Ausblenden der Seitenleiste (Strg \\) sowie
  Zurück und Vor. Auf Tablet und Handy ist "Teilen" ein Symbol.

### Behoben

- Nach dem Abmelden konnte die Anmeldeseite ein zweites Mal laden und die Eingaben leeren.
  Der Anmelden-Knopf ist außerdem erst aktiv, wenn die Seite fertig geladen ist.

### Update-Hinweise

- Keine Datenbank-Änderungen, das Update läuft ohne Handarbeit.
- Papierkorb, Einstellungen, Mitglieder, Import, Feedback, Darstellung und Sprache findest du jetzt
  im Profil-Menü: oben links in der Seitenleiste auf den runden Knopf mit deinem Anfangsbuchstaben
  tippen.
- In Seiten eingebettete Datenbanken stehen nicht mehr einzeln in der Seitenleiste, sondern nur
  noch auf ihrer Seite.

## [1.2.0] - 2026-12-10

### Neu

- Registrierung mit Freischaltung: Neue Personen legen auf der Anmeldeseite selbst ein Konto an,
  ein Admin schaltet es unter Einstellungen → Server frei oder lehnt es ab. Freigeschaltete Konten
  bekommen einen eigenen Workspace. Die Registrierung lässt sich dort auch ausschalten.
- Workspaces löschen: Owner löschen einen Workspace in den Workspace-Einstellungen. Er bleibt 30
  Tage unter Mein Konto wiederherstellbar und wird danach mit allen Seiten und Dateien endgültig
  gelöscht.
- Bedienung auf Handy und Tablet: Knöpfe, die am PC beim Drüberfahren erscheinen, sind auf
  Touch-Geräten immer sichtbar und größer. Langes Drücken auf eine Seite in der Seitenleiste öffnet
  ihr Menü, der Blockgriff im Editor steht am Block mit dem Cursor, Board- und Kalenderkarten
  lassen sich nach kurzem Halten ziehen.
- Home-Bildschirm: Jotion öffnet sich auf iPhone, iPad und Android vom Home-Bildschirm als eigene
  App ohne Browserleiste, mit passenden Symbolen und Abständen für Notch und Home-Leiste.
- Feedback: "Feedback senden" in der Seitenleiste schickt Vorschläge und Probleme an die Admins.
  Im Admin-Bereich lässt sich daraus ein vorausgefülltes GitHub-Issue öffnen, ohne Name und
  E-Mail.

### Update-Hinweise

- Datenbank-Änderungen laufen beim Update automatisch. Bestehende Konten gelten als freigeschaltet.
- Die Registrierung ist nach dem Update **an (mit Freischaltung)**: Wer die Adresse deiner Instanz
  kennt, kann ein Konto beantragen, kommt aber erst nach Freischaltung durch einen Admin hinein.
  Abschalten unter Einstellungen → Server → Registrierung.
- iPhone und iPad: In der App vom Home-Bildschirm einmal neu anmelden.

## [1.1.0] - 2026-12-09

### Neu

- Home-Assistant-App: Jotion mit vollem Funktionsumfang in einem Container für Home Assistant OS
  (amd64, aarch64), Zugriff über eine eigene Subdomain (z. B. per Cloudflare-Tunnel), Einstellungen
  in der App-Konfiguration, Sicherungen nach `/share/jotion/backups`, Wiederherstellen über die
  Option "Sicherung wiederherstellen", automatische Sicherung vor Updates. Anleitung im Wiki.

### Behoben

- Release-Builds für ARM laufen auf echten ARM-Rechnern statt in Emulation. Unter Emulation
  stürzte der Build des API-Images ab und hing.
- Die Images enthalten kein npm mehr (wird zur Laufzeit nicht gebraucht). Damit entfällt die
  kritische Sicherheitsmeldung zu cross-spawn (CVE-2026-137199) aus dem Basis-Image.

## [1.0.1] - 2026-11-09

### Neu

- Installation mit einem Befehl, ohne Git und ohne Quellcode:
  `curl -fsSL https://raw.githubusercontent.com/xwumps/jotion/main/scripts/install.sh | bash`.
  Jedes Release enthält dafür das Paket `jotion-<Version>.tar.gz` mit Compose-Datei und Skripten;
  `scripts/update.sh` aktualisiert solche Installationen über dieses Paket.
- `scripts/init.sh` funktioniert auch ohne `openssl`.

### Behoben

- API-Tokens mit dem Recht "nur lesen" dürfen Datenbanken abfragen (Zeilen, Berechnungen,
  Diagramme, Gruppen). Bisher wurden diese Abfragen mit 403 abgelehnt.

## [1.0.0] - 2026-11-09

### Neu

- Erstes Release mit allen Phasen der Roadmap: Seiten mit Block-Editor und Echtzeit-Bearbeitung,
  Datenbanken mit Tabelle, Board, Liste, Galerie, Kalender, Zeitleiste und Diagrammen, Relationen,
  Rollups und Formeln, Dashboard, Vorlagen und Automatisierungen, Teilen mit Rechten, Kommentare und
  Seitenhistorie, Integrationen (iCal, CalDAV, IServ, iCloud, Nextcloud, WebDAV, Google, Microsoft
  365, Dropbox, Telegram), Import und Export, REST-API mit Tokens, Admin-Bereich, Metriken.
- Sicherungen werden mit einem aus `JOTION_MASTER_KEY` abgeleiteten Schlüssel verschlüsselt;
  `scripts/restore.sh --verify` prüft eine Sicherung, ohne sie einzuspielen.
- Fertige Images für x86 (amd64) und ARM (arm64) in der GitHub Container Registry; Update mit
  `scripts/update.sh` lädt sie statt selbst zu bauen.
- Hinweis auf neue Versionen im Admin-Bereich (abschaltbar mit `JOTION_UPDATE_CHECK=false`).

### Update-Hinweise

- Der Backup-Dienst hat jetzt ein eigenes Image (`jotion/backup`), statt Skripte aus dem Repository
  einzubinden. Beim ersten Update wird es gebaut oder geladen.
