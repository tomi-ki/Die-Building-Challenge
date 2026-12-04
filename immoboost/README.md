# ImmoBoost

ImmoBoost prüft die Kleinanzeige eines privaten Immobilien-Verkäufers. Der Check ist kostenlos und zeigt einen Score von 0 bis 100 und die zwei bis drei wichtigsten Hebel. Danach folgen der Report gegen bestätigte E-Mail, die neu geschriebene Anzeige für 15 €, ein Musterexposé und das Hausdossier für 300 €. Projekt von Gruppe 3 der Building Challenge #5.

**Stand 03.12.2026 (Version 0.6.0, Hausdossier als Maklereinschätzung):** Das Hausdossier ist die Einschätzung, die sonst ein Makler macht: mit Preisempfehlung, Unterlagen-Checkliste und Vermarktungsplan. Fehlen in der Anzeige Baujahr, Flächen oder Straße, trägt der Verkäufer sie auf der Angebotsseite selbst ein. Die ganze Treppe läuft im Look „Warm und persönlich“: Gratis-Check, Report als Seite und PDF, Bestätigung per Mail, Demo-Postfach, neue Anzeige mit Vorher/Nachher, Musterexposé, Kauf des Hausdossiers mit Browser-Lauf, das zusammengeführte Hausdossier, die Freigabe durch einen Prüfer und das Makler-Dashboard mit Anmeldung. Ohne weitere Einstellung geht der Lauf an eine nachgebaute Formularseite, nicht an PriceHubble. Was genau gebaut wird, steht in [docs/spec.md](docs/spec.md).

**Neu in 0.9.0 (03.12.2026):** neues Logo und Petrol als zweite Farbe, Belege als kurze Marken statt langer Streifen, jedes kleine Bild öffnet sich per Klick groß, ein neues Musterexposé mit erzeugten Bildern, Grundrissen und Räumen als „Ist und Soll“. Die Bildwerkstatt hellt Fotos ohne KI auf („Ist“) und nimmt Einrichtungsvorschläge an („Soll“). Marktwert und Spanne liest die App selbst aus dem PriceHubble-PDF, der Prüfer kann sie überschreiben. Einzelheiten: [CHANGELOG.md](CHANGELOG.md).

## Starten

Voraussetzung: Node.js ab Version 22.13 (`node -v` zeigt die Version).

- **Windows:** im Ordner `immoboost` doppelt auf `start.cmd` klicken. Beim ersten Mal lädt das Skript die Pakete und den Browser für die PDF-Erzeugung. Nach einem Update des Repos lädt es fehlende Pakete nach.
- **Andere Systeme:** im Ordner `immoboost` erst `npm install`, dann einmal `npm run einrichten`, dann `npm start`.

Danach im Browser `http://127.0.0.1:8810` öffnen. Der Server ist nur auf dem eigenen Rechner erreichbar.

**Zweiter Server neben dem ersten** (Probe, Test): je Start einen eigenen Port und einen eigenen Datenordner setzen, zum Beispiel `IMMOBOOST_PORT=8811` und `IMMOBOOST_DATEN=C:\Temp\immoboost-probe`. Ohne `IMMOBOOST_DATEN` liegt alles im Ordner `data/`. Zwei Server auf demselben Datenordner stören sich. Die Startzeile nennt Port und Ordner.

## Zugänge für Makler und Prüfer einrichten

Freigabe und Makler-Dashboard liegen hinter einer Anmeldung. Die Zugänge stehen nicht im Repo, jeder legt sie selbst an:

1. Die Datei `.env.example` nach `.env` kopieren (falls noch nicht geschehen).
2. In `.env` die vier Zeilen `DEMO_MAKLER_LOGIN`, `DEMO_MAKLER_PASSWORT`, `DEMO_PRUEFER_LOGIN`, `DEMO_PRUEFER_PASSWORT` ausfüllen. Passwörter mit mindestens 10 Zeichen, die zwei Logins verschieden.
3. Server neu starten. In der Datenbank steht nur der Hash. Fehlt ein Zugang, sagt es die Startmeldung und die Seite `/anmelden`.

