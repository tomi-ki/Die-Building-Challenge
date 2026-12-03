# ImmoBoost

ImmoBoost prüft die Kleinanzeige eines privaten Immobilien-Verkäufers. Der Check ist kostenlos und zeigt einen Score von 0 bis 100 und die zwei bis drei wichtigsten Hebel. Danach folgen der Report gegen bestätigte E-Mail, die neu geschriebene Anzeige für 15 €, ein Musterexposé und das Hausdossier für 300 €. Projekt von Gruppe 3 der Building Challenge #5.

**Stand 03.12.2026 (Phase 3):** Gratis-Check, Report als Seite und PDF, Bestätigung per Mail, Demo-Postfach, neue Anzeige mit Vorher/Nachher, Musterexposé und der Kauf des Hausdossiers mit Browser-Lauf laufen. Der Lauf geht an eine nachgebaute Formularseite, noch nicht an PriceHubble. Das zusammengeführte Hausdossier, die Freigabe und das Makler-Dashboard folgen. Was genau gebaut wird, steht in [docs/spec.md](docs/spec.md).

## Starten

Voraussetzung: Node.js ab Version 22.13 (`node -v` zeigt die Version).

- **Windows:** im Ordner `immoboost` doppelt auf `start.cmd` klicken. Beim ersten Mal lädt das Skript die Pakete und den Browser für die PDF-Erzeugung. Nach einem Update des Repos lädt es fehlende Pakete nach.
- **Andere Systeme:** im Ordner `immoboost` erst `npm install`, dann einmal `npm run einrichten`, dann `npm start`.

Danach im Browser `http://127.0.0.1:8810` öffnen. Der Server ist nur auf dem eigenen Rechner erreichbar.

## Demo-Durchlauf

1. Startseite öffnen. Mit `http://127.0.0.1:8810/?m=demo-makler` steht dort zusätzlich der Makler, der ImmoBoost empfiehlt.
2. Unter dem Link-Feld „Beispiel-Anzeige einsetzen“ klicken, dann „Kostenlos prüfen“.
3. Die Ergebnisseite zeigt Score 48, drei Hebel mit Beleg und den gesperrten Rest.
4. Unten eine E-Mail-Adresse eintragen (eine erfundene genügt, es wird nichts verschickt) und „Report kostenlos per E-Mail“ klicken.
5. Im Hinweis auf „Demo-Postfach“ klicken, die Mail öffnen und den Bestätigungslink anklicken.
6. Der Report öffnet sich: alle 8 Bereiche, Preis im Vergleich, Fragen der Kaufinteressenten. „Report als PDF“ zeigt dasselbe als PDF.
7. Unten „Angebot ansehen“, dann „Für 15 € kaufen“. Die Zahlung ist simuliert.
8. Die Seite „Ihre neue Anzeige“ zeigt Vorher 48 und Nachher 63, den neuen Titel, die neue Beschreibung mit markierten Lücken, die Bildreihenfolge und die Pflichtangaben aus dem Energieausweis.
9. Unten „Musterexposé ansehen“.
10. Unten „Hausdossier für 300 € ansehen“. Die Seite zeigt, was aus der Anzeige stammt, was angenommen wird und was leer bleibt.
11. „Für 300 € kaufen“ (simuliert). Die nächste Seite zeigt den Stand des Laufs und lädt sich selbst neu. Nach rund 10 Sekunden steht dort „liegt zur Prüfung bei uns“.
12. Unten „Ansicht des Prüfers (Demo)“: Eingabe mit Herkunft je Feld, Protokoll des Laufs mit Screenshots, das PDF.

`npm run demo:reset` setzt alles zurück (Server vorher beenden).

## Was echt ist und was nicht

