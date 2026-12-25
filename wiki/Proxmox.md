# Proxmox

Jotion läuft auf Proxmox VE wie auf jedem anderen Linux-Server. Proxmox selbst bringt kein Docker mit, deshalb kommt Docker in eine virtuelle Maschine (VM) oder in einen LXC-Container, und darin wird Jotion ganz normal installiert. Alle Funktionen, auch Sicherungen und das [Update per Knopf](Updates), funktionieren dort ohne Besonderheiten.

| Weg                        | Empfehlung                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| VM mit Debian              | Empfohlen. Docker läuft wie auf einem eigenen Server, keine Sonderfälle.                      |
| LXC-Container mit Docker   | Sparsamer (weniger Arbeitsspeicher), braucht aber zwei Einstellungen und das richtige Netz.   |
| Docker direkt auf dem Host | Nicht empfohlen: vermischt sich mit Proxmox selbst und kann bei Proxmox-Updates Ärger machen. |

## Weg 1: VM (empfohlen)

1. **VM anlegen** (in der Proxmox-Oberfläche "Create VM"):
   - ISO: Debian 12 oder 13 (Netinst), Architektur passend zum Host (meist amd64)
   - 2 CPU-Kerne, 4 GB RAM, 20 GB Festplatte (mehr, wenn viele Dateien hochgeladen werden)
   - Unter "System" den **QEMU Guest Agent** aktivieren
2. **Debian installieren.** Eine Desktop-Umgebung ist nicht nötig, "SSH-Server" und "Standard-Systemwerkzeuge" reichen.
3. **Feste Adresse** für die VM: entweder im Router eine feste DHCP-Zuweisung oder eine statische IP in Debian. Sonst ändert sich die Adresse von Jotion nach einem Neustart.
4. **Docker installieren** nach der offiziellen Anleitung für Debian (docs.docker.com → Install Docker Engine on Debian). Kurz:

   ```bash
   sudo apt-get install -y ca-certificates curl qemu-guest-agent
   curl -fsSL https://get.docker.com | sudo sh
   ```

   Danach prüfen: `sudo docker compose version`.

   Wer direkt als root angemeldet ist (Debian ohne `sudo`), lässt `sudo` in allen Befehlen weg.

5. **Jotion installieren**, mit der Adresse der VM (Beispiel `192.168.1.20`):

   ```bash
   curl -fsSL https://raw.githubusercontent.com/xwumps/jotion/main/scripts/install.sh | JOTION_DIR=/opt/jotion JOTION_PUBLIC_URL=http://192.168.1.20:8080 sudo -E bash
   ```

