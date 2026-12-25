# Updates

Jotion aktualisiert sich nie von selbst. Ein Update kann Änderungen an der Datenbank enthalten, deshalb startet es immer ein Admin, wenn er Zeit hat nachzusehen. Das geht per Knopf im Admin-Bereich oder mit `scripts/update.sh` auf dem Server.

| Jotion läuft …         | So aktualisieren                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| mit Docker             | "Jetzt aktualisieren" unter Einstellungen → Server, oder `scripts/update.sh` (siehe unten) |
| als Home-Assistant-App | in Home Assistant: Einstellungen → Apps → Jotion → Aktualisieren                           |

`install.sh` ist nur für die erste Installation und wird zum Aktualisieren nicht gebraucht.

## Erfahren, dass es ein Update gibt

- Der Admin-Bereich (Einstellungen → Server) zeigt "Jotion x.y.z ist verfügbar" mit Link zu den Änderungen. Dafür fragt der Server von selbst höchstens einmal am Tag die öffentliche Release-Liste auf GitHub ab, und nur, wenn ein Admin den Bereich öffnet. "Nach Updates suchen" fragt sofort. Abschalten mit `JOTION_UPDATE_CHECK=false`.
- Auf GitHub: [Releases](https://github.com/xwumps/jotion/releases) (oben rechts "Watch" → "Custom" → "Releases" für E-Mails).
- Was sich geändert hat und ob etwas zu beachten ist, steht im [CHANGELOG](https://github.com/xwumps/jotion/blob/main/CHANGELOG.md) unter "Update-Hinweise".

## Update aus dem Admin-Bereich

Ab Version 1.3.13 geht ein Update ohne Shell:

1. Einstellungen → Server öffnen. Bei einer neuen Version steht dort "Jotion x.y.z ist verfügbar".
2. "Jetzt aktualisieren" wählen und bestätigen.
3. Jotion sichert zuerst, lädt dann die neue Version und startet neu. Das dauert meist ein paar Minuten, in denen niemand Jotion nutzen kann. Der Admin-Bereich zeigt den Fortschritt und lädt neu, sobald die neue Version läuft.

Schlägt das Update fehl, zeigt der Admin-Bereich die Meldung und das Protokoll. Jotion läuft dann in der Regel auf der bisherigen Version weiter (die neue Version wird erst eingetragen, wenn ihre Images geladen sind). Die Sicherung vor dem Update liegt bei den Sicherungen (Anlass "vor Update").

Voraussetzungen:

- Installation mit Docker Compose und fertigen Images (per `install.sh` oder mit `JOTION_IMAGE_PREFIX`). Wer die Images selbst baut, aktualisiert weiter mit `scripts/update.sh`.
- Der Dienst `updater` läuft (er gehört ab 1.3.13 zur `compose.yml`). Das erste Update auf 1.3.13 geht deshalb noch einmal über `scripts/update.sh`, danach per Knopf.
- In der Home-Assistant-App aktualisiert Home Assistant selbst (Einstellungen → Apps → Jotion).

So funktioniert es: Die API legt die gewünschte Versionsnummer in einem gemeinsamen Volume ab. Der Dienst `updater` nimmt nur Versionsnummern der Form `1.2.3` an und startet dafür `scripts/update.sh` in einem eigenen, kurzlebigen Container (weil das Update auch den Dienst selbst neu startet). Er braucht dafür Zugriff auf den Docker-Socket und den Projektordner. Wer das nicht möchte, setzt in der `.env` `JOTION_WEB_UPDATE=false`; dann bleibt nur der Weg über die Shell.

## Update mit dem Skript

Auf dem Server in den Jotion-Ordner wechseln, zum Beispiel:

```bash
cd /opt/jotion
```

Dort das Update starten (als root oder wenn Docker kein `sudo` braucht, ohne `sudo`):

```bash
sudo bash scripts/update.sh
```

Ordner unbekannt? Dieser Befehl zeigt ihn in der Spalte "CONFIG FILES":

```bash
sudo docker compose ls
```

Das Skript

1. legt eine Sicherung an (Anlass `pre-update`),
2. holt den neuen Stand:
   - **installiert per `install.sh`**: lädt die Betriebsdateien des neuesten Releases (Compose-Datei, Skripte), trägt `JOTION_VERSION` ein und lädt die Images. Die `.env` bleibt unverändert.
   - **Git-Kopie mit fertigen Images** (`JOTION_IMAGE_PREFIX` gesetzt): wechselt auf den Tag des Releases, trägt `JOTION_VERSION` ein und lädt die Images,
   - **eigener Build**: `git pull` und Images neu bauen,
3. startet alle Dienste. Der Dienst `migrate` passt die Datenbank vorher an.

Eine bestimmte Version statt der neuesten: `bash scripts/update.sh 1.2.0`.

Ist Jotion schon aktuell, meldet das Skript das und ändert nichts.

## Zurück auf die alte Version

Migrationen laufen nur vorwärts. Zurück geht es deshalb über die Sicherung vor dem Update:

1. Alte Version starten: `bash scripts/update.sh <alte Version>` (mit fertigen Images) bzw. `git checkout <alter Stand>` und `docker compose up -d --build` (eigener Build).
2. Sicherung vor dem Update einspielen: `bash scripts/restore.sh --list` zeigt sie (Name endet auf `-pre-update.tar`), dann `bash scripts/restore.sh <Name>`.

Änderungen seit dem Update gehen dabei verloren.

## Von eigenem Build auf fertige Images wechseln

In der `.env` `JOTION_IMAGE_PREFIX=ghcr.io/xwumps/jotion` setzen und `bash scripts/update.sh` ausführen. Daten bleiben erhalten.

## Für Maintainer: Release erstellen

1. Änderungen in `CHANGELOG.md` unter `## [Unveröffentlicht]` sammeln.
2. `bash scripts/release.sh 1.2.0` setzt die Versionen, macht aus "Unveröffentlicht" den Abschnitt `[1.2.0]` und legt Commit und Tag an. Commit per Pull Request nach `main` bringen.
3. Tag veröffentlichen: `git push origin v1.2.0`, oder auf GitHub unter Releases → "Draft a new release" den Tag `v1.2.0` auf `main` anlegen und veröffentlichen.
4. Der Workflow "Release" baut die Images für x86 und ARM (etwa 20 bis 40 Minuten), veröffentlicht sie unter `ghcr.io/xwumps/jotion/<dienst>`, füllt das Release mit dem Text aus dem CHANGELOG und hängt das Paket `jotion-<Version>.tar.gz` mit den Betriebsdateien an (für `install.sh` und `update.sh`).
5. Bricht ein Build ab, unter Actions → Release → "Run workflow" den Tag (zum Beispiel `v1.2.0`) eintragen: Das Release wird mit dem aktuellen Workflow neu gebaut, der Code bleibt der des Tags.
