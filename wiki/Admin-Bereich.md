# Admin-Bereich

Instanz-Admins sehen in Jotion unter **Einstellungen → Server** den Zustand des Servers und verwalten Konten. Die Person, die Jotion eingerichtet hat, ist Admin. Weitere Admins ernennt ein Admin dort.

Instanz-Admin ist etwas anderes als Owner eines Workspace: Owner verwalten ihren Workspace (Mitglieder, Rollen, Einladungen), Admins den ganzen Server.

## Zustand

- Version und ob eine neue verfügbar ist, mit "Jetzt aktualisieren" (Sicherung vorher, Fortschritt und Protokoll im Admin-Bereich; siehe [Updates](Updates))
- Prüfungen: Datenbank, Redis, Hintergrund-Dienst
- Anzahl Konten, Workspaces, Seiten, Datenbanken, Dateien
- Speicher: Dateien und Datenbank

## Sicherungen

Liste der Sicherungen mit Anlass und Größe, Ergebnis der letzten Sicherung und "Jetzt sichern". Wiederherstellen geht bewusst nur auf der Kommandozeile, siehe [Sicherungen](Sicherungen).

## Registrierung

Unter **Registrierung** legt ein Admin fest, ob sich neue Personen selbst ein Konto anlegen dürfen:

- **Mit Freischaltung** (Standard): Auf der Anmeldeseite gibt es "Konto erstellen". Neue Konten warten, bis ein Admin sie freischaltet. Wartende Konten stehen oben in der Kontoliste, Admins sehen ihre Anzahl am Profil-Knopf oben in der Seitenleiste und im Profil-Menü bei Einstellungen.
- **Aus**: Neue Konten entstehen nur über Einladungslinks des Servers oder eines Workspace.

**Freischalten** legt für die Person einen eigenen Workspace an, in dem sie Owner ist. Sie sieht keine fremden Workspaces, bis jemand sie einlädt. **Ablehnen** löscht das wartende Konto. Wer über einen Einladungslink kommt, ist sofort freigeschaltet.

### Einladungslinks für den Server

Unter **Einladungslink für den Server** erstellt ein Admin einen Link mit optionaler Notiz (z. B. für wen), Anzahl der Nutzungen (1 bis 50) und Gültigkeit (1 bis 30 Tage). Wer sich darüber registriert, ist sofort freigeschaltet und bekommt einen eigenen Workspace, tritt aber keinem anderen Workspace bei. Das funktioniert auch, wenn die Registrierung aus ist. Aktive Links stehen darunter und lassen sich widerrufen.

Ein Einladungslink eines Workspace (Einstellungen → Mitglieder) ist davon getrennt: Er nimmt die Person direkt in diesen Workspace auf.

## Konten

- **Admin-Recht** geben oder entziehen, jeweils mit Bestätigung.
- **Sperren**: Die Person kann sich nicht mehr anmelden, laufende Sitzungen und ihre API-Tokens werden sofort beendet. Ihre Seiten bleiben erhalten. Entsperren macht das rückgängig (Tokens bleiben widerrufen).
- **Löschen** (mit Bestätigung): Die Person wird abgemeldet und kann sich nicht mehr anmelden. Ihre privaten Seiten kommen in den Papierkorb und werden nach 30 Tagen endgültig gelöscht, Seiten im Bereich Geteilt und Kommentare bleiben erhalten (als "Gelöschtes Konto"). Ist sie einziger Owner eines Workspace mit weiteren Mitgliedern, wird das älteste Mitglied Owner; Workspaces ohne weitere Mitglieder werden gelöscht. Die E-Mail-Adresse ist danach wieder frei.
- Das eigene Konto lässt sich hier nicht sperren, herabstufen oder löschen, und es bleibt immer mindestens ein aktiver Admin.

Jede Person kann ihr eigenes Konto unter **Einstellungen → Mein Konto → Konto löschen** löschen. Dazu gibt sie ihren Namen und ihr Passwort ein. Der letzte Admin kann sich so nicht löschen.

## Feedback

Alle angemeldeten Personen können über **Feedback senden** im Profil-Menü (Profil-Knopf oben links in der Seitenleiste) einen Vorschlag oder ein Problem schicken. Mitgeschickt werden Jotion-Version, eine grobe Browserangabe (z. B. "Safari auf iPhone") und der Pfad der aktuellen Seite.

Admins sehen das Feedback unter **Einstellungen → Server → Feedback**, getrennt nach offen und erledigt. Der Profil-Knopf zeigt die Zahl offener Einträge, im Profil-Menü steht sie bei Einstellungen.

- **Als GitHub-Issue öffnen** öffnet auf GitHub ein vorausgefülltes Issue im Jotion-Repository (bzw. in `JOTION_UPDATE_REPO`) mit Text, Art, Version und Browser. Name, E-Mail und Seitenpfad stehen bewusst nicht darin, denn Issues sind öffentlich. Abgeschickt wird es erst, wenn du es auf GitHub bestätigst; dafür brauchst du ein GitHub-Konto.
- **Erledigt** verschiebt einen Eintrag in die Liste "Erledigt", **Wieder öffnen** holt ihn zurück.

## Metriken für Prometheus

Mit `JOTION_METRICS_TOKEN=<geheimes Token>` in der `.env` liefert `/api/metrics` Kennzahlen im Prometheus-Format: Version, Laufzeit, Konten und aktive Sitzungen, Seiten, Datenbankzeilen, Dateien und Speicher, Integrationen nach Status, fehlgeschlagene Synchronisierungen, Zeit der letzten erfolgreichen Sicherung.

Beispiel für `prometheus.yml`:

```yaml
scrape_configs:
  - job_name: jotion
    scheme: https
    metrics_path: /api/metrics
    authorization:
      credentials: <geheimes Token>
    static_configs:
      - targets: ['jotion.example.org']
```

Ohne Token antwortet der Endpunkt mit 404.