Was in der `.env` steht, gilt: Ein neues Passwort ersetzt das alte, eine leere Zeile sperrt das Konto. Regeln dazu in [ADR 0007](docs/adr/0007-anmeldung-makler-und-pruefer.md).

## Demo-Durchlauf

1. Startseite mit dem Link des Maklers öffnen: `http://127.0.0.1:8810/?m=demo-makler`. Dort steht dann der Makler, der ImmoBoost empfiehlt. Ohne `?m=` gibt es keinen Makler und später keine Frage nach der Weitergabe.
2. Unter dem Link-Feld „Beispiel-Anzeige einsetzen“ klicken, dann „Anzeige kostenlos prüfen“. Die nächste Seite zeigt den Fortschritt: sieben Schritte mit Haken, Balken und Restzeit, dazu den Knopf „Abbrechen“. Mit festen Demo-Antworten dauert das rund 5 Sekunden (`IMMOBOOST_DEMO_PAUSE_MS`), mit echter KI rund 40 Sekunden.
3. Die Ergebnisseite zeigt Score 48, drei Hebel mit Beleg und den gesperrten Rest.
4. Unten eine E-Mail-Adresse eintragen (eine erfundene genügt, es wird nichts verschickt) und „Report kostenlos per E-Mail“ klicken.
5. Im Hinweis auf „Demo-Postfach“ klicken, die Mail öffnen und den Bestätigungslink anklicken.
6. Der Report öffnet sich: alle 8 Bereiche, Preis im Vergleich, Fragen der Kaufinteressenten. „Report als PDF“ zeigt dasselbe als PDF.
7. Unten „Angebot ansehen“, dann „Für 15 € kaufen“. Die Zahlung ist simuliert. Die nächste Seite zeigt, wie die Anzeige entsteht: schreiben, gegen das Original prüfen, neu bewerten, Punktzahl rechnen.
8. Die Seite „Ihre neue Anzeige“ zeigt Vorher 48 und Nachher 63, den neuen Titel, die neue Beschreibung mit markierten Lücken, die Bildreihenfolge und die Pflichtangaben aus dem Energieausweis.
9. Unten „Musterexposé ansehen“.
10. Unten „Hausdossier für 300 € ansehen“. Die Seite zeigt, was im Dossier steht (Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan), was aus der Anzeige stammt, was angenommen wird und was leer bleibt. Bei der Beispiel-Anzeige fehlt nichts, die Straße ist freiwillig. Bei einer Anzeige ohne Baujahr, Flächen oder Straße erscheinen dort Felder zum Nachtragen.
11. „Für 300 € kaufen“ (simuliert). Die nächste Seite heißt „Wir bereiten Ihre Fotos auf“: Der Vorgang wartet auf die Bildwerkstatt des Prüfers. Dort steht kein Balken und keine Zeitangabe, weil ein Mensch arbeitet.
12. Unten „Ansicht des Prüfers (Demo)“. Die Seite verlangt die Anmeldung als Prüfer (Zugang aus der `.env`). Dort „Zur Bildwerkstatt“, dann „Beispiel-Bilder der Demo laden“ (fester Satz aus dem Repo, 0 Credits). Jedes Bild annehmen oder verwerfen, wenn gewünscht ein anderes Titelbild wählen, dann „Bilder freigeben und Lauf starten“. „Ohne KI-Bilder fortfahren“ geht auch. Der Lauf gegen die nachgebaute Seite dauert 5 bis 10 Sekunden, die Seite des Verkäufers zeigt dabei die Schritte mit Balken.
13. Die Seite des Prüfers zeigt jetzt die Karte „Freigabe“: „Vorschau des Hausdossiers öffnen“ zeigt das ganze PDF als Entwurf (seit 0.10.0 aus einem Guss, 13 Seiten bei der Beispiel-Anzeige ohne KI-Bilder): Deckblatt mit Titelbild, Marktwert-Karte und Inhaltsverzeichnis, Teil 1 Marktwert (eigene Wert-Seite mit Preisempfehlung, dahinter die Marktanalyse im eigenen Rahmen, in der Demo ein Platzhalter von der nachgebauten Seite), Teil 2 unsere Einschätzung, Teil 3 Foto-Leitfaden. Jede Seite ab Seite 2 trägt denselben Kopf und Fuß. PriceHubble wird im Dossier nicht genannt (ADR 0011). Darunter stehen die Annahmen.
14. „Freigeben und senden“. Der Vorgang steht danach auf „gesendet“.
15. Im Demo-Postfach liegt die Mail „Ihr ImmoBoost-Hausdossier ist fertig“. Der Link darin öffnet das Hausdossier. Auf der Seite des Verkäufers (`/v/<Vorgang>/dossier`) steht „Ihr Hausdossier ist fertig“.
16. Auf derselben Seite unten die Karte „Kontakt an Maria Beispiel?“: Häkchen setzen, Name und Telefon nach Wunsch, „Einwilligung speichern“. Im Postfach liegt die Bestätigung mit dem Link zum Widerruf.
17. Abmelden, dann als Makler anmelden: `/makler` zeigt den Kontakt mit Objekt, Score, Stufe, Zeitpunkt und Wortlaut der Einwilligung. Status und Notiz lassen sich speichern.
18. Zurück auf der Seite des Verkäufers „Einwilligung widerrufen“: Der Kontakt ist im Dashboard weg.

