# Integrationen

Integrationen holen Termine, Aufgaben, Mails, Dateien und Nachrichten aus anderen Diensten als Zeilen in eine Jotion-Datenbank und halten sie aktuell. Jede Person verbindet ihre eigenen Konten.

## Verbindung anlegen

1. Einstellungen → **Integrationen** → "Hinzufügen" und Dienst wählen.
2. Zugangsdaten eingeben (oder bei Google, Microsoft und Dropbox anmelden) und "Verbindung testen".
3. Je Quelle (Kalender, Aufgabenliste, Ordner …) eine Ziel-Datenbank wählen oder neu anlegen lassen.
4. **Mapping**: welches Feld in welches Property kommt, mit Vorschau der ersten 10 Einträge. Vorlagen wie `{{categories}}: {{title}}` sind möglich.
5. Synchronisierung alle 15 Minuten bis 24 Stunden oder nur von Hand ("Jetzt synchronisieren").

## Wie synchronisiert wird

- **Nur lesend**: Jotion holt Daten, schreibt aber nie zurück.
- **Keine Dubletten**: Einträge werden über ihre ID beim Dienst wiedererkannt.
- **Lokale Änderungen**: je Feld einstellbar, ob die Quelle gewinnt, deine Änderung erhalten bleibt oder der Wert nur einmal übernommen wird. Widersprüche erscheinen als Konflikt mit "Quelle übernehmen" oder "Lokal behalten".
- **Gelöscht in der Quelle**: Zeile nur als entfernt markieren, archivieren oder in den Papierkorb legen (einstellbar). Hängen eigene Einträge an der Zeile (etwa eine Hausaufgabe, die per Relation auf eine Stunde zeigt), wird sie nur als entfernt markiert, damit nichts verloren geht. Beim Trennen einer Verbindung bleiben die Zeilen erhalten oder werden archiviert, gelöscht werden sie nie.
- **Relationen zwischen Quellen**: Liefert ein Dienst mehrere zusammenhängende Listen (z. B. Fächer und Stunden), kann ein Relation-Property im Mapping Einträge einer anderen Quelle derselben Verbindung verknüpfen ("verknüpft mit Einträgen aus …"). Jotion gleicht die verknüpfte Quelle dann immer zuerst ab, damit ihre Zeilen schon existieren; eine zweiseitige Relation wird auf der Gegenseite mitgepflegt.
- **Verlauf** zeigt jeden Lauf mit Zahlen und Fehlern je Eintrag.
- Bei falschen Zugangsdaten geht die Verbindung auf "Fehler" und pausiert, bis neue Daten gespeichert sind. Nach 5 Fehlschlägen in Folge pausiert sie ebenfalls.
- Zugangsdaten liegen verschlüsselt mit dem `JOTION_MASTER_KEY` in der Datenbank.

## Dienste

### Kalender und Aufgaben

| Dienst               | Anmeldung                                                                                 | Hinweise                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **iCal-Feed**        | Adresse (`https://`, `webcal://`), optional Benutzer und Passwort                         | z. B. Schulferien, Abfallkalender, Feeds anderer Programme                                 |
| **CalDAV**           | Server-Adresse, Benutzer, Passwort                                                        | Termine und Aufgaben (VTODO), z. B. Radicale, Baïkal, mailbox.org                          |
| **IServ**            | Adresse der Schule, IServ-Konto                                                           | Kalender und Aufgaben über CalDAV. Ein Test gegen eine echte IServ-Instanz steht noch aus. |
| **Apple iCloud**     | Apple-ID und **app-spezifisches Passwort** (appleid.apple.com → Anmeldung und Sicherheit) | Kalender und Erinnerungen                                                                  |
| **Nextcloud**        | Adresse, Benutzer, **App-Passwort** (Nextcloud → Einstellungen → Sicherheit)              | Kalender, Aufgaben und Dateien eines Ordners                                               |
| **Google Kalender**  | Google-Anmeldung                                                                          | siehe OAuth unten                                                                          |
| **Outlook-Kalender** | Microsoft-Anmeldung                                                                       | Microsoft 365 und Outlook.com                                                              |

Wiederholte Termine werden als Einzeltermine oder als eine Zeile übernommen (einstellbar), Zeitzonen und ganztägige Termine bleiben korrekt.

### Jotion in deiner Kalender-App (Abo)

Umgekehrt geht es auch: Kalender-Apps können Termine aus Jotion lesen, zusammen mit dem Stundenplan.

1. Einstellungen → **Integrationen** → "Kalender-Abo", oder im Menü "…" einer Datenbank "Kalender abonnieren".
2. "Alle meine Termine" oder eine Datenbank mit Datumsspalte wählen, einen Namen vergeben (am besten je Gerät ein Abo) und "Adresse erstellen".
3. Die Adresse kopieren, sie wird **nur einmal** angezeigt.

| App                 | So geht es                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **iPhone, Mac**     | "In Kalender öffnen" antippen, oder Kalender → Kalender → Hinzufügen → Kalenderabonnement hinzufügen                                                                      |
| **Google Kalender** | Am Computer: Weitere Kalender → "+" → Per URL. Der Server muss aus dem Internet erreichbar sein; Google bestimmt selbst, wie oft es nachsieht (oft nur alle paar Stunden) |
| **Thunderbird**     | Kalender → Neuer Kalender → Im Netzwerk → Adresse einfügen                                                                                                                |
| **Home Assistant**  | Einstellungen → Geräte & Dienste → Integration hinzufügen → "Remote Calendar" ([mehr](Home-Assistant))                                                                    |

