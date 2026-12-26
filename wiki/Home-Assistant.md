# Home Assistant

Jotion gibt es als App für Home Assistant OS (früher "Add-on"). Die App enthält den vollen Funktionsumfang der Docker-Installation in einem Container: Datenbank, Redis, Server, Hintergrund-Dienst, Oberfläche, Sicherungen und denselben Reverse Proxy mit Sicherheits-Headern. Unterstützt werden x86 (amd64) und ARM (aarch64).

## Installieren

1. In Home Assistant: **Einstellungen → Apps → App-Store**, oben rechts **⋮ → Repositorys**.
2. `https://github.com/xwumps/jotion` hinzufügen und schließen.
3. **Jotion** im App-Store suchen und **Installieren**.
4. Im Reiter **Konfiguration** die **Öffentliche Adresse** eintragen (siehe unten) und speichern.
5. **Starten**. Im Reiter **Protokoll** steht beim ersten Start der **Master Key**: sicher aufbewahren (Passwortmanager). Ohne ihn lassen sich Sicherungen nicht einspielen und gespeicherte Zugangsdaten von Integrationen nicht mehr lesen.

## Eigene Subdomain über einen Cloudflare-Tunnel

Beispiel: Home Assistant läuft unter `hass.example.com` über die App **Cloudflared**, Jotion soll unter `jotion.example.com` erreichbar sein. Einen Port am Router oder am Host braucht es dafür nicht.

1. In der Jotion-App als **Öffentliche Adresse** `https://jotion.example.com` eintragen.
2. Den **Hostnamen** der Jotion-App ablesen: auf der Info-Seite der App, zum Beispiel `abcd1234-jotion`.
3. In der App **Cloudflared** im Reiter **Konfiguration** unter **Zusätzliche Hosts** ergänzen (im YAML-Modus):

   ```yaml
   additional_hosts:
     - hostname: jotion.example.com
       service: http://abcd1234-jotion:80
   ```

4. Cloudflared neu starten. Cloudflared legt den DNS-Eintrag für die Subdomain selbst an.
5. `https://jotion.example.com` öffnen und Jotion einrichten. Die erste Person wird Owner und Admin.

Jotion funktioniert nur über die eingetragene öffentliche Adresse: Anmeldung (sichere Cookies), Echtzeit-Bearbeitung und Einladungslinks hängen daran. Auch zu Hause also `https://jotion.example.com` verwenden.

## Nur im lokalen Netz

Ohne Tunnel: im Reiter **Netzwerk** einen Port eintragen (z. B. `8099`) und als öffentliche Adresse `http://<IP von Home Assistant>:8099` setzen.

## Einstellungen

Alle Einstellungen der Docker-Installation gibt es auch in der App, im Reiter **Konfiguration** (optionale über "Nicht verwendete optionale Konfigurationsoptionen anzeigen"):

| Option                                               | Entspricht                                        | Bedeutung                                        |
| ---------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| Öffentliche Adresse                                  | `JOTION_PUBLIC_URL`                               | Adresse im Browser                               |
| Sprache                                              | `JOTION_DEFAULT_LOCALE`                           | Sprache für neue Konten                          |
| Höchstgröße für Uploads                              | `JOTION_MAX_UPLOAD_MB`                            |                                                  |
| Erlaubte Adressen im eigenen Netz                    | `JOTION_SSRF_ALLOWLIST`                           | z. B. Nextcloud im Heimnetz                      |
| Weitere erlaubte Adressen                            | `JOTION_ALLOWED_ORIGINS`                          |                                                  |
| Google, Microsoft, Dropbox                           | `JOTION_GOOGLE_CLIENT_ID` usw.                    | OAuth-Apps, siehe [Integrationen](Integrationen) |
| Token für Metriken                                   | `JOTION_METRICS_TOKEN`                            | Prometheus unter `/api/metrics`                  |
| Auf neue Versionen hinweisen                         | `JOTION_UPDATE_CHECK`                             |                                                  |
| Sicherungen (Uhrzeit, Verschlüsselung, Aufbewahrung) | `JOTION_BACKUP_*`                                 | siehe unten                                      |
| Master Key übernehmen, Frühere Master Keys           | `JOTION_MASTER_KEY`, `JOTION_MASTER_KEY_PREVIOUS` | Umzug, Schlüsselwechsel                          |
| Sicherung wiederherstellen                           | `scripts/restore.sh`                              | siehe unten                                      |