6. Im Browser `http://192.168.1.20:8080` öffnen und einrichten (siehe [Installation](Installation#3-einrichten)).

## Weg 2: LXC-Container (sparsamer)

Ein LXC-Container nutzt den Kernel von Proxmox mit und braucht kein eigenes Betriebssystem. Er kommt mit weniger Arbeitsspeicher aus und startet in Sekunden. Docker braucht darin zwei Einstellungen.

### Container anlegen ("Create CT")

| Reiter   | Einstellung                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General  | Hostname z. B. `jotion`, **Unprivileged container** und **Nesting** angehakt, ein root-Passwort setzen. "Add to HA" (Hochverfügbarkeit von Proxmox, nicht Home Assistant) aus lassen           |
| Template | `debian-12-standard` oder `debian-13-standard` (fehlt die Vorlage: Speicher `local` → CT Templates → Templates). Debian 13 braucht Proxmox VE 9 oder ein aktuelles 8.4, sonst Debian 12 nehmen |
| Disks    | 16 GB (mehr, wenn viele Dateien hochgeladen werden)                                                                                                                                            |
| CPU      | 2 Kerne                                                                                                                                                                                        |
| Memory   | 2048 MB, Swap 1024 MB (4 GB lassen bei Updates mehr Luft, nötig sind sie nicht)                                                                                                                |
| Network  | Bridge `vmbr0`, **IPv4: DHCP** (oder Static mit Adresse **und** Gateway, siehe unten), IPv6: SLAAC                                                                                             |
| DNS      | "use host settings" lassen                                                                                                                                                                     |
| Confirm  | "Start after created" noch nicht anhaken                                                                                                                                                       |

**Netzwerk richtig einstellen:** Steht bei IPv4 "Static", aber kein Eintrag bei IPv4/CIDR, bekommt der Container keine Adresse und kommt nicht ins Netz (siehe Stolpersteine). Entweder **DHCP** wählen oder beides eintragen: eine freie Adresse mit `/24`, z. B. `192.168.1.20/24`, und als Gateway die IP des Routers, z. B. `192.168.1.1`. Welches Netz du hast, zeigt auf dem Proxmox-Host `ip route | grep default` (die Adresse hinter `via` ist das Gateway).

### keyctl einschalten

Nesting ist schon an, keyctl fehlt noch: beim Container unter Options → Features **keyctl** anhaken, oder auf dem Host:

```bash
pct set <ID> --features nesting=1,keyctl=1
```

Danach den Container starten und in seiner Konsole als `root` anmelden.

### Adresse des Containers

Die IPv4-Adresse steht in Proxmox beim Container unter **Summary** → IPs (die Form `192.168.x.x`, nicht die lange IPv6-Adresse). Oder in der Konsole:

```bash
hostname -I
```

Mit DHCP kann sich die Adresse nach einem Neustart ändern. Deshalb im Router fest für den Container reservieren (bei einer Fritzbox: Heimnetz → Netzwerk → Gerät bearbeiten → "Diesem Netzwerkgerät immer die gleiche IPv4-Adresse zuweisen"). Der Container ist dort an seiner MAC-Adresse zu erkennen (Network → net0).

### Docker und Jotion installieren

Im Container (als root, deshalb ohne `sudo`), mit der Adresse des Containers:

```bash
apt-get update && apt-get install -y ca-certificates curl
```

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
curl -fsSL https://raw.githubusercontent.com/xwumps/jotion/main/scripts/install.sh | JOTION_DIR=/opt/jotion JOTION_PUBLIC_URL=http://192.168.1.20:8080 bash
```

`JOTION_PUBLIC_URL` ist hier wichtig: Ohne sie trägt das Skript `http://localhost:8080` ein, und von deinem PC aus klappen Anmelden und Speichern nicht. Schon ohne installiert? Dann nachträglich setzen:

```bash
cd /opt/jotion && sed -i 's|^JOTION_PUBLIC_URL=.*|JOTION_PUBLIC_URL=http://192.168.1.20:8080|' .env && docker compose up -d
```

Danach `http://192.168.1.20:8080` im Browser öffnen und einrichten. Wie viel Arbeitsspeicher Jotion wirklich braucht, zeigt `docker stats`; den Wert des Containers kann man in Proxmox jederzeit anpassen.

### Stolpersteine im LXC-Container

- **`Temporary failure resolving 'deb.debian.org'` oder `Network is unreachable`:** Der Container ist nicht im Netz. `ip a` zeigt dann bei `eth0` `state DOWN` und keine `inet`-Zeile, `ip route` ist leer. Fast immer ist IPv4 auf "Static" ohne Adresse gestellt: unter Network → net0 auf **DHCP** stellen (oder Adresse und Gateway eintragen) und den Container neu starten. Hat `eth0` eine Adresse, aber Namen lassen sich nicht auflösen, unter DNS einen Server eintragen (die IP des Routers oder `1.1.1.1`).
- **`eth0` bleibt trotz richtiger Einstellung DOWN:** Bei einer Debian-13-Vorlage auf älterem Proxmox die Version prüfen (`pveversion` auf dem Host). Entweder Proxmox aktualisieren oder den Container mit `debian-12-standard` neu anlegen.
- **Docker startet nicht oder Container scheitern mit Meldungen zu AppArmor oder overlay:** meist fehlt Nesting oder keyctl, oder der Speicher des Containers liegt auf einem Dateisystem, das Docker dort nicht gut unterstützt (ältere ZFS-Versionen). Dann ist eine VM der einfachere Weg.
- **Anmelden geht nicht oder Speichern schlägt fehl ("Fremder Ursprung"):** `JOTION_PUBLIC_URL` passt nicht zur Adresse im Browser (siehe oben), oder die IP hat sich geändert.

## Sicherungen auf Proxmox

Jotion sichert sich täglich selbst (siehe [Sicherungen](Sicherungen)). Zusätzlich kann Proxmox die ganze VM oder den Container sichern (Datacenter → Backup oder Proxmox Backup Server). Beides ergänzt sich: Die Proxmox-Sicherung stellt die ganze Maschine wieder her, die Jotion-Sicherung einzelne Stände von Datenbank und Dateien, auch auf einem anderen Server. Den `JOTION_MASTER_KEY` aus `/opt/jotion/.env` trotzdem getrennt aufbewahren.

## Updates

Wie überall: im Admin-Bereich mit "Jetzt aktualisieren" oder in der VM mit `cd /opt/jotion && sudo bash scripts/update.sh` (im LXC-Container als root ohne `sudo`). `install.sh` wird dafür nicht noch einmal ausgeführt. Details unter [Updates](Updates).