`npm run demo:reset` setzt alles zurück (Server vorher beenden).

## Was echt ist und was nicht

| Teil | Stand |
|---|---|
| Beispiel-Anzeige | erfunden. Kein echtes Objekt, keine echte Person. |
| Bilder der Beispiel-Anzeige | zwei Beispielbilder, mit einem Bildgenerator erzeugt und so gekennzeichnet. Kein echtes Haus steht zum Verkauf. |
| Bilder der Startseite und des Musterexposés | Fotos von Pixabay, auf der Startseite dazu das erzeugte „vorher“-Bild. Herkunft und Lizenz: [docs/bildnachweise.md](docs/bildnachweise.md), in der Demo unter `/bildnachweise`. |
| Kundenstimmen | gibt es nicht. Die Startseite zeigt nur, was die Demo selbst misst. |
| Bewertung ohne KI-Schlüssel | feste, von Hand geschriebene Beispielantworten (Check, neue Anzeige, Nachher-Prüfung). Jede Seite zeigt das in einem gelben Hinweis. Eigene Anzeigen werden dann nicht geprüft. |
| Bewertung mit KI-Schlüssel | Aufrufe der Claude-API. **Noch nicht mit echtem Schlüssel getestet.** |
| Score, Reihenfolge der Hebel, Belegprüfung, Preisvergleich, Zahlenprüfung der neuen Anzeige | rechnet der Code, mit Tests. |
| Report | entsteht ohne weiteren KI-Aufruf aus der gespeicherten Bewertung. Das PDF erzeugt ein unsichtbarer Chromium auf dem eigenen Rechner. |
| E-Mail | **simuliert.** Keine Mail verlässt den Rechner. Jede Mail steht im Demo-Postfach (`/postfach`). Bestätigung per Link, Einwilligung mit Wortlaut und Zeitpunkt und Widerruf sind echt gebaut. |
| Zahlung | **simuliert.** Kein Zahlungsdienst, keine Zahlungsdaten. Die Datenbank nimmt nur Zahlungen mit dem Kennzeichen „simuliert“ an. |
| Musterexposé | ein festes Muster für alle, Inhalt in `demo/musterexpose.json`. Mit `EXPOSE_PREIS_EUR` über 0 liegt es hinter einem simulierten Bezahlknopf. |
| Hausdossier, Lauf bei PriceHubble | **Nachbau als Standard.** Das Browser-Skript läuft echt, ohne Schalter aber gegen eine nachgebaute Formularseite im Repo. Das PDF daraus ist ein Platzhalter ohne Marktwertschätzung. Am echten Dash hat das Skript am 03.12.2026 mit dem Konto-Inhaber ein Dossier angelegt und in einem zweiten Lauf exportiert. Ein Lauf, der beides in einem Zug schafft, steht aus. |
| Hausdossier als PDF | echt gebaut: Deckblatt, Wert-Seite, Befund und Foto-Leitfaden erzeugt ein unsichtbarer Chromium. Die Seiten des PriceHubble-PDF werden gezeichnet, beschnitten und als Bilder in den eigenen Rahmen gesetzt (`src/pdf/raster.ts`), `pdf-lib` führt alles zusammen und setzt Kopf und Fuß. Der Befund kommt ohne KI-Aufruf aus den gespeicherten Daten. In der Demo ist die Marktanalyse der Platzhalter der nachgebauten Seite, das Dossier sagt das auf der Wert-Seite. |
| Freigabe | echt gebaut: Ohne Freigabe durch einen angemeldeten Prüfer gibt es für den Verkäufer kein Dossier. |
| Anmeldung | echt gebaut: scrypt-Hash, signierter Cookie, getrennte Rollen. Die zwei Konten sind Demo-Konten aus der `.env`. Registrierung und „Passwort vergessen“ gibt es nicht. |
| Makler-Dashboard, Einwilligung, Widerruf | echt gebaut, mit Tests. Die Kontakte sind in der Demo erfunden. An einen echten Makler geht nichts. |
| Annahmen im Hausdossier | rechnet der Code, mit Tests. Die Näherungsadresse stammt aus `demo/naeherung-adressen.json` (von Hand gepflegt, ein Eintrag). |
| Link einer echten Anzeige | wird genau einmal abgerufen, wenn das Häkchen „meine eigene Anzeige“ gesetzt ist. Regeln in [ADR 0005](docs/adr/0005-einzelabruf-der-eigenen-anzeige.md). Ohne KI-Schlüssel endet das mit „noch nicht eingerichtet“. |
| Link der Beispiel-Anzeige | lädt Demo-Daten aus dem Repo, ohne Abruf. |
| Löschen | Vorgänge ohne bestätigte E-Mail löscht der Server nach 24 Stunden, mit Bildern und Mails. Er räumt beim Start und danach stündlich auf. |