Die Zeitzone übernimmt die App aus Home Assistant.

## Geräte in Jotion bedienen

Die App **Zuhause** (Apps → Zuhause) zeigt Geräte aus Home Assistant in Jotion. Das geht mit jeder Installation von Jotion, nicht nur mit der App für Home Assistant. Jede Person verbindet ihr eigenes Zuhause, andere sehen davon nichts.

### Verbinden

1. In Home Assistant links unten auf deinen Namen klicken, Reiter **Sicherheit**, ganz unten **Langlebige Zugangstoken → Token erstellen**.
2. In Jotion unter **Apps → Zuhause** die Adresse (zum Beispiel `http://192.168.1.10:8123`) und das Token eintragen.
3. **Geräte auswählen**: Suche nach Name, Raum oder Art. Nur Ausgewähltes lässt sich über Jotion bedienen.

Das Token liegt verschlüsselt auf dem Server und wird nie an den Browser zurückgegeben. Räume verrät Home Assistant nur, wenn das Token zu einem Konto mit Admin-Rechten gehört; ohne geht alles andere trotzdem.

**Adresse im eigenen Netz freigeben:** Jotion ruft aus Sicherheitsgründen nur öffentliche Adressen ab. Steht Home Assistant im Heimnetz, trägt die Person, die den Server betreibt, genau diese Adresse ein und startet Jotion neu:

- Docker: in der `.env` `JOTION_SSRF_ALLOWLIST=192.168.1.10`, danach `docker compose up -d`. Mehrere Einträge mit Komma trennen.
- Home-Assistant-App: Reiter **Konfiguration**, **Erlaubte Adressen im eigenen Netz**. Dort ist Home Assistant auch als `homeassistant` erreichbar: in Jotion `http://homeassistant:8123` verwenden und `homeassistant` freigeben.

Möglichst nur die eine Adresse eintragen, nicht das ganze Netz: Die Freigabe gilt für alle Konten auf dem Server. Namen mit `.local` kennt der Server oft nicht, dann hilft die IP-Adresse.

**Ohne Token:** Läuft Jotion als App in Home Assistant, können sich Admins von Jotion mit einem Klick verbinden, ganz ohne Token und Freigabe. Wer die Admin-Rechte verliert, verliert auch diesen Zugang.

### Bedienen

| Art                        | Was geht                                              |
| -------------------------- | ----------------------------------------------------- |
| Licht                      | an, aus, Helligkeit                                   |
| Schalter, Ventilator       | an, aus                                               |
| Szene, Skript              | auslösen                                              |
| Rollladen                  | öffnen, schließen, Stopp, Position                    |
| Heizung                    | Solltemperatur in den Grenzen des Geräts              |
| Medien                     | Wiedergabe, Pause, vor, zurück, Lautstärke            |
| Sensor                     | Wert mit Verlauf der letzten 24 Stunden               |
| Wetter, Person, Melder     | nur ansehen                                           |
| Schloss, Alarmanlage, Tore | nur ansehen, mit Absicht: Dafür Home Assistant öffnen |

- **Anpassen** ordnet Geräte und Räume. Der Stern macht ein Gerät zum Favoriten.
- **Startseite**: Deine Favoriten (ohne Favoriten die ersten sechs Geräte) erscheinen von selbst, ausblenden unter Einstellungen → Darstellung. Dazu gibt es eine Karte: im Dashboard "Bearbeiten → Widget hinzufügen → Zuhause". Die Karte zeigt deine Favoriten, in einem geteilten Dashboard sieht jede Person ihre eigenen.
- **Fokus-Timer**: Unten auf der Seite (und beim [Fokus-Timer](Apps)) wählst du eine Szene oder ein Skript für Beginn und Ende einer Fokus-Phase. Jotion löst sie im Browser aus, in dem der Timer läuft; ist er beim Ende geschlossen, passiert nichts.
- Der Stand wird alle zehn Sekunden aktualisiert, solange der Tab sichtbar ist.