| Teil | Stand |
|---|---|
| Beispiel-Anzeige | erfunden. Kein echtes Objekt, keine echte Person. |
| Bilder der Beispiel-Anzeige und des Musterexposés | Platzhalter mit Beschriftung, keine Fotos. |
| Bewertung ohne KI-Schlüssel | feste, von Hand geschriebene Beispielantworten (Check, neue Anzeige, Nachher-Prüfung). Jede Seite zeigt das in einem gelben Hinweis. Eigene Anzeigen werden dann nicht geprüft. |
| Bewertung mit KI-Schlüssel | Aufrufe der Claude-API. **Noch nicht mit echtem Schlüssel getestet.** |
| Score, Reihenfolge der Hebel, Belegprüfung, Preisvergleich, Zahlenprüfung der neuen Anzeige | rechnet der Code, mit Tests. |
| Report | entsteht ohne weiteren KI-Aufruf aus der gespeicherten Bewertung. Das PDF erzeugt ein unsichtbarer Chromium auf dem eigenen Rechner. |
| E-Mail | **simuliert.** Keine Mail verlässt den Rechner. Jede Mail steht im Demo-Postfach (`/postfach`). Bestätigung per Link, Einwilligung mit Wortlaut und Zeitpunkt und Widerruf sind echt gebaut. |
| Zahlung | **simuliert.** Kein Zahlungsdienst, keine Zahlungsdaten. Die Datenbank nimmt nur Zahlungen mit dem Kennzeichen „simuliert“ an. |
| Musterexposé | ein festes Muster für alle, Inhalt in `demo/musterexpose.json`. Mit `EXPOSE_PREIS_EUR` über 0 liegt es hinter einem simulierten Bezahlknopf. |
| Hausdossier, Lauf bei PriceHubble | **Nachbau.** Das Browser-Skript läuft echt, aber gegen eine nachgebaute Formularseite im Repo. Das PDF daraus ist ein Platzhalter ohne Marktwertschätzung. **Gegen das echte PriceHubble-Dash ist das Skript noch nie gelaufen.** |
| Annahmen im Hausdossier | rechnet der Code, mit Tests. Die Näherungsadresse stammt aus `demo/naeherung-adressen.json` (von Hand gepflegt, ein Eintrag). |
| Ansicht des Prüfers | ohne Anmeldung. Die Anmeldung kommt mit dem Makler-Dashboard. |
| Link einer echten Anzeige | wird genau einmal abgerufen, wenn das Häkchen „meine eigene Anzeige“ gesetzt ist. Regeln in [ADR 0005](docs/adr/0005-einzelabruf-der-eigenen-anzeige.md). Ohne KI-Schlüssel endet das mit „noch nicht eingerichtet“. |
| Link der Beispiel-Anzeige | lädt Demo-Daten aus dem Repo, ohne Abruf. |
| Löschen | Vorgänge ohne bestätigte E-Mail löscht der Server nach 24 Stunden, mit Bildern und Mails. Er räumt beim Start und danach stündlich auf. |

## Hausdossier und PriceHubble

Nach der neuen Anzeige kann der Verkäufer das Hausdossier für 300 € kaufen (Zahlung simuliert). Die Angebotsseite zeigt vorher, was aus der Anzeige stammt, was ImmoBoost annimmt und was leer bleibt. Nach dem Kauf füllt ein Browser-Skript das Formular „Neues Dossier“ aus, lädt die Fotos hoch und speichert das PDF. Regeln dazu in [ADR 0002](docs/adr/0002-pricehubble-automatisierung.md).

**Ohne weitere Einstellung geht der Lauf an eine nachgebaute Formularseite** (`/ph-nachbau`), nicht an PriceHubble. Das PDF daraus ist ein Platzhalter ohne Marktwertschätzung. Jede Seite sagt das in einem gelben Hinweis.

- Stand für den Verkäufer: `/v/<Vorgang>/dossier`
- Ansicht des Prüfers mit Protokoll und Screenshots: `/pruefer` (in dieser Fassung ohne Anmeldung)
- Protokoll als Dateien: `data/ph-protokolle/<Vorgang>/lauf-<Nr>/`
- Scheitert der Lauf, steht dort „Mensch übernimmt“. Der Prüfer lädt dann ein von Hand exportiertes PDF hoch oder startet den Lauf noch einmal.
- Mit `PH_SICHTBAR=ja` in der `.env` läuft der Browser sichtbar mit.

### Erster Lauf gegen das echte Dash

Nur der Konto-Inhaber macht das, und nur in dieser Reihenfolge. **Gegen das echte Dash ist das Skript noch nie gelaufen.**

1. Den eigenen PriceHubble-Vertrag lesen: automatischer Zugriff, Weitergabe von Dossiers, gewerbliche Nutzung. Verbietet er automatischen Zugriff, endet es hier. Dann gilt der Weg „von Hand hochladen“.
2. Die zwei Schalter `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja` nur für diese Sitzung setzen, nicht dauerhaft in der `.env`. Solange sie stehen, legt jeder Klick auf „Für 300 € kaufen“ ein Dossier im echten Dash an. Die Angebotsseite warnt dann in einem roten Hinweis.
3. Vermessung: erledigt am 03.12.2026, Ergebnis in [docs/pricehubble-formular.md](docs/pricehubble-formular.md). Nur wenn PriceHubble das Formular ändert: `npm run ph:vermessen` liest die Bauart neu, ohne etwas einzutragen.
4. Einmal im Fenster des Skripts anmelden. Das Skript hat ein eigenes Browser-Profil (`.pw-profile/`). Eine Anmeldung im eigenen Browser gilt dort nicht. Das Skript tippt kein Passwort.
5. Probelauf: zusätzlich `PH_TROCKEN=ja` setzen, Server starten, die Demo bis zum Kauf des Hausdossiers durchklicken. Das Skript füllt das Formular aus und hält vor „Dossier anlegen“ an.
6. Echter Lauf: `PH_TROCKEN=nein`, Server neu starten, in der Ansicht des Prüfers „Lauf noch einmal starten“.
7. Scheitert der echte Lauf nach dem Klick auf „Dossier anlegen“, startet kein zweiter: Im Dash liegt dann schon ein Dossier. Es von Hand als PDF exportieren und in der Ansicht des Prüfers hochladen.

