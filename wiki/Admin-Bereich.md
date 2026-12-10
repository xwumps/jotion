# Admin-Bereich

Instanz-Admins sehen in Jotion unter **Einstellungen → Server** den Zustand des Servers und verwalten Konten. Die Person, die Jotion eingerichtet hat, ist Admin. Weitere Admins ernennt ein Admin dort.

Instanz-Admin ist etwas anderes als Owner eines Workspace: Owner verwalten ihren Workspace (Mitglieder, Rollen, Einladungen), Admins den ganzen Server.

## Zustand

- Version und ob eine neue verfügbar ist ([Updates](Updates))
- Prüfungen: Datenbank, Redis, Hintergrund-Dienst
- Anzahl Konten, Workspaces, Seiten, Datenbanken, Dateien
- Speicher: Dateien und Datenbank

## Sicherungen

Liste der Sicherungen mit Anlass und Größe, Ergebnis der letzten Sicherung und "Jetzt sichern". Wiederherstellen geht bewusst nur auf der Kommandozeile, siehe [Sicherungen](Sicherungen).

## Registrierung

Unter **Registrierung** legt ein Admin fest, ob sich neue Personen selbst ein Konto anlegen dürfen:

- **Mit Freischaltung** (Standard): Auf der Anmeldeseite gibt es "Konto erstellen". Neue Konten warten, bis ein Admin sie freischaltet. Wartende Konten stehen oben in der Kontoliste, Admins sehen ihre Anzahl am Profil-Knopf oben in der Seitenleiste und im Profil-Menü bei Einstellungen.
- **Aus**: Neue Konten entstehen nur über Einladungslinks eines Workspace.

**Freischalten** legt für die Person einen eigenen Workspace an, in dem sie Owner ist. Sie sieht keine fremden Workspaces, bis jemand sie einlädt. **Ablehnen** löscht das wartende Konto. Wer über einen Einladungslink kommt, ist sofort freigeschaltet.

## Konten

- **Admin-Recht** geben oder entziehen.
- **Sperren**: Die Person kann sich nicht mehr anmelden, laufende Sitzungen und ihre API-Tokens werden sofort beendet. Ihre Seiten bleiben erhalten. Entsperren macht das rückgängig (Tokens bleiben widerrufen).
- Das eigene Konto lässt sich nicht sperren oder herabstufen, und es bleibt immer mindestens ein aktiver Admin.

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
