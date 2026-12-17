# Proxmox

Jotion läuft auf Proxmox VE wie auf jedem anderen Linux-Server. Proxmox selbst bringt kein Docker mit, deshalb kommt Docker in eine virtuelle Maschine (VM) oder in einen LXC-Container, und darin wird Jotion ganz normal installiert. Alle Funktionen, auch Sicherungen und das [Update per Knopf](Updates), funktionieren dort ohne Besonderheiten.

| Weg                        | Empfehlung                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| VM mit Debian              | Empfohlen. Docker läuft wie auf einem eigenen Server, keine Sonderfälle.                      |
| LXC-Container mit Docker   | Möglich und sparsamer, braucht aber passende Einstellungen und macht gelegentlich Probleme.   |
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

## Weg 2: LXC-Container

Docker im LXC-Container geht, braucht aber zwei Einstellungen und ist etwas empfindlicher als eine VM.

1. **Container anlegen** mit einer Debian-Vorlage (12 oder 13), 2 Kerne, 4 GB RAM, 20 GB Speicher. Unprivilegiert ist in Ordnung.
2. **Features einschalten**: in der Proxmox-Oberfläche beim Container unter Options → Features **Nesting** und **keyctl** anhaken, oder auf dem Host:

   ```bash
   pct set <ID> --features nesting=1,keyctl=1
   ```

   Danach den Container neu starten.

3. Im Container Docker und Jotion installieren wie bei der VM (Schritte 4 bis 6, ohne Guest Agent).

Bekannte Stolpersteine im LXC-Container:

- Docker startet nicht oder Container scheitern mit Meldungen zu **AppArmor** oder **overlay**: meist fehlt Nesting oder keyctl, oder der Speicher des Containers liegt auf einem Dateisystem, das Docker dort nicht gut unterstützt (ältere ZFS-Versionen). Dann ist eine VM der einfachere Weg.
- Proxmox empfiehlt für Docker offiziell VMs. Bei hartnäckigen Problemen lohnt der Wechsel.

## Sicherungen auf Proxmox

Jotion sichert sich täglich selbst (siehe [Sicherungen](Sicherungen)). Zusätzlich kann Proxmox die ganze VM oder den Container sichern (Datacenter → Backup oder Proxmox Backup Server). Beides ergänzt sich: Die Proxmox-Sicherung stellt die ganze Maschine wieder her, die Jotion-Sicherung einzelne Stände von Datenbank und Dateien, auch auf einem anderen Server. Den `JOTION_MASTER_KEY` aus `/opt/jotion/.env` trotzdem getrennt aufbewahren.

## Updates

Wie überall: im Admin-Bereich mit "Jetzt aktualisieren" oder in der VM mit `cd /opt/jotion && sudo bash scripts/update.sh`. Details unter [Updates](Updates).