Vermessung und Läufe zählen zusammen: höchstens 5 Zugriffe auf das echte Dash in 24 Stunden.

Das Skript fasst nur Dossiers an, deren Titel mit `ImmoBoost-Demo` beginnt. Es öffnet nie die Dossier-Liste. Die Anmeldung liegt im Ordner `.pw-profile/`, der nicht ins Repo kommt.

## KI-Schlüssel einrichten

1. Die Datei `.env.example` nach `.env` kopieren.
2. In `.env` hinter `ANTHROPIC_API_KEY=` den eigenen Schlüssel eintragen. Die Datei `.env` kommt nie ins Repo.
3. Server neu starten. In der Startmeldung steht dann `"ki":"claude"`.

Geschätzte Kosten mit dem Standardmodell: Check mit 20 Bildern 0,20 $, neue Anzeige mit Nachher-Prüfung 0,13 $. Gemessen ist das noch nicht. Tokens und Kosten jedes Aufrufs stehen im Log (`data/log/immoboost.log`) und in der Tabelle `ki_lauf`.

## Tests

- `npm test` startet alle Tests. Sie laufen ohne KI-Schlüssel und ohne Internet. Ein Test erzeugt ein echtes PDF, zwölf Tests steuern einen echten Browser gegen die nachgebaute Formularseite. Sie werden übersprungen, wenn der Browser fehlt. Das echte PriceHubble-Dash berührt kein Test.
- `npm run typecheck` prüft die Typen.

## Fallen

- **Port 8810 belegt:** in `.env` einen anderen `IMMOBOOST_PORT` setzen. Die Links in den Mails richten sich nach dem Port.
- **„Das PDF ist gerade nicht verfügbar“:** Der Browser für die PDF-Erzeugung fehlt. Einmal `npm run einrichten` ausführen. Der Befehl lädt Chromium in den Projektordner `.pw-browsers/` (rund 300 MB Download).
- **Sichtbarer Browser startet nicht („spawn UNKNOWN“):** Der Browser lag im Benutzerordner und der Server lief aus einer verpackten Windows-App. Die Browser gehören in den Projektordner: `npm run einrichten`.
- **Änderungen am Code wirken nicht:** `npm start` lädt den Code nur beim Start. Server neu starten oder `npm run dev` nehmen.
- **Alte Gestaltung im Browser:** Nach Änderungen an `src/public/stil.css` oder `app.js` die Zahl `STAND` in `src/views/layout.tsx` hochzählen.
- **Report-PDF zeigt alten Stand:** Das PDF wird je Vorgang einmal erzeugt und liegt dann in `data/pdf/`. Ordner löschen oder `npm run demo:reset`.
- **Demo zurücksetzen:** `npm run demo:reset` löscht Datenbank, Uploads, PDFs, Dossiers und Lauf-Protokolle im Ordner `data/`. Vorher den Server beenden. Die Anmeldung bei PriceHubble in `.pw-profile/` bleibt.
- **Hausdossier bleibt bei „wird erstellt“ stehen:** Der Browser für den Lauf fehlt (`npm run einrichten`), oder ein anderer Lauf ist noch aktiv. Es läuft immer nur einer. Der Grund steht in der Ansicht des Prüfers.
- **`PH_ZIEL=echt` wirkt nicht:** Das echte Dash ist nur mit zusätzlich `PH_VERTRAG_GEPRUEFT=ja` das Ziel. Die Startmeldung zeigt `"pricehubble":"nachbau"` oder `"echt"`.
- **Server während eines Laufs beendet:** Beim nächsten Start steht der Vorgang auf „Mensch übernimmt“. In der Ansicht des Prüfers den Lauf noch einmal starten.
- **Abruf abgelehnt:** Antwortet Kleinanzeigen mit einer Sperre, bittet die Seite um Text und Fotos. Das ist gewollt, Sperren werden nicht umgangen.
- **Mehr als 5 Checks pro Stunde:** In `.env` `CHECKS_PRO_STUNDE` höher setzen.
- **Windows:** Dateien mit Rückstrichen im Inhalt nicht über die Shell schreiben. Doppelte Rückstriche kommen dort halbiert an.

## Aufbau

```
docs/      Spezifikation und Entscheidungen (ADR)
konfig/    Gewichte der 8 Bereiche
demo/      Beispiel-Anzeige, Platzhalter-Bilder, Marktband, feste Beispielantworten, Musterexposé
src/
  app.tsx, routen/   Seitenaufrufe (Hono)
  views/             Seiten als serverseitiges HTML
  domain/            Regeln ohne Datenbank: Score, Hebel, Belege, Zustände, Prüfung der neuen Anzeige
  vorgang/           Abläufe: Check, Bestätigung, Kauf, Löschen
  ki/                Prompts, Schema, Claude-Anbindung, feste Demo-Antworten
  report/, mail/, pdf/
test/      Tests
data/      entsteht beim Start: Datenbank, Uploads, PDFs, Log (nicht im Repo)
```
