# ADR 0009: Fortschritt langer Läufe im Hintergrund, Stand in der Datenbank, Abfrage per Polling

**Datum:** 03.12.2026 · **Status:** angenommen · **Phase:** nach P4, Version 0.7.0

## Kontext

Der Gratis-Check mit echter KI dauert bis zu einer Minute, die neue Anzeige bis zu zwei. Bisher blockierte das Absenden des Formulars, bis alles fertig war, und die Seite zeigte so lange einen Drehkreis. Christian hat das am 03.12.2026 mit einer echten Anzeige getestet und will sehen, was im Hintergrund passiert: Schritte, Balken, Restzeit, dazu einen Knopf zum Abbrechen.

Der Hausdossier-Lauf arbeitet schon im Hintergrund (`src/vorgang/dossier.ts`) und schreibt sein Protokoll Schritt für Schritt in die Tabelle `ph_lauf`. Check und neue Anzeige hatten nichts Vergleichbares. Die KI wurde in einem Stück abgefragt, ohne Teilstand.

Zielgruppe: Privatverkäufer, eher 45+, wenig technikaffin. Die Seiten sind serverseitig gerendert, ohne Framework, mit wenig eigenem JavaScript und einer strengen Content-Security-Policy (keine Inline-Stile, keine Inline-Skripte).

## Entscheidungen von Christian (03.12.2026)

1. Umfang: Gratis-Check, neue Anzeige und Hausdossier-Lauf. Kurze Klicks behalten den Drehkreis.
2. Der Balken rückt nur bei wirklich fertigen Schritten vor, dazu eine Restzeit aus gemessenen Läufen.
3. Schritte in Klartext plus neutrale Fakten aus der Anzeige. Urteile erst im Ergebnis.
4. Abbrechen stoppt den Lauf, löscht die abgerufenen Daten und führt zurück ins Formular mit erhaltenen Eingaben.

## Optionen

**Wo läuft die Arbeit?**

1. **Weiter im Aufruf des Formulars, Fortschritt als gestreamte Antwort.** Kein Hintergrund nötig. Aber: Schließt der Nutzer den Tab, ist der Lauf weg, ein zweiter Tab sieht nichts, und ohne JavaScript bleibt nur der Drehkreis.
2. **Hintergrund-Lauf im Serverprozess, der Aufruf antwortet sofort mit einer Weiterleitung.** Dasselbe Muster wie beim Hausdossier-Lauf. Der Lauf überlebt Tab-Schließen und Neuladen.
3. **Eigene Warteschlange mit eigenem Prozess.** Überlebt auch einen Neustart des Servers. Für eine lokale Demo mit einem Prozess zu viel Bau.

**Wie erfährt die Seite den Stand?**

1. **Polling:** Die Seite fragt zweimal je Sekunde `GET /v/<id>/stand` ab und bekommt die Anzeige als HTML-Stück.
2. **Server-Sent Events:** eine offene Verbindung, der Server schickt jede Änderung sofort.
3. **WebSocket:** beide Richtungen, hier ohne Nutzen.

**Wo liegt der Stand?**

1. **Nur im Arbeitsspeicher.** Am einfachsten, aber nach einem Neustart zeigt ein Vorgang ewig „läuft“.
2. **In der Datenbank (SQLite), eine Zeile je Lauf.** Jede Seite und jeder Tab liest dasselbe.

## Entscheidung

**Hintergrund-Lauf (Option 2), Polling (Option 1), Stand in der Datenbank (Option 2).**