## Hausdossier und PriceHubble

Nach der neuen Anzeige kann der Verkäufer das Hausdossier für 300 € kaufen (Zahlung simuliert). Die Angebotsseite zeigt vorher, was aus der Anzeige stammt, was ImmoBoost annimmt und was leer bleibt. Nach dem Kauf füllt ein Browser-Skript das Formular „Neues Dossier“ aus, lädt die Fotos hoch und speichert das PDF. Regeln dazu in [ADR 0002](docs/adr/0002-pricehubble-automatisierung.md).

**Ohne weitere Einstellung geht der Lauf an eine nachgebaute Formularseite** (`/ph-nachbau`), nicht an PriceHubble. Das PDF daraus ist ein Platzhalter ohne Marktwertschätzung. Jede Seite sagt das in einem gelben Hinweis.

- Stand für den Verkäufer: `/v/<Vorgang>/dossier`
- Ansicht des Prüfers mit Freigabe, Protokoll und Screenshots: `/pruefer` (Anmeldung als Prüfer)
- Fertiges Hausdossier für den Verkäufer: `/v/<Vorgang>/hausdossier.pdf` (erst nach der Freigabe)
- Makler-Dashboard: `/makler` (Anmeldung als Makler)
- Protokoll als Dateien: `data/ph-protokolle/<Vorgang>/lauf-<Nr>/`
- Bei einem echten PriceHubble-PDF trägt der Prüfer vor der Freigabe Marktwert und Spanne ein und entscheidet über die letzte Seite des Reports (im echten Export „Preisstrategie“ mit dem Ansprechpartner des Kontos). Ohne beides bleibt die Freigabe gesperrt.
- Scheitert der Lauf, steht dort „Mensch übernimmt“. Der Prüfer lädt dann ein von Hand exportiertes PDF hoch oder startet den Lauf noch einmal.
- Mit `PH_SICHTBAR=ja` in der `.env` läuft der Browser sichtbar mit.

