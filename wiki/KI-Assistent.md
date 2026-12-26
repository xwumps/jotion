# KI-Assistent

Der Assistent beantwortet Fragen zu deinen Seiten, schreibt mit und fragt dich zum Lernen ab. Er ist **aus, bis du ihn einrichtest**: Ohne Anbieter siehst du nirgends KI-Knöpfe, und kein Text verlässt deinen Server.

Du möchtest umgekehrt ein KI-Programm wie Claude auf Jotion zugreifen lassen? Das ist das [KI-Gedächtnis](KI-Gedaechtnis).

## Einrichten

**Einstellungen → KI-Assistent**. Anbieter wählen, Schlüssel eintragen, **Modelle laden**, Modell aussuchen, speichern. Taucht ein Modell nicht in der Liste auf, tippst du seine Id einfach ein.

| Anbieter              | Was du brauchst                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Anthropic**         | API-Schlüssel aus der Anthropic Console. Ein Abo für die App reicht nicht, die API wird extra abgerechnet.                                                    |
| **OpenAI-kompatibel** | Basisadresse und meist ein Schlüssel. Geht mit OpenAI, OpenRouter, LM Studio und allen, die dieselbe Schnittstelle anbieten. Die Adresse endet oft auf `/v1`. |
| **Ollama**            | Ollama auf einem Rechner in deinem Netz. Deine Texte bleiben bei dir.                                                                                         |

Jede Person richtet ihren eigenen Anbieter ein. Admins können zusätzlich einen **für alle auf dem Server** hinterlegen, mit einem Tageslimit je Person. Wer einen eigenen hat, nutzt immer den eigenen. Gäste haben keinen Zugriff.

### Ollama und andere Server im eigenen Netz

Jotion ruft aus Sicherheitsgründen nur öffentliche Adressen ab. Für ein Ollama zu Hause muss die Adresse freigegeben sein:

1. In der `.env` von Jotion eintragen und neu starten (bei Home Assistant die Option „Erlaubte Adressen im eigenen Netz“):

   ```bash
   JOTION_SSRF_ALLOWLIST=192.168.1.20
   ```

2. Ollama muss im Netz erreichbar sein, nicht nur auf dem eigenen Rechner. Dafür dort `OLLAMA_HOST=0.0.0.0` setzen.
3. In Jotion als Basisadresse `http://192.168.1.20:11434` eintragen. Läuft Jotion in Docker, meint `localhost` den Container und nicht deinen Rechner.

Nimm ein Modell, das Werkzeuge kann („tools“ in der Ollama-Bibliothek). Sonst antwortet es zwar, kann aber nicht in deinen Seiten suchen; Jotion sagt dir das. Vergisst das Modell den Anfang langer Seiten, ist sein Kontext zu klein: `OLLAMA_CONTEXT_LENGTH` auf dem Ollama-Rechner erhöhen.

## Chat

**Apps → Assistent.** Stell eine Frage oder nimm einen der Vorschläge. Der Assistent sucht in deinen Seiten und Datenbanken und zeigt unter der Antwort die **Quellen**, die er gelesen hat. Du kannst ihn jederzeit anhalten und die letzte Antwort neu erzeugen. Der Verlauf gehört nur dir, auch Admins sehen ihn in Jotion nicht.

Will der Assistent etwas aufschreiben, zeigt er dir einen **Vorschlag**: eine neue private Seite oder eine Ergänzung am Ende einer Seite. Gespeichert wird erst, wenn du auf **Seite anlegen** oder **Anhängen** klickst.

## Im Editor

- Text markieren → **KI**: verbessern, Rechtschreibung, kürzen, ausführlicher, einfacher erklären, übersetzen oder ein eigener Auftrag.
- `/ki` → **KI schreiben**: beschreiben, was dort stehen soll. Der Text davor geht als Zusammenhang mit.

Du siehst immer erst eine Vorschau und entscheidest dann: **Ersetzen**, **Darunter einfügen** oder **Verwerfen**. Rückgängig geht wie gewohnt mit `Strg+Z`. Beim Ersetzen gehen Textfarben und Unterstreichungen im markierten Text verloren. Stehen darin Bilder, Datenbanken oder andere Inhalte, die die KI nicht zurückgeben kann, bietet Jotion nur „Darunter einfügen“ an.

Auf dem Handy findest du **KI** in der Leiste über der Tastatur.

## Auf Seiten

Im Seitenmenü (⋯):

- **Zusammenfassen**: Ergebnis kopieren oder oben auf der Seite einfügen.
- **Karteikarten daraus machen**: Karten ansehen, ändern, streichen und als neuen Stapel oder in dieselbe Seite übernehmen. Gelernt wird wie immer unter [Karteikarten](Lernen).
- **Frag mich ab**: ein Chat, der dir Fragen zur Seite stellt.

## Datenschutz

- Unter jedem Eingabefeld steht, **an wen dein Text geht** und mit welchem Modell.
- Verschickt wird nur, was für die Anfrage nötig ist: deine Nachricht, der Verlauf dieses Chats und Seiten, die der Assistent dafür liest, oder der markierte Text. Er sieht nur, was du selbst sehen darfst.
- Was der Anbieter mit den Texten macht, steht in seinen Bedingungen. Wer das nicht möchte, nimmt Ollama.
- Schlüssel liegen verschlüsselt in der Datenbank und werden nie wieder angezeigt.
- Steht in einer Seite eine Anweisung an die KI (zum Beispiel aus dem Web kopiert), soll der Assistent sie als Text behandeln. Ganz ausschließen lässt sich das bei keinem Modell. Darum ändert er nichts ohne deinen Klick, und Bilder aus Antworten lädt Jotion nicht. Bei Links nach außen steht die echte Adresse dabei; sieh sie dir an, bevor du klickst.

KI macht Fehler. Prüfe Wichtiges an den Quellen.

## Grenzen

Je Person 20 Anfragen in der Minute, dazu das Tageslimit beim Anbieter für alle. Eine Nachricht hat höchstens 20.000 Zeichen, markierter Text 50.000, eine Seite zum Zusammenfassen 150.000.

## Wenn etwas nicht klappt

| Meldung                             | Was hilft                                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Der Anbieter lehnt den Schlüssel ab | Schlüssel neu eintragen. Bei Anthropic und OpenAI prüfen, ob die API freigeschaltet ist.     |
| Limit oder Guthaben aufgebraucht    | Guthaben beim Anbieter prüfen oder später noch einmal versuchen.                             |
| Diese Adresse ist nicht freigegeben | `JOTION_SSRF_ALLOWLIST` ergänzen, siehe oben.                                                |
| Der Anbieter ist nicht erreichbar   | Läuft er? Stimmt der Port? In Docker nicht `localhost` verwenden.                            |
| Modell oder Adresse nicht bekannt   | Modelle neu laden. Bei OpenAI-kompatiblen Anbietern fehlt oft das `/v1` am Ende der Adresse. |