- **Neue Tabelle `lauf`** (Migration 7, nur `CREATE TABLE`, vorhandene Daten bleiben unberührt): Vorgang, Art (`check` oder `anzeige`), Status, Schritte als JSON, Start und Ende. Der Hausdossier-Lauf bleibt in `ph_lauf`, seine Schritte werden für die Anzeige in Klartext übersetzt.
- **Status eines Laufs:** `laeuft` → `fertig`, `fehler` oder `abgebrochen`. Danach ändert er sich nicht mehr. Die Regel steht neben den Zuständen des Vorgangs in `src/domain/zustand.ts`, mit Tests. **Neue Zustände des Vorgangs braucht es nicht:** Ein laufender Check steht auf `eingegeben`, eine bezahlte Anzeige in Arbeit auf `anzeige_bezahlt`, ein Hausdossier in Arbeit auf `ph_laeuft`. Ein abgebrochener Check wird gelöscht und braucht deshalb keinen Zustand.
- **Polling statt Server-Sent Events:** Ein Schritt dauert Sekunden, zwei Abfragen je Sekunde reichen. Polling braucht keine offene Verbindung, funktioniert hinter jedem Proxy, und derselbe Abruf bedient zwei Tabs. Ohne JavaScript lädt die Seite sich alle 3 Sekunden selbst neu (`<noscript>` mit `meta refresh`) und zeigt denselben Stand. Mit Server-Sent Events gäbe es zwei Wege für dieselbe Anzeige.
- **Die Anzeige rendert der Server.** Der Abruf liefert dasselbe HTML-Stück wie die Seite. Das Skript (`src/public/app.js`) tauscht nur Klassen, Texte und den Wert des Balkens. So gibt es eine Quelle für die Anzeige, und die Content-Security-Policy bleibt, wie sie ist. Der Balken ist ein `<progress>`-Element, weil Inline-Stile verboten sind.
- **Jeder Schritt ist ein echter Schritt.** Der Lauf meldet Beginn und Ende jedes Schritts an der Stelle, an der die Arbeit geschieht. Der Balken rechnet nur mit fertigen Schritten und fertigen Teilschritten (ein Foto, ein Bereich). Es gibt keinen Zeit-Balken.
- **Streaming der KI:** Der Aufruf läuft über `client.beta.messages.stream`. Aus dem Teiltext liest der Code, wie viele der 8 Bereiche fertig sind und welcher gerade geschrieben wird (`src/ki/teilstand.ts`). Angezeigt werden nur Zähler und Name, nie Punkte oder Text. Geprüft und gespeichert wird weiter nur die fertige Antwort.
- **Restzeit:** Summe der erwarteten Dauer der offenen Schritte. Für KI-Schritte der Median der letzten 10 echten Läufe je Zweck aus `ki_lauf` (ohne feste Demo-Antworten und ohne abgebrochene Läufe), sonst ein hinterlegter Erfahrungswert (`ERFAHRUNG_MS` in `src/domain/fortschritt.ts`). Für den Hausdossier-Lauf der Median der letzten fertigen Läufe aus `ph_lauf`. Die Restzeit steht in Worten da, ist nie negativ, und heißt „dauert etwas länger als üblich“, sobald ein Schritt ein Fünftel und eine Sekunde über der Erwartung liegt. Sie rechnet nicht aus dem Tempo des laufenden Aufrufs hoch: Die KI denkt erst nach und schreibt dann schnell (gemessen am 03.12.2026: 17 Sekunden bis zum ersten Bereich, danach rund 2,5 Sekunden je Bereich), eine Hochrechnung spränge.
- **Abbrechen:** Jeder Lauf hat einen `AbortController` im Arbeitsspeicher. Abbrechen löst ihn aus. Der Abruf der Anzeige (`fetch` mit Signal) und der KI-Aufruf (Signal an das SDK) brechen wirklich ab, der Lauf schreibt danach nichts mehr.
  - **Check:** Der Vorgang wird mit Bildern gelöscht. Die Antwort auf den Knopf ist das Formular mit Link, Häkchen und selbst eingefügtem Text. Fotos muss der Nutzer neu auswählen, ein Browser lässt sich keine Dateien vorbelegen.
  - **Neue Anzeige:** Der Lauf stoppt, der Teiltext wird verworfen. Die Zahlung bleibt, der Vorgang steht weiter auf `anzeige_bezahlt`, der Verkäufer kann neu schreiben lassen.
  - **Hausdossier:** Abbrechen geht nur, solange das Protokoll den Schritt `anlegen_klick` nicht enthält. Danach kann bei PriceHubble ein Dossier liegen, und ein Abbruch ließe es dort zurück. Der Browser wird geschlossen, die Screenshots des Laufs werden gelöscht, der Vorgang geht auf `mensch_uebernimmt` mit dem Grund `verkaeufer_abbruch`. Der Verkäufer kann die Erstellung selbst neu starten, der Prüfer sieht den Vorgang in seiner Liste.
  - **Kosten bis zum Abbruch** stehen in `ki_lauf` mit `stop_reason = 'abgebrochen'`. Die Eingabe-Tokens sind gemessen (erste Meldung des Streams). Die Ausgabe-Tokens bis zum Abbruch meldet die Schnittstelle nicht mehr: Sie sind aus der Länge des Teiltexts geschätzt (3 Zeichen je Token, eher zu hoch als zu niedrig). `ki_lauf.vorgang_id` hat bewusst keinen Fremdschlüssel, die Zeile überlebt das Löschen des Vorgangs.
  - **Grenze „5 Checks pro Stunde“:** Ein abgebrochener Check zählt mit. Gezählt wird beim Absenden, und bis zum Abbruch sind Abruf und KI-Kosten schon entstanden.