### Bildwerkstatt: KI-Bilder für das Hausdossier

Zwischen Kauf und Lauf liegt die Bildwerkstatt (ADR 0010). Der Prüfer entscheidet dort, welche Bilder in die Galerie gehen. Die App erzeugt selbst kein Bild: Eine Claude-Session mit Higgsfield-Anschluss arbeitet nach `docs/bildwerkstatt.md` und spricht mit der App über Befehle.

- Seite des Prüfers: `/pruefer/<Vorgang>/bilder`
- Befehle: `npm run bild -- liste`, `auftrag <Vorgang>`, `deckel <Vorgang>`, `buchen <Vorgang> --modell <Kennung>`, `einlesen …`, `verwerfen <Buchung>`, `storno <Buchung>`
- Deckel: 100 Credits am Tag (`BILDER_CREDITS_PRO_TAG`), 12 KI-Bilder je Dossier, Preise in `konfig/bilder.json`. Erst buchen, dann erzeugen. Ohne Buchung wird nichts eingelesen.
- In die Galerie gehen nur Fotos der Anzeige und angenommene aufgewertete Fassungen dieser Fotos, mit dem Vermerk „KI-aufgewertet“ im Bild. Beispielbilder stehen nur im Foto-Leitfaden, mit dem Vermerk „Beispielbild, kein Foto Ihres Hauses“.
- Dateien: `data/bildwerkstatt/<Vorgang>/` mit `auftrag.json`, `ki/` (eingelesene Bilder) und `galerie/` (die Upload-Dateien, nummeriert in der Reihenfolge der Galerie).
- Die Fotos gehen einzeln und nacheinander ins Formular, das Titelbild zuerst. `PH_FOTOS=zusammen` stellt auf die frühere Übergabe in einem Stück zurück.

### Erster Lauf gegen das echte Dash

Nur der Konto-Inhaber macht das, und nur in dieser Reihenfolge. Stand 03.12.2026: Anlegen und Export sind am echten Dash je einmal gelungen, aber in zwei Läufen (ADR 0002). **Die Anleitung für einen ganzen Durchlauf mit einer echten Anzeige steht in [docs/echter-durchlauf.md](docs/echter-durchlauf.md).**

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

**Mit Schlüssel kostet jeder Klick, auch mit der Beispiel-Anzeige.** Für Proben und das Demo-Video gibt es den Schalter `IMMOBOOST_KI=attrappe`: Er erzwingt die festen Demo-Antworten auch mit Schlüssel, es geht kein KI-Aufruf raus. Am besten nur je Start setzen (`$env:IMMOBOOST_KI = "attrappe"`, dann `npm start`), nicht in der `.env`. Vor dem ersten Klick die Startzeile lesen: `"ki":"attrappe"` oder `"ki":"claude"`. Ein unbekannter Wert bricht den Start ab.

Geschätzte Kosten mit dem Standardmodell: Check mit 20 Bildern 0,20 $, neue Anzeige mit Nachher-Prüfung 0,13 $. Gemessen sind zwei Checks der Beispiel-Anzeige mit zwei Fotos am 03.12.2026: 0,12 $ (6.096 Eingabe-, 4.857 Ausgabe-Tokens) und, gestreamt, 0,13 $ in 41 Sekunden (6.096 Eingabe-, 5.102 Ausgabe-Tokens). Tokens und Kosten jedes Aufrufs stehen im Log (`data/log/immoboost.log`) und in der Tabelle `ki_lauf`. Das Fenster des Servers zeigt nur die Startmeldungen.

## Tests

