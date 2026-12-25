# Jotion

Jotion ist ein selbst gehosteter Arbeitsbereich für Notizen, Wissen und Aufgaben: Seiten mit einem Block-Editor, Datenbanken mit vielen Ansichten, Diagramme, Vorlagen, Automatisierungen und Integrationen für Kalender, Mail und Dateien. Alles läuft auf deinem eigenen Server mit Docker, ohne Telemetrie und ohne externe Pflichtdienste.

## Schnellstart

Nur für die erste Installation:

```bash
curl -fsSL https://raw.githubusercontent.com/xwumps/jotion/main/scripts/install.sh | bash
```

Jotion läuft danach unter http://localhost:8080. Die erste Person, die sich dort einrichtet, wird Owner und Admin. Details unter [Installation](Installation).

**Jotion läuft schon und soll aktualisiert werden?** Dann nicht noch einmal installieren, sondern im Jotion-Ordner (zum Beispiel `/opt/jotion`):

```bash
sudo bash scripts/update.sh
```

Daten und Einstellungen bleiben erhalten, vorher wird automatisch gesichert. In Home Assistant geht es über Einstellungen → Apps → Jotion → Aktualisieren. Alle Wege, auch per Knopf im Admin-Bereich: [Updates](Updates).

## Inhalt

**Betrieb**

- [Home Assistant](Home-Assistant): Jotion als App auf Home Assistant OS, mit eigener Subdomain
- [Installation](Installation): Voraussetzungen, fertige Images oder eigener Build, eigene Domain mit HTTPS
- [Proxmox](Proxmox): Jotion in einer VM oder einem LXC-Container auf Proxmox VE
- [Konfiguration](Konfiguration): alle Einstellungen der `.env`
- [Sicherungen](Sicherungen): automatische, verschlüsselte Sicherungen und Wiederherstellen
- [Updates](Updates): neue Versionen einspielen und zurückgehen
- [Admin-Bereich](Admin-Bereich): Zustand des Servers, Konten, Metriken
- [Fehlerbehebung](Fehlerbehebung): häufige Probleme

**Benutzung**

- [Funktionen](Funktionen): Überblick über alles, was Jotion kann
- [Seiten und Editor](Seiten-und-Editor)
- [Datenbanken](Datenbanken): Properties, Ansichten, Relationen, Formeln, Diagramme
- [Vorlagen und Automatisierungen](Vorlagen-und-Automatisierungen)
- [Zusammenarbeit](Zusammenarbeit): Teilen, Rechte, Kommentare, Versionsverlauf
- [Integrationen](Integrationen): iCal, CalDAV, IServ, iCloud, Nextcloud, Google, Microsoft, Dropbox, Telegram
- [WebUntis](WebUntis): Stundenplan mit Entfall und Vertretungen, Fächer, Ferien und Klausuren
- [Import und Export](Import-und-Export): Markdown, CSV, Notion
- [REST-API](REST-API): Zugriff für Skripte mit API-Tokens

## Weitere Quellen

- [Änderungen (CHANGELOG)](https://github.com/xwumps/jotion/blob/main/CHANGELOG.md)
- [Releases](https://github.com/xwumps/jotion/releases)
- [Technische Doku im Repository](https://github.com/xwumps/jotion/tree/main/docs): Architektur, Entscheidungen, Roadmap, Entwicklung