- Das Abo ist nur lesend und reicht von 180 Tagen zurück bis zwei Jahre voraus. Apps fragen etwa alle 15 Minuten nach, viele seltener.
- Erledigtes steht mit "✓" davor, entfallene Stunden heißen "Entfällt: …" und gelten als abgesagt. To-dos in Seiten sind nicht dabei.
- **Wer die Adresse kennt, sieht die Termine.** Sie zeigt immer nur, was du selbst gerade sehen darfst, und lässt sich in der Liste jederzeit widerrufen. Neue Adresse nötig? Einfach eine neue erstellen und die alte widerrufen.

### Schule

| Dienst       | Anmeldung                                                  | Hinweise                                                                                                                                     |
| ------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **WebUntis** | Adresse der Anmeldeseite der Schule, Benutzer und Passwort | Fächer, Stundenplan mit Entfall und Vertretungen, Ferien, Klausuren (falls freigegeben), über die offizielle Schnittstelle. [Mehr](WebUntis) |

### Mails

| Dienst                      | Was                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| **Gmail**                   | Posteingang oder markierte Nachrichten (Betreff, Absender, Datum, Vorschau, gelesen), höchstens 200 |
| **Outlook / Microsoft 365** | Posteingang der letzten 30 Tage                                                                     |

Es werden nur Metadaten übernommen, keine Mail-Inhalte und keine Anhänge.

### Dateien

| Dienst                                      | Was                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| **Google Drive**, **OneDrive**, **Dropbox** | Dateien eines Ordners als Zeilen (Name, Pfad, Größe, Typ, geändert, Link) |
| **WebDAV**                                  | beliebiger WebDAV-Ordner, zum Beispiel IServ-Dateien                      |
| **Nextcloud**                               | Dateien eines Ordners                                                     |

Auch hier nur Metadaten, keine Dateiinhalte.

### Telegram

1. Bei Telegram mit **@BotFather** einen Bot anlegen und das Token kopieren.
2. In Jotion eine Telegram-Verbindung anlegen, Token eintragen und die **erlaubten Absender** (Benutzername oder Nutzer-ID) angeben.
3. Nachrichten erlaubter Absender an den Bot werden zu Zeilen, zum Beispiel als schnelle Aufgaben-Inbox. Nachrichten anderer werden verworfen.

Jotion fragt neue Nachrichten selbst ab und braucht dafür keine öffentliche Adresse. Umgekehrt kann eine [Automatisierung](Vorlagen-und-Automatisierungen) über denselben Bot Nachrichten senden.

## OAuth-Apps für Google, Microsoft und Dropbox

Weil Jotion selbst gehostet ist, braucht jede Instanz eigene OAuth-Apps. Das richtet einmal der Admin ein. Ohne App ist der Dienst in der Auswahl ausgegraut.

Rückleitungs-URL (überall exakt so eintragen):

```
<JOTION_PUBLIC_URL>/api/integrations/oauth/callback
```

**Google** (console.cloud.google.com → APIs und Dienste)

1. Google Calendar API, Gmail API und Google Drive API aktivieren.
2. OAuth-Zustimmungsbildschirm mit den Bereichen `calendar.readonly`, `gmail.readonly`, `drive.metadata.readonly`. Im Testmodus die eigenen Konten als Testnutzer eintragen (für den privaten Gebrauch ausreichend).
3. Anmeldedaten → OAuth-Client-ID → Typ "Webanwendung", Rückleitungs-URL eintragen.
4. In der `.env`: `JOTION_GOOGLE_CLIENT_ID`, `JOTION_GOOGLE_CLIENT_SECRET`.

**Microsoft** (entra.microsoft.com → App-Registrierungen)

1. Neue Registrierung, Plattform "Web" mit der Rückleitungs-URL.
2. Delegierte API-Berechtigungen: `Calendars.Read`, `Mail.Read`, `Files.Read`, `offline_access`, `User.Read`.
3. Zertifikate und Geheimnisse → neuer geheimer Clientschlüssel.
4. In der `.env`: `JOTION_MICROSOFT_CLIENT_ID`, `JOTION_MICROSOFT_CLIENT_SECRET` und `JOTION_MICROSOFT_TENANT` (`common` für private und Organisationskonten, `consumers`, `organizations` oder eine Mandanten-ID).

**Dropbox** (dropbox.com/developers/apps)

1. App mit Zugriff "Full Dropbox" oder "App folder".
2. Berechtigungen `account_info.read` und `files.metadata.read`, Redirect-URI eintragen.
3. In der `.env`: `JOTION_DROPBOX_CLIENT_ID` (Secret optional).

Danach `docker compose up -d`. Abgelaufene Zugriffe erneuert Jotion selbst. Widerruft jemand die Freigabe beim Anbieter, zeigt die Verbindung "Neu anmelden".

## Server im eigenen Netz

Aus Sicherheitsgründen ruft Jotion nur öffentliche Adressen ab. Eine Nextcloud, ein CalDAV-Server oder ein iCal-Feed im Heimnetz muss in der `.env` freigegeben werden:

```
JOTION_SSRF_ALLOWLIST=nextcloud.lan,192.168.1.0/24
```
