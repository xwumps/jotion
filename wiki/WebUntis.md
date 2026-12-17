# WebUntis

Jotion holt deinen Stundenplan aus WebUntis: Fächer, Stunden mit Zeit, Stunde, Lehrkraft und Raum, Entfall und Vertretungen, Ferien und, falls deine Schule es freigibt, Klausuren. Hausaufgaben, Klausuren und Noten trägst du selbst in Jotion ein und verknüpfst sie mit Stunden und Fächern. Jotion schreibt nie etwas nach WebUntis zurück.

Jede Person verbindet ihr eigenes WebUntis-Konto. Das Passwort liegt verschlüsselt mit dem `JOTION_MASTER_KEY` in der Datenbank und wird nie angezeigt.

## Verbinden

1. WebUntis im Browser öffnen, die eigene Schule suchen und auf der Anmeldeseite die **Adresse aus der Adresszeile kopieren**. Sie sieht etwa so aus: `https://beispiel.webuntis.com/WebUntis/?school=beispiel-gymnasium#/basic/login`. Wichtig ist der Teil `school=…`.
2. In Jotion: Einstellungen → **Integrationen** → "Hinzufügen" → **WebUntis**.
3. Adresse, Benutzername und Passwort eintragen und "Verbindung testen". Gezeigt werden die Quellen **Fächer**, **Stundenplan**, **Ferien** und, wenn deine Schule sie freigibt, **Klausuren**.
4. Je Quelle eine Ziel-Datenbank anlegen lassen. Für Stunden legt Jotion passende Spalten an: Zeit, Stunde, Fach, Status, Lehrkraft, Raum, "Statt Lehrkraft", "Statt Raum", Vertretungstext und Info.

Was nicht geht: Konten, die sich über die Schule (Single Sign-on, z. B. über ein Schulportal) oder mit Zwei-Faktor-Anmeldung anmelden. Dafür bietet WebUntis keinen Zugang mit Passwort über die offizielle Schnittstelle. Eltern-Konten ohne eigenen Stundenplan werden ebenfalls nicht unterstützt; es braucht ein Schüler- oder Klassenkonto.

## Was übernommen wird

| Quelle      | Inhalt                                                                                                                                                                                                                               | Zeitraum (Standard)                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Fächer      | Name, Kürzel, Farbe aus Untis und die Lehrkraft, die das Fach meistens unterrichtet. Nur Fächer aus deinem Stundenplan                                                                                                               | wie der Stundenplan, nie gelöscht    |
| Stundenplan | Jede Stunde mit Zeit, Nummer der Stunde, Fach, Lehrkraft, Raum, Klasse und Status (Normal, Entfall, Vertretung, Raumänderung, Zusatzstunde, Prüfung), dazu ursprüngliche Lehrkraft und ursprünglicher Raum, Vertretungstext und Info | 1 Woche zurück, 5 Wochen voraus      |
| Ferien      | Ferien und freie Tage als ganztägige Zeiträume                                                                                                                                                                                       | alle, die die Schule eingetragen hat |
| Klausuren   | Fach, Art (z. B. Klassenarbeit), Zeit und Text, nur wenn deine Schule das für dein Konto freigibt                                                                                                                                    | 1 Monat zurück, 6 Monate voraus      |

Den Zeitraum kannst du je Quelle in den Einstellungen der Quelle ändern.

**Stunden mit ihrem Fach verknüpfen:** In der Stunden-Datenbank ein Property vom Typ Relation auf die Fächer-Datenbank anlegen und im Mapping der Quelle "Stundenplan" das Feld **Fach (Kürzel, für Relationen)** darauf legen, verknüpft mit Einträgen aus "Fächer". Jotion gleicht dann immer zuerst die Fächer ab und verbindet jede Stunde mit ihrem Fach (auch die Gegenseite, z. B. "Stunden" im Fach).

## Wie aktuell

- Abgleich alle 15 Minuten bis 24 Stunden (je Verbindung einstellbar) oder mit "Jetzt synchronisieren".
- Jotion fragt zuerst, ob die Schule seit dem letzten Abruf neue Daten eingespielt hat. Wenn nicht, lädt es den Stundenplan höchstens alle 30 Minuten neu. So bleibt die Last für den Schulserver klein.
- Eine Stunde, die aus dem Plan verschwindet, wird nach der eingestellten Richtlinie markiert, archiviert oder in den Papierkorb gelegt. Hängen eigene Einträge an ihr (etwa eine Hausaufgabe), wird sie nur als entfernt markiert.
- Stunden werden über Datum, Beginn und Fach-Kürzel wiedererkannt, nicht über die internen Nummern von Untis (die sich bei jedem Import der Schule ändern können). Eigene Notizen auf der Seite einer Stunde bleiben erhalten.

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
