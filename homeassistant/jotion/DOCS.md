# Jotion

Jotion ist ein selbst gehosteter Arbeitsbereich für Notizen, Wissen und Aufgaben: Seiten mit Block-Editor und Echtzeit-Bearbeitung, Datenbanken mit vielen Ansichten, Diagramme, Vorlagen, Automatisierungen und Integrationen. Diese App enthält den vollen Funktionsumfang der Docker-Installation in einem Container (Datenbank, Redis, Server, Hintergrund-Dienst, Oberfläche, Sicherungen).

Ausführliche Anleitung: [Wiki: Home Assistant](https://github.com/xwumps/jotion/wiki/Home-Assistant)

## Einrichtung mit eigener Subdomain (Cloudflare-Tunnel)

1. **Öffentliche Adresse** in den Einstellungen dieser App eintragen, z. B. `https://jotion.example.com`, und die App starten.
2. Im **Protokoll** dieser App steht beim ersten Start der **Master Key**. Ihn sicher aufbewahren (Passwortmanager): Ohne ihn lassen sich Sicherungen nicht einspielen.
3. Den **Hostnamen** dieser App ablesen: oben auf der Info-Seite der App, z. B. `abcd1234-jotion`.
4. In der App **Cloudflared** unter "Zusätzliche Hosts" einen Eintrag ergänzen und Cloudflared neu starten:

   ```yaml
   - hostname: jotion.example.com
     service: http://abcd1234-jotion:80
   ```

5. `https://jotion.example.com` öffnen. Die erste Person, die sich einrichtet, wird Owner und Admin.

Jotion funktioniert nur über die eingetragene öffentliche Adresse (Anmeldung, Echtzeit-Bearbeitung, Einladungslinks). Auch im eigenen Netz also `https://jotion.example.com` verwenden.

## Ohne Tunnel, nur im lokalen Netz

Unter **Netzwerk** einen Port eintragen (z. B. `8099`) und als öffentliche Adresse `http://<IP von Home Assistant>:8099` setzen.

## Sicherungen

- Jotion sichert täglich (Uhrzeit einstellbar) Datenbank und Dateien nach `/share/jotion/backups`, verschlüsselt mit dem Master Key. Im Admin-Bereich von Jotion (Einstellungen → Server) gibt es "Jetzt sichern".
- Vor jedem Update der App legt Jotion automatisch eine Sicherung an.
- Home-Assistant-Sicherungen enthalten die App samt Datenbank. Während einer Home-Assistant-Sicherung wird die App kurz angehalten, damit die Datenbank konsistent ist.

**Wiederherstellen:** In den Einstellungen bei "Sicherung wiederherstellen" `latest` oder den Dateinamen eintragen (z. B. `jotion-20261209-031500-auto.tar`) und die App neu starten. Die Option wird danach automatisch geleert. Alle aktuellen Daten werden ersetzt. Eine Sicherung einer anderen Jotion-Installation lässt sich so übernehmen: Datei nach `/share/jotion/backups` kopieren und deren Master Key bei "Master Key übernehmen" eintragen.

## Integrationen

Google, Microsoft und Dropbox brauchen eigene OAuth-Apps (Client-ID und Secret in den Einstellungen dieser App). Rückleitungs-URL: `<Öffentliche Adresse>/api/integrations/oauth/callback`. Server im eigenen Netz (z. B. Nextcloud) unter "Erlaubte Adressen im eigenen Netz" eintragen. Details im [Wiki](https://github.com/xwumps/jotion/wiki/Integrationen).