- `npm test` startet alle Tests. Sie laufen ohne KI-Schlüssel und ohne Internet. Zwei Tests erzeugen ein echtes PDF (Report und Hausdossier), vierzehn Tests steuern einen echten Browser gegen die nachgebaute Formularseite, fünf prüfen die Fortschrittsanzeige im Browser. Streaming und Abbruch der KI laufen gegen einen lokalen Server, der die Schnittstelle nachspielt. Ein weiterer fährt mit echtem Browser den ganzen Weg einer Anzeige ohne Baujahr, Flächen und Straße: Nachtrag des Verkäufers, Lauf gegen die nachgebaute Seite, Freigabe, fertiges Hausdossier. Sie werden übersprungen, wenn der Browser fehlt. Das echte PriceHubble-Dash berührt kein Test.
- `npm run typecheck` prüft die Typen.

## Fallen

- **„Es ist noch kein Zugang eingerichtet“:** In der `.env` fehlen die Zeilen `DEMO_…_LOGIN` und `DEMO_…_PASSWORT`, oder ein Passwort hat weniger als 10 Zeichen. Die Startmeldung nennt, was fehlt.
- **„Zu viele Versuche“ bei der Anmeldung:** Nach 5 Fehlversuchen je Login ist eine Viertelstunde Pause. Richtige Anmeldungen zählen nicht. Ein Neustart des Servers setzt die Zählung zurück.
- **„Keine Vorschau“ beim Hausdossier:** Das PriceHubble-PDF lässt sich nicht lesen (beschädigt oder mit Passwort geschützt). In der Ansicht des Prüfers ein neues PDF von Hand hochladen.
- **Hausdossier zeigt alten Stand:** Die Vorschau entsteht bei jedem Aufruf neu. Das freigegebene Dossier wird einmal abgelegt (`data/dossier/<Vorgang>/hausdossier.pdf`) und ändert sich danach nicht mehr.
- **Seite lädt endlos, der Server antwortet nicht mehr:** Bis Version 0.6.0 blieb der Server stehen, wenn jemand ins schwarze Fenster von `start.cmd` klickte (Markier-Modus von Windows, Fenstertitel „Auswählen“). Abhilfe dort: Esc im Fenster. Seit 0.7.0 schreibt der Server nach dem Start nichts mehr ins Fenster. Laufende Meldungen stehen im Log `data/log/immoboost.log` (oder im Ordner aus `IMMOBOOST_DATEN`). Die Startmeldung nennt den Pfad.
- **Port 8810 belegt:** in `.env` einen anderen `IMMOBOOST_PORT` setzen. Die Links in den Mails richten sich nach dem Port. Für einen zweiten Server daneben zusätzlich `IMMOBOOST_DATEN` setzen.
- **Der Check ist in der Demo zu schnell oder zu langsam für das Video:** `IMMOBOOST_DEMO_PAUSE_MS` setzt, wie lange der Schaulauf mit festen Antworten insgesamt dauert (Standard 5000, 0 = aus). Mit echter KI hat der Schalter keine Wirkung.
- **Die Fortschrittsanzeige bleibt stehen:** Die Seite fragt den Stand zweimal je Sekunde ab. Ist der Server weg, fragt sie alle 3 Sekunden wieder. Nach einem Neustart zeigt sie den Fehler am Schritt und den Weg zurück zur Eingabe.
- **„Abbrechen“ fehlt beim Hausdossier:** Ab dem Klick auf „Dossier anlegen“ geht kein Abbruch mehr, sonst bliebe bei PriceHubble ein halbes Dossier zurück. Der Satz unter der Liste sagt das.
- **„Das PDF ist gerade nicht verfügbar“:** Der Browser für die PDF-Erzeugung fehlt. Einmal `npm run einrichten` ausführen. Der Befehl lädt Chromium in den Projektordner `.pw-browsers/` (rund 300 MB Download).
- **Sichtbarer Browser startet nicht („spawn UNKNOWN“):** Der Browser lag im Benutzerordner und der Server lief aus einer verpackten Windows-App. Die Browser gehören in den Projektordner: `npm run einrichten`.
- **Änderungen am Code wirken nicht:** `npm start` lädt den Code nur beim Start. Server neu starten oder `npm run dev` nehmen.
- **Alte Gestaltung im Browser:** Nach Änderungen an `src/public/stil.css` oder `app.js` die Zahl `STAND` in `src/views/layout.tsx` hochzählen.
- **Welche Version läuft:** Im Seitenfuß steht zum Beispiel `v0.7.0 · 65c30b1 · 03.12.2026` (Version aus `package.json`, Commit aus Git beim Start, Datum aus dem Changelog). Ein Klick öffnet `/version` mit allen Änderungen. Steht dort „lokal“, lief der Server ohne Git.
- **Schriften fehlen oder sehen anders aus:** Fraunces, Nunito Sans und Caveat liegen in `src/public/fonts/` und kommen vom eigenen Server. In den PDFs sind sie eingebettet (`src/pdf/druck-css.ts`). Kein Aufruf geht an einen fremden Server.
- **Fotos der Demo neu erzeugen:** `npm run demo:bilder` übernimmt die Fotos als verkleinerte Kopien aus `../HomePage-Mockups/assets/img`.
- **Report-PDF zeigt alten Stand:** Das PDF wird je Vorgang einmal erzeugt und liegt dann in `data/pdf/`. Ordner löschen oder `npm run demo:reset`.
- **Demo zurücksetzen:** `npm run demo:reset` löscht Datenbank, Uploads, PDFs, Dossiers und Lauf-Protokolle im Ordner `data/`. Vorher den Server beenden. Die Anmeldung bei PriceHubble in `.pw-profile/` bleibt.
- **Hausdossier bleibt bei „wird erstellt“ stehen:** Der Browser für den Lauf fehlt (`npm run einrichten`), oder ein anderer Lauf ist noch aktiv. Es läuft immer nur einer. Der Grund steht in der Ansicht des Prüfers.
- **`PH_ZIEL=echt` wirkt nicht:** Das echte Dash ist nur mit zusätzlich `PH_VERTRAG_GEPRUEFT=ja` das Ziel. Die Startmeldung zeigt `"pricehubble":"nachbau"` oder `"echt"`.
- **Server während eines Laufs beendet:** Beim nächsten Start steht ein Hausdossier-Vorgang auf „Mensch übernimmt“. In der Ansicht des Prüfers den Lauf noch einmal starten. Ein laufender Check endet in „kein Ergebnis“ mit dem Weg zurück zur Eingabe, ein laufendes Schreiben der Anzeige mit dem Knopf „Anzeige noch einmal schreiben“.
- **Abruf abgelehnt:** Antwortet Kleinanzeigen mit einer Sperre, bittet die Seite um Text und Fotos. Das ist gewollt, Sperren werden nicht umgangen.
- **Mehr als 5 Checks pro Stunde:** In `.env` `CHECKS_PRO_STUNDE` höher setzen. Abgebrochene Checks zählen mit.
- **Windows:** Dateien mit Rückstrichen im Inhalt nicht über die Shell schreiben. Doppelte Rückstriche kommen dort halbiert an.

## Aufbau

```
docs/      Spezifikation und Entscheidungen (ADR)
konfig/    Gewichte der 8 Bereiche, Rechenannahmen fürs Hausdossier
demo/      Beispiel-Anzeige mit zwei Beispielbildern, Marktband, feste Beispielantworten, Musterexposé
src/
  app.tsx, routen/   Seitenaufrufe (Hono)
  views/             Seiten als serverseitiges HTML
  domain/            Regeln ohne Datenbank: Score, Hebel, Verkaufskiller, Kapitalbindung, Belege, Zustände
  vorgang/           Abläufe: Check, Bestätigung, Kauf, Hausdossier, Freigabe, Weitergabe an den Makler, Löschen
  konto/             Anmeldung: Passwort-Hash, Sitzungs-Cookie
  dossier/           Befund fürs Hausdossier und sein Druckdokument
  ph/                PriceHubble-Lauf und nachgebaute Formularseite
  ki/                Prompts, Schema, Claude-Anbindung, feste Demo-Antworten
  report/, mail/, pdf/
test/      Tests
data/      entsteht beim Start: Datenbank, Uploads, PDFs, Log (nicht im Repo)
```