Meldet Jotion "Zugriff abgelehnt", wurde das Token in Home Assistant gelöscht: neues Token erstellen und noch einmal verbinden, die Auswahl bleibt erhalten.

## Termine in Home Assistant

Mit einem [Kalender-Abo](Integrationen) erscheinen Termine und Stundenplan aus Jotion als Kalender in Home Assistant, zum Beispiel für eine Karte oder eine Automation ("Wecker eine Stunde vor der ersten Stunde").

1. In Jotion: Einstellungen → Integrationen → "Kalender-Abo" → Adresse erstellen und kopieren.
2. In Home Assistant: Einstellungen → Geräte & Dienste → Integration hinzufügen → **Remote Calendar**, Namen vergeben und die Adresse einfügen.

Home Assistant muss die Adresse aus "Öffentliche Adresse" erreichen können. Aufgaben anlegen geht mit einem `rest_command` an die [REST-API](REST-API).

## Sicherungen

- Täglich zur eingestellten Uhrzeit, verschlüsselt mit dem Master Key, in `/share/jotion/backups`. Dieser Ordner ist über die Apps **File editor**, **Samba** oder **Studio Code Server** erreichbar.
- **Jetzt sichern** im Admin-Bereich von Jotion (Einstellungen → Server).
- Vor jedem Update der App legt Jotion automatisch eine Sicherung an (Anlass `pre-update`).
- **Home-Assistant-Sicherungen** enthalten die App mit Datenbank und Dateien. Während einer solchen Sicherung hält Home Assistant die App kurz an, damit die Datenbank konsistent gesichert wird. Den Ordner `share` in die Sicherung aufnehmen, wenn die Jotion-Sicherungen mitgesichert werden sollen.

### Wiederherstellen

1. Im Reiter **Konfiguration** bei **Sicherung wiederherstellen** `latest` oder einen Dateinamen eintragen, zum Beispiel `jotion-20261209-031500-auto.tar`.
2. Speichern und die App neu starten.

Jotion spielt die Sicherung vor dem Start ein und leert die Option danach automatisch. Alle aktuellen Daten werden ersetzt. Eine ältere Sicherung wird anschließend durch die Migrationen auf den aktuellen Stand gebracht. Eine Sicherung einer neueren Version wird abgelehnt.

### Umzug von einer Docker-Installation

1. Auf dem alten Rechner `bash scripts/backup.sh` ausführen und das Archiv nach `/share/jotion/backups` kopieren.
2. In der App den alten `JOTION_MASTER_KEY` bei **Master Key übernehmen** eintragen und bei **Sicherung wiederherstellen** den Dateinamen.
3. App starten. Danach die Option **Master Key übernehmen** stehen lassen, sie gilt weiter.

## Updates

Neue Versionen erscheinen in Home Assistant wie bei jeder App (**Einstellungen → Apps → Jotion → Aktualisieren**). Vor der Aktualisierung legt Jotion selbst eine Sicherung an; zusätzlich bietet Home Assistant eine eigene Sicherung an. Migrationen laufen automatisch beim Start.

## Fehlersuche

- **Protokoll** der App: alle Dienste schreiben dorthin (Datenbank, Server, Oberfläche, Sicherungen).
- **"Fremder Ursprung" beim Speichern** oder Editor bleibt bei "Verbinde …": Die Adresse im Browser stimmt nicht mit der öffentlichen Adresse überein.
- **Seite nicht erreichbar über die Subdomain**: In Cloudflared den Hostnamen der Jotion-App mit `:80` prüfen und Cloudflared neu starten.
