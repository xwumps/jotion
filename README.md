<div align="center">

<img src="homeassistant/jotion/icon.png" alt="Jotion" width="96" height="96">

# Jotion

**Dein eigenes Notion, auf deinem eigenen Server.**

Seiten, Datenbanken, Dashboards und Automatisierungen für dich und dein kleines Team.
Selbst gehostet, ohne Cloud-Abo, deine Daten bleiben bei dir.

[![CI](https://github.com/xwumps/jotion/actions/workflows/ci.yml/badge.svg)](https://github.com/xwumps/jotion/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xwumps/jotion?label=Release)](https://github.com/xwumps/jotion/releases/latest)
[![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white)](https://github.com/xwumps?tab=packages&repo_name=jotion)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-App-18BCF2?logo=homeassistant&logoColor=white)](https://github.com/xwumps/jotion/wiki/Home-Assistant)

[Installation](#installation) · [Funktionen](#funktionen) · [Wiki](https://github.com/xwumps/jotion/wiki) · [Änderungen](CHANGELOG.md)

</div>

---

## Funktionen

<table>
<tr>
<td width="50%" valign="top">

### ✍️ Editor

- Block-Editor mit Slash-Menü und Markdown-Kürzeln
- Echtzeit-Bearbeitung mit Live-Cursorn
- Bilder, Videos, Dateien, PDFs, Embeds
- Tabellen, Spalten, Toggles, Callouts, Code, KaTeX
- Erwähnungen, Synced Blocks, Inhaltsverzeichnis
- Volltextsuche und Druck als PDF

</td>
<td width="50%" valign="top">

### 🗂️ Datenbanken

- Tabelle, Board, Liste, Galerie, Kalender, Zeitleiste
- Filter, Sortierung, Gruppierung, Berechnungen
- Relationen und Rollups
- Formeln, kompatibel zu Notion Formulas 2.0
- Diagramme aus Datenbanken

</td>
</tr>
<tr>
<td valign="top">

### 🔌 Integrationen

- Kalender: iCal, CalDAV, iCloud, Google, Microsoft 365
- Dateien: Nextcloud, WebDAV, Dropbox
- IServ und Telegram
- Automatisierungen und Vorlagen
- REST-API mit Tokens

</td>
<td valign="top">

### 👥 Zusammenarbeit

- Workspaces mit Einladungslinks
- Rechte je Mitglied und Freigabelinks für Gäste ohne Konto (ansehen, kommentieren, bearbeiten, mit Ablaufdatum)
- Kommentare mit Posteingang
- Seitenhistorie zum Zurückspringen
- Dashboard als Startseite

</td>
</tr>
<tr>
<td valign="top">

### 📦 Import und Export

- Import aus Notion (Export-ZIP), Markdown und CSV
- Export als Markdown, HTML und CSV

</td>
<td valign="top">

### 🛡️ Betrieb

- Tägliche, verschlüsselte Sicherungen
- Updates mit einem Befehl oder Klick
- Admin-Bereich mit Zustand und Speicher
- Prometheus-Metriken, mobile Ansicht
- Oberfläche auf Deutsch und Englisch

</td>
</tr>
</table>

## Installation

### 🐳 Docker (empfohlen)

Ein Befehl auf einem 64-Bit-System mit Docker (PC, Server, NAS oder Raspberry Pi 4/5), Richtwert 2 CPU-Kerne und 4 GB RAM:

```bash
curl -fsSL https://raw.githubusercontent.com/xwumps/jotion/main/scripts/install.sh | bash
```

Das Skript legt den Ordner `jotion/` an, erzeugt Passwörter und Schlüssel, lädt die fertigen Images und startet Jotion unter http://localhost:8080. Beim ersten Aufruf richtest du dein Konto ein. Weitere Personen kommen über Einladungslinks dazu.

Läuft Jotion auf einem anderen Rechner als dem, an dem du sitzt (Server, NAS, Proxmox), gib die Adresse mit, unter der du Jotion im Browser öffnest. Sonst klappen Anmelden und Speichern nicht:

```bash
curl -fsSL https://raw.githubusercontent.com/xwumps/jotion/main/scripts/install.sh | JOTION_PUBLIC_URL=http://192.168.1.20:8080 bash
```

Anleitung für Proxmox (LXC-Container oder VM): [Wiki: Proxmox](https://github.com/xwumps/jotion/wiki/Proxmox)

Aktualisieren:

```bash
cd jotion && bash scripts/update.sh
```

### 🏠 Home Assistant

Jotion läuft auch als App auf Home Assistant OS, mit allen Funktionen und auf Wunsch unter einer eigenen Subdomain, zum Beispiel über einen Cloudflare-Tunnel.

[![Repository zu Home Assistant hinzufügen](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fxwumps%2Fjotion)

Anleitung: [Wiki: Home Assistant](https://github.com/xwumps/jotion/wiki/Home-Assistant)

### 🛠️ Aus dem Quellcode

```bash
git clone https://github.com/xwumps/jotion.git && cd jotion
```

```bash
bash scripts/init.sh && docker compose up -d --build --wait
```

> [!IMPORTANT]
> Bewahre den **Master Key** (`JOTION_MASTER_KEY` in der `.env`, in Home Assistant im Protokoll beim ersten Start) sicher auf. Ohne ihn lassen sich Sicherungen und gespeicherte Zugangsdaten von Integrationen nicht mehr lesen.

## Aufbau

<details>
<summary>Dienste der Docker-Installation</summary>

| Dienst     | Aufgabe                                                       |
| ---------- | ------------------------------------------------------------- |
| `caddy`    | Reverse Proxy, optional automatisches HTTPS                   |
| `web`      | Oberfläche (Next.js)                                          |
| `api`      | REST-API (NestJS) und Echtzeit-Bearbeitung                    |
| `worker`   | Hintergrundjobs (Synchronisation, Automatisierungen, Wartung) |
| `migrate`  | Datenbankmigrationen vor jedem Start                          |
| `postgres` | Datenbank                                                     |
| `redis`    | Job-Queue und Cache                                           |
| `backup`   | Tägliche, verschlüsselte Sicherung von Datenbank und Dateien  |

</details>

## Dokumentation

|                                                  |                                                      |
| ------------------------------------------------ | ---------------------------------------------------- |
| 📖 [Wiki](https://github.com/xwumps/jotion/wiki) | Installation, Konfiguration, Funktionen, Anleitungen |
| 🚀 [Betrieb](docs/operations.md)                 | Docker, Sicherungen, Updates                         |
| 🧑‍💻 [Entwicklung](docs/development.md)            | Lokale Einrichtung, Tests, Projektaufbau             |
| 🔗 [REST-API](docs/api.md)                       | Zugriff mit API-Tokens                               |
| 🏗️ [Technischer Bauplan](docs/README.md)         | Architektur, Datenmodell, Integrationen              |
| 📝 [Änderungen](CHANGELOG.md)                    | Neue Versionen und Hinweise zum Update               |