- **Neustart des Servers:** Beim Start gehen alle Läufe mit Status `laeuft` auf `fehler` (Grund `neustart`), ein Check dazu auf `kein_ergebnis`. Die Seite zeigt den Fehler am Schritt und den Weg zurück ins Formular. Muster wie `raeumeHaengendeLaeufeAuf`.
- **Schaulauf der Demo:** Mit festen Antworten ist ein Check in unter einer Sekunde fertig. `IMMOBOOST_DEMO_PAUSE_MS` (Standard 5000, in Tests 0) lässt den Lauf nach jedem echten Schritt kurz anhalten. Das gilt nur mit festen Antworten. Die Seite sagt es.
- **Datenordner:** `IMMOBOOST_DATEN` legt Datenbank, Uploads und das Browser-Profil der nachgebauten Seite in einen eigenen Ordner. So läuft ein zweiter Server auf einem anderen Port neben dem ersten.

## Folgen

- Das Absenden antwortet sofort. Der Nutzer sieht, was geschieht, und kann abbrechen.
- Formfehler (kein Link, zu kurzer Text, fehlendes Häkchen, zu viele Bilder) stehen weiter sofort am Formular. Was erst bei der Arbeit scheitert (Abruf gesperrt, Datei ist kein Bild, KI nicht erreichbar), steht am Schritt, mit dem, was der Nutzer tun kann. Für diese Fälle gibt es jetzt einen Vorgang im Zustand `kein_ergebnis`, den die 24-Stunden-Regel löscht.
- Hochgeladene Bilder liegen bis zum Schritt „Fotos aufbereiten“ im Arbeitsspeicher des Servers. Nach einem Neustart sind sie weg, der Vorgang endet dann mit Fehler.
- Der Lauf hängt am Serverprozess. Ein Neustart beendet ihn, es gibt keinen Wiederanlauf. Für einen echten Betrieb mit mehreren Prozessen gehört eine Warteschlange dazu.
- Zwei Abfragen je Sekunde und Tab. Für eine lokale Demo ohne Belang, für einen echten Betrieb mit vielen Nutzern wären Server-Sent Events sparsamer.
- Die Restzeit ist eine Schätzung aus wenigen Läufen. Mit dem ersten echten Lauf ersetzt der Messwert den Erfahrungswert.
- Die Ausgabe-Tokens eines abgebrochenen KI-Aufrufs sind geschätzt. Die Abrechnung von Anthropic gilt.
- Bricht der Verkäufer den Hausdossier-Lauf ab, bleibt das Dossier bezahlt (simuliert). Eine Rückabwicklung des Kaufs gibt es nicht.
