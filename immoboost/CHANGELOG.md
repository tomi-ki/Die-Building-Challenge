# Changelog ImmoBoost

## 0.7.0 - 2026-12-03 (Fortschritt statt Drehkreis, noch nicht veröffentlicht)

- **Fortschrittsanzeige für lange Wartezeiten** (AK25 bis AK30, ADR 0009): Gratis-Check, neue Anzeige und Hausdossier-Lauf zeigen statt eines Drehkreises jeden Schritt in Klartext. Fertige Schritte tragen einen Haken, der laufende ist hervorgehoben mit einer Zeile, was gerade geschieht, kommende sind blass. Jeder angezeigte Schritt ist ein echter Schritt des Servers.
- **Balken und Restzeit:** Der Balken rückt nur vor, wenn ein Schritt oder Teilschritt wirklich fertig ist. Fotos und Bereiche zählen einzeln („Foto 3 von 14“, „Bereich 3 von 8: Bildwelt“). Die Restzeit steht in Worten da („noch etwa 20 Sekunden“). Sie kommt aus dem Median der letzten 10 echten Läufe je Zweck in `ki_lauf`, sonst aus einem hinterlegten Erfahrungswert. Sie ist nie negativ. Dauert ein Schritt deutlich länger, heißt es „dauert etwas länger als üblich“.
- **Neutrale Fakten unterwegs, Urteile erst im Ergebnis:** „2 Fotos gefunden“, „Titel mit 53 Zeichen“, „Preis erkannt“, „Erkannt: Ort, Preis, Wohnfläche“. Punktzahl, Punkte, Hebel und Begründungen stehen vor dem Ergebnis nirgends, auch nicht im Abruf des Stands.
- **Der KI-Aufruf wird gestreamt** (`client.beta.messages.stream`). Aus dem Teiltext liest der Code nur, wie viele Bereiche fertig sind. Geprüft und gespeichert wird weiter nur die fertige Antwort. Eine abgeschnittene Antwort endet wie bisher als „ungültig“, mit ihrem Verbrauch.
- **Check und neue Anzeige laufen im Hintergrund.** Das Absenden antwortet sofort. Tab geschlossen oder neu geladen: Der Lauf geht weiter, die Seite zeigt den Stand wieder an. Zwei Tabs zeigen denselben Stand. Mit JavaScript holt die Seite den Stand zweimal je Sekunde, ohne JavaScript lädt sie sich alle 3 Sekunden selbst neu.
- **Fehler am Schritt:** Scheitert ein Schritt (Abruf abgelehnt, Datei ist kein Bild, KI nicht erreichbar, zu wenige Belege, erfundene Zahl im neuen Text), steht der Fehler an diesem Schritt, mit dem, was der Nutzer tun kann. Der Weg zurück ins Formular behält Link und selbst eingefügten Text. Formfehler (kein Link, zu kurzer Text, fehlendes Häkchen) stehen weiter sofort am Formular.
- **Knopf „Abbrechen“** an allen drei Stellen, mit Formular-Token. Abruf und KI-Aufruf enden wirklich, binnen 2 Sekunden. Beim Check wird der Vorgang mit Bildern gelöscht, die Antwort ist das Formular mit Link und selbst eingefügtem Text. Bei der neuen Anzeige bleibt die Zahlung, der Verkäufer kann neu schreiben lassen. Beim Hausdossier-Lauf geht Abbrechen nur, solange bei PriceHubble noch nichts angelegt ist. Danach steht dort statt des Knopfs ein Satz, warum. Nach einem eigenen Abbruch startet der Verkäufer die Erstellung selbst neu.
- **Kosten bis zum Abbruch** stehen in `ki_lauf` mit `stop_reason = 'abgebrochen'`. Die Eingabe-Tokens sind gemessen, die Ausgabe-Tokens aus dem Teiltext geschätzt (3 Zeichen je Token). Ein abgebrochener Check zählt gegen die Grenze der Checks je Stunde.
- **Neustart des Servers mitten im Lauf:** Beim Start enden hängende Läufe mit Fehler am Schritt, ein Check dazu in „kein Ergebnis“. Kein Vorgang zeigt ewig „läuft“.
- **Zugänglich:** Der Stand steht als Text für Vorleseprogramme da (`aria-live`), der Balken ist ein `<progress>`-Element. Bei „Bewegung reduzieren“ bewegt sich nichts. Kein Querscrollen bei 390 px. Die Handschrift steht nur als Dachzeile, nie in einer Statuszeile.
- **Schaulauf der Demo:** Mit festen Demo-Antworten wäre ein Check in unter einer Sekunde fertig. Neuer Schalter `IMMOBOOST_DEMO_PAUSE_MS` (Standard 5000, 0 = aus): Der Lauf hält nach jedem echten Schritt kurz an, die feste Antwort kommt Bereich für Bereich. Die Seite sagt das. Mit echter KI wartet nichts künstlich.
- **Neuer Schalter `IMMOBOOST_DATEN`:** legt Datenbank, Uploads, PDFs, Protokolle und das Browser-Profil der nachgebauten Seite in einen eigenen Ordner. So läuft ein zweiter Server auf einem anderen Port neben dem ersten. `npm run demo:reset` leert genau diesen Ordner. Die Startzeile nennt den Ordner.
- **Behoben: Der Server blieb stehen, wenn jemand ins schwarze Fenster von `start.cmd` klickte.** Windows schaltet dann in den Markier-Modus, jede Ausgabe ins Fenster blockiert, und der Server antwortete auf keine Seite mehr (gemessen am 03.12.2026). Laufende Meldungen gehen jetzt nur noch in die Logdatei, ohne zu warten (`src/protokoll.ts`). Im Fenster stehen nur die Startmeldungen, dazu wo das Log liegt und wie man den Server beendet. Das Log nimmt Geheimnisse heraus: Felder wie Passwort, Cookie und Schlüssel, dazu alles, was im Text wie ein API-Schlüssel oder ein Cookie aussieht.
- **Behoben: Der Abruf per Link nahm Bilder fremder Anzeigen mit.** Auf der Seite einer Anzeige stehen Bild-Einträge auch unter „Andere Anzeigen des Anbieters“ und „Das könnte dich auch interessieren“. Im echten Lauf vom 03.12.2026 kamen so 17 Bilder in den Check, 12 davon fremd, und wurden mitbewertet. Der Leser nimmt jetzt nur noch die Galerie der Anzeige (`#viewad-product .galleryimage-element`), in der Reihenfolge der Galerie: Bild 1 der Galerie ist Bild 1 im Check und das erste Foto beim Hochladen zu PriceHubble. Trägt ein Galerie-Element keinen Bild-Eintrag, zählt die Adresse am `img` (`data-imgsrc` oder `src`). Dasselbe Bild in anderer Größe zählt einmal. Findet sich in der Galerie kein Bild, heißt es „Keine Fotos gefunden“, ohne Rückfall auf den Rest der Seite. Vorgänge aus der Zeit davor behalten ihre Bilder: Wer betroffen ist, startet den Check neu.
- Datenbank: Migration 7 legt die Tabelle `lauf` an (Fortschritt von Check und neuer Anzeige). Nur eine neue Tabelle, vorhandene Daten bleiben unberührt. Vorgänge aus der Zeit davor zeigen ihre Seiten wie bisher.
- Geändert: Eine Datei, die kein Bild ist, und ein abgelehnter Abruf erzeugen jetzt einen Vorgang im Zustand „kein Ergebnis“ mit Fehler am Schritt. Vorher stand die Meldung am Formular. Die 24-Stunden-Regel löscht diese Vorgänge.
- Gemessen am 03.12.2026 mit echter KI: ein Check der Beispiel-Anzeige mit zwei Fotos in 41 Sekunden, 0,13 $ (6.096 Eingabe-, 5.102 Ausgabe-Tokens). Die KI denkt rund 17 Sekunden nach, danach entsteht alle 2 bis 3 Sekunden ein Bereich.
- 362 Tests, davon 22 mit echtem Browser. Neu: Die nachgebaute Anzeigenseite trägt jetzt beide Abschnitte mit fremden Anzeigen, der Lauf gegen die nachgebaute PriceHubble-Seite prüft die Reihenfolge der Fotos. Dazu Fortschritt, Fehler am Schritt und Abbruch gegen die App, Streaming und Abbruch am SDK gegen einen lokalen Server, der nie antwortet, die Anzeige im Browser (ohne Neuladen, 390 px, „Bewegung reduzieren“, ohne JavaScript), Abbruch des Laufs gegen die nachgebaute Seite.

## 0.6.0 - 2026-12-03 (Hausdossier als Maklereinschätzung, noch nicht veröffentlicht)

- Das Hausdossier liest sich jetzt wie die Einschätzung, die sonst ein Makler macht. So heißt es auf dem Deckblatt, der Angebotsseite, der Startseite, im Musterexposé und in der Mail. Die Formulierung „ohne Makler“ kommt nirgends vor, ein Test prüft das.
- Neuer Baustein **Preisempfehlung** (AK22): empfohlener Angebotspreis mit Spanne, Verhandlungsspielraum, erwarteter Abschluss und der Abstand des Preises aus der Anzeige in Prozent. Die Formel steht mit eingesetzten Zahlen im Dossier. Verhandlungspuffer (5 %) und Rundung (volle 1.000 €) stehen in `konfig/dossier.json`.
- Die Grundlage der Preisempfehlung trägt der Prüfer ein: Marktwert, untere und obere Grenze aus dem PriceHubble-PDF. Pflicht vor der Freigabe, sobald ein echtes PriceHubble-PDF anhängt (Lauf gegen das echte Dash oder Hand-Upload). Geprüft wird: ganze Euro, untere Grenze ≤ Marktwert ≤ obere Grenze. Ab 50 % Abstand zum Preis der Anzeige warnt die Seite vor einem Tippfehler. Kommt ein neues PDF, verfallen die Werte.
- Ohne echtes PDF (nachgebaute Seite, Demo) rechnet der Baustein aus dem Marktband je m² mal Wohnfläche und sagt das im Dossier. Fehlt die Grundlage, steht dort keine Zahl, sondern was fehlt.
- Neuer Baustein **Unterlagen-Checkliste** (AK23): 8 Unterlagen beim Haus, 11 bei der Wohnung. Je Zeile ein Stand aus dem gespeicherten Anzeigentext: „in der Anzeige genannt“ mit wörtlichem Zitat (der Grundriss auch mit Bildnummer), „laut Anzeige noch nicht da“ mit Zitat oder „nicht genannt“. „Vorhanden“ behauptet die Liste nie.
- Neuer Baustein **Vermarktungsplan** (AK24): Zielgruppe mit Beleg je Grund, Foto-Liste aus der Bildbewertung des Checks, Ablauf einer Besichtigung, Zeitplan für vier Wochen aus den Lücken dieser Anzeige. Nach festen Regeln, ohne KI-Aufruf (ADR 0008). Das Hausdossier kostet weiter 0 $ an KI.
- Fehlt in der Anzeige eine Pflichtangabe (Baujahr, Wohnfläche, Grundstücksfläche, Objektart, Postleitzahl und Ort), fragt die Angebotsseite den Verkäufer danach. Seine Angaben werden geprüft, tragen die Herkunft „Verkäufer“ und stehen im Dossier unter „Ihre Angaben beim Kauf“. Vorher übernahm in diesen Fällen sofort ein Mensch.
- Die Straße mit Hausnummer ist Pflicht, wenn für die Postleitzahl keine Näherung hinterlegt ist (hinterlegt ist nur 99089). Ohne Adresse gibt es keinen Kauf, geraten wird keine. Die Preisempfehlung rechnet mit der Wohnfläche des Verkäufers, wenn die Anzeige keine nennt.
- Neue Anleitung `docs/echter-durchlauf.md`: Schritt für Schritt von einer fremden echten Anzeige bis zum Hausdossier mit echtem PriceHubble, mit den Zeichen für einen gescheiterten Schritt und dem Ausweg Hand-Upload.
- Neuer Schalter `IMMOBOOST_KI=attrappe`: erzwingt die festen Demo-Antworten auch dann, wenn ein KI-Schlüssel in der `.env` steht. Dann geht kein KI-Aufruf raus, und die Beispiel-Anzeige zeigt immer dieselben Werte. Ohne Schalter gilt wie bisher: echte KI, sobald ein Schlüssel da ist. Ein unbekannter Wert bricht den Start ab. Die Startmeldung sagt, ob echte KI läuft.
- Datenbank: Migration 6 ergänzt in `dossier` die Spalten für Marktwert, Grenzen, Prüfer und Zeitpunkt. Alte Dossiers bleiben ohne Marktwert.
- 288 Tests, davon 15 mit echtem Browser. Neu: ein Durchlauf mit echtem Browser gegen die nachgebaute Seite für eine Anzeige ohne Baujahr, Flächen und Straße, vom Nachtrag des Verkäufers bis zum freigegebenen Hausdossier.

## 0.5.0 - 2026-12-03 (neuer Look, noch nicht veröffentlicht)

- Die ganze Treppe trägt den Look „Warm und persönlich“ (Entwurf 03 der Homepage-Entwürfe): Creme, Terrakotta, Salbei, Schriften Fraunces, Nunito Sans und Caveat. Verhalten, Routen und Regeln sind unverändert.
- Neue Startseite mit der Hauptzeile „Bessere Immobilienanzeigen für private Verkäufer. Mit Punktzahl statt Bauchgefühl.“, Beispiel, Ablauf, vier Versprechen, den drei Preisstufen 0 €, 15 € und 300 € und häufigen Fragen. Der Look kommt aus dem Entwurf, die Aussagen aus der Spezifikation: Der Check läuft sofort und ohne E-Mail, das Beispiel zeigt die gemessenen Punktzahlen der Beispiel-Anzeige (48 und 63), es gibt keine erfundenen Kundenstimmen.
- Die Seiten des Verkäufers zeigen oben, auf welcher Stufe er steht: Gratis-Check, Report, Neue Anzeige, Hausdossier.
- Prüfer, Makler und Postfach sind nüchtern gehalten, mit echten Tabellen. Auf dem Handy wird jede Zeile zu einem Block.
- Schriften liegen lokal unter `src/public/fonts`, kein fremder Server. In den PDFs (Report, Befund im Hausdossier) sind Fraunces und Nunito Sans eingebettet, der Grund bleibt weiß.
- Die Beispiel-Anzeige hat jetzt zwei Fotos statt acht beschrifteter Platzhalter: zwei fast gleiche Außenaufnahmen bei grauem Himmel, mit einem Bildgenerator erzeugt und so gekennzeichnet. Die festen Demo-Antworten passen dazu (Bildwelt, Bildreihenfolge, fehlende Fotos). Punkte und Score bleiben gleich. Das Musterexposé zeigt Fotos von Pixabay.
- Neue Seite `/bildnachweise` aus `docs/bildnachweise.md`: Herkunft und Lizenz der Fotos und der drei Schriften. Im Seitenfuß verlinkt.
- Versions-Vermerk im Seitenfuß jeder Seite, zum Beispiel `v0.5.0 · 65c30b1 · 03.12.2026`. Ein Klick öffnet `/version` mit allen Versionen aus dieser Datei, die neueste oben. Die Version kommt aus `package.json`, der Commit beim Start aus Git, ohne Git steht dort „lokal“. Der Leser kennt Überschriften, Listen, **Fettdruck** und `Code`, alles andere gibt er als Text aus.
- Eigenes Rot für „schwach“ und Fehler, getrennt vom Terrakotta der Knöpfe. Kontrast von Text gemessen, mindestens 4,5:1, auch Platzhaltertext. Sichtbarer Fokus, kein Querscrollen bei 390 px.
- Eigenes Seitenzeichen (`favicon.svg`), damit die Konsole ohne Fehler bleibt.
- `npm run demo:bilder` erzeugt keine Platzhalter mehr, sondern übernimmt die Fotos als verkleinerte Kopien aus `HomePage-Mockups/assets/img`.
- 249 Tests, davon 14 mit echtem Browser. Neu: Changelog einlesen, Seite `/version`, Vermerk im Fuß, Bildnachweise, statische Dateien, Texte der Startseite.

## 0.4.0 - 2026-12-03 (Phase 4, noch nicht veröffentlicht)

- Hausdossier als ein PDF (AK14): eigener Befund als Teil 1, dahinter unverändert das PriceHubble-PDF als Teil 2, zusammengeführt mit `pdf-lib`. Der Befund zeigt Eckdaten, die drei größten Verkaufshindernisse, alle 8 Bereiche, das Marktband in € je m², die Kapitalbindung als Untergrenze, die Fragen der Kaufinteressenten, die Annahmenliste und die Grenzen. Auf dem Deckblatt steht „Marktwertschätzung, kein Verkehrswertgutachten“.
- Der Befund entsteht ohne weiteren KI-Aufruf aus dem, was schon gespeichert ist (Check, Report, neue Anzeige, Annahmen). Reihenfolgen und Zahlen rechnet der Code. Die Kapitalbindung rechnet mit 4 % pro Jahr (`konfig/dossier.json`).
- Freigabe durch einen Menschen (AK15): Der Prüfer sieht Vorschau und Annahmenliste und drückt „Freigeben und senden“ oder weist mit Grund zurück. Erst die Freigabe legt das fertige PDF ab. Vorher bekommt der Verkäufer weder Seite noch PDF noch Mail. Nach einer Zurückweisung übernimmt wieder ein Mensch (neues PDF von Hand oder neuer Lauf). Scheitert nur der Versand, bleibt der Vorgang auf „freigegeben“ und der Prüfer sendet nach.
- Der Entwurf trägt den Vermerk „Entwurf zur Prüfung“, das fertige Dossier „Geprüft und freigegeben am …“.
- Ein von Hand hochgeladenes PDF wird jetzt beim Hochladen gelesen. Beschädigte oder verschlüsselte Dateien fallen dort auf, nicht erst beim Zusammenführen.
- Anmeldung für Makler und Prüfer (ADR 0007): Passwörter nur als scrypt-Hash, signierter Sitzungs-Cookie (`HttpOnly`, `SameSite=Lax`, 8 Stunden), getrennte Rollen, höchstens 5 Fehlversuche je Login in 15 Minuten. **Alle Seiten unter `/pruefer` liegen jetzt hinter der Anmeldung.** Die Zugänge kommen aus der `.env` (`DEMO_MAKLER_…`, `DEMO_PRUEFER_…`), im Repo steht kein Passwort.
- Einwilligung zur Weitergabe an den Makler (AK16): eigene Karte auf der Seite des Reports und des Hausdossiers, Checkbox nicht vorangekreuzt, Makler namentlich genannt, Name und Telefon freiwillig. Gespeichert werden Wortlaut, Fassung und Zeitpunkt. Der Verkäufer bekommt eine Bestätigung per Mail mit dem Link zum Widerruf. Ohne Makler-Kennung gibt es die Frage nicht.
- Makler-Dashboard unter `/makler` (AK17): eigene Kontakte mit Objekt, Score, Stufe, Kontakt, Zeitpunkt und Wortlaut der Einwilligung, Status (neu, kontaktiert, Termin, kein Interesse) und Notiz. Ein Makler sieht nie fremde Kontakte und nichts von Vorgängen ohne Einwilligung.
- Widerruf (AK18): auf der Seite des Verkäufers oder über den Link aus der Mail. Der Kontakt verschwindet aus dem Dashboard, Kontaktdaten und Notiz beim Lead werden gelöscht, der Nachweis der Einwilligung bleibt. Eine neue Einwilligung ist danach möglich.
- Neuer Zustandswechsel: vom Entwurf zurück zu „Mensch übernimmt“ (Zurückweisung). Migration 4 und 5: Tabellen `pruefer`, `lead`, `dossier_pruefung`, neue Spalten am `dossier`, eigene Kennung am Lead.
- Neue Mails im Demo-Postfach: Bestätigung der Weitergabe, fertiges Hausdossier.
- Nach einer unabhängigen Prüfung gehärtet: Das Dashboard zeigt dem Makler nie die Vorgangs-ID des Verkäufers, der Lead trägt eine eigene Kennung (Migration 5). Die Anmelde-Bremse zählt nur Fehlversuche. Die Freigabe gilt nur für den Stand, den der Prüfer gesehen hat. „Noch einmal senden“ verschickt bei zwei gleichzeitigen Klicks nur eine Mail. Der Server nimmt die Klartext-Passwörter nach dem Start aus seinem Umfeld.
- 237 Tests, davon 14 mit echtem Browser.

## 0.3.0 - 2026-12-03 (Phase 3, noch nicht veröffentlicht)

- Hausdossier für 300 € (Zahlung simuliert): Angebotsseite mit der Liste „Das steht in Ihrer Anzeige“, „Das nehmen wir an“ und „Das lassen wir leer“. Der Verkäufer kann seine Straße freiwillig angeben.
- Feldabbildung Anzeige zu PriceHubble (AK13): Jedes Feld trägt seine Herkunft (Anzeige, Verkäufer, Annahme, leer). Pflichtangaben werden nie geraten. Qualität und Zustand stehen nie auf der höchsten Stufe. Sanierungsjahre und Energie-Label bleiben leer, statt erfunden zu werden.
- Browser-Skript für das Formular „Neues Dossier“ (AK12): füllt aus, lädt Fotos hoch, exportiert das PDF, schreibt je Schritt einen Screenshot ins Protokoll. Es tippt kein Passwort, fotografiert keine Anmeldeseite, öffnet nie die Dossier-Liste und hält bei einer Sperre an.
- Nachgebaute Formularseite unter `/ph-nachbau` für Tests und Probeläufe. Ohne Schalter geht jeder Lauf dorthin. **Gegen das echte Dash ist das Skript noch nie gelaufen.**
- Das echte Dash ist nur mit zwei Schaltern das Ziel: `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja`. Dazu `PH_TROCKEN` (Probelauf ohne Anlegen) und `PH_SICHTBAR`.
- Neuer Befehl `npm run ph:vermessen`: liest die Bauart des Formulars, trägt nichts ein.
- Ausweg „Mensch übernimmt“: Der Prüfer lädt ein von Hand exportiertes PDF hoch oder startet den Lauf noch einmal. Läufe, die ein beendeter Server hinterlässt, gehen beim Start an einen Menschen.
- Höchstens ein Lauf zur selben Zeit, gegen das echte Dash höchstens 5 in 24 Stunden.
- Ansicht des Prüfers unter `/pruefer` mit Eingabe, Herkunft, Läufen und Screenshots. Noch ohne Anmeldung.
- Neue Tabellen `dossier` und `ph_lauf`. Neuer Zustandswechsel von „Mensch übernimmt“ zurück zum Lauf. Neues Paket `pdf-lib`.
- `start.cmd` gleicht die Pakete bei jedem Start ab (rund 1 Sekunde). Vorher lud es nur bei der ersten Installation, ein neues Paket hätte den Start abbrechen lassen.
- Nach einer unabhängigen Prüfung gehärtet: Das Skript erkennt das eigene Dossier an Adresse und Überschrift, legt nach einem Abbruch kein zweites an, liest Adressvorschlag, Sterne und Felder zurück und zählt Zugriffe auf das echte Dash in einer Datei, die ein Zurücksetzen der Demo übersteht. Die Feldabbildung liest Badezimmer, Etagen, Modernisierung, Garten, Garage und Heizung strenger.
- Echtes Formular vermessen (nur gelesen, `docs/pricehubble-formular.md`). Skript und nachgebaute Seite arbeiten jetzt mit den festen Kennungen des Formulars. Korrigiert: Der Zustand hat 3 Stufen, nicht 4. Die Heizungsart fragt zentral oder dezentral. Beim Haus ist die Grundstücksfläche Pflicht, die Annahme zur Gartenfläche entfällt.
- Die Browser für PDF und Lauf liegen im Projektordner `.pw-browsers/`. `npm run einrichten` lädt sie dorthin, `start.cmd` holt sie nach, wenn sie fehlen. Grund: Aus einer verpackten Windows-App heraus startete der sichtbare Browser nicht.
- Warnhinweis auf der Angebotsseite, wenn der Lauf an das echte Dash geht.
- Erste Läufe am echten Dash (03.12.2026): Das Skript hat ein Dossier angelegt, der Export steht noch aus. Dabei behoben: Fokus-Diebstahl im Adressfeld, verdeckte Auswahlliste, Stern-Klick daneben, Anlegen-Knopf, Adresse der Dossier-Seite. Export-Ablauf vermessen und eingebaut.
- Neuer Befehl `npm run ph:lauf`: Vorgang anlegen und Lauf starten ohne Klicken, mit `--dossier <Link>` nur exportieren. `PH_LAEUFE_PRO_TAG` hebt die Tagesgrenze an (höchstens 20).
- 187 Tests, davon 13 mit echtem Browser gegen die nachgebaute Seite.

## 0.2.0 - 2026-12-03 (Phase 2, noch nicht veröffentlicht)

- Report gegen bestätigte E-Mail (Double-Opt-in): Bestätigungslink 24 Stunden gültig, nur als Hash gespeichert, höchstens drei Bestätigungsmails je Vorgang. Die Einwilligung wird mit Wortlaut und Zeitpunkt gespeichert.
- Report als Seite und als PDF: Eckdaten, alle 8 Bereiche, Stärken, Lücken, Preis im Vergleich, Fragen der Kaufinteressenten, Grenzen. Er entsteht ohne zweiten KI-Aufruf (ADR 0006).
- Demo-Postfach zeigt jede Mail. Der Versand bleibt simuliert (ADR 0004).
- Widerruf über einen Link in der Report-Mail: löscht Adresse und Mails, der Nachweis der Einwilligung bleibt.
- Neue Anzeige für 15 € (Zahlung simuliert): Titel, Beschreibung mit markierten Lücken, Bildreihenfolge, fehlende Fotos, Pflichtangaben nach § 87 GEG, Vorher/Nachher mit Score. Der Code verwirft Texte mit Zahlen, die im Original nicht stehen.
- Musterexposé mit Preisschalter `EXPOSE_PREIS_EUR`.
- Vorgänge ohne bestätigte E-Mail werden nach 24 Stunden gelöscht, mit Bildern und Mails.
- Der Prüfaufruf liefert zusätzlich Fragen und eine Bildliste. Neue Tabellen: `kontakt`, `einwilligung`, `zahlung`, `mail`, `dokument`.
- Neues Paket `playwright` für das PDF, neuer Befehl `npm run einrichten`.
- 122 Tests.

## 0.1.0 - 2026-12-02 (Phase 1, noch nicht veröffentlicht)

- Spezifikation mit 21 Abnahmekriterien und ADR 0001 bis 0004.
- Landingpage für Privatverkäufer, Makler-Kennung über `?m=`.
- Eingabe per Kleinanzeigen-Link oder per Text und Bildern. Der Link wird einmal abgerufen, nur für die eigene Anzeige, ohne Umgehung von Sperren (ADR 0005 ersetzt ADR 0003). Der Link der Beispiel-Anzeige lädt Demo-Daten.
- Gratis-Check in 8 Bereichen: Score, 2-3 Hebel mit Beleg, Rest gesperrt.
- Belegprüfung im Code: Aussagen ohne gültigen Beleg werden verworfen. Unter 6 bewerteten Bereichen gibt es kein Ergebnis.
- KI-Anbindung an die Claude-API mit Kostenprotokoll. Ohne Schlüssel feste Beispielantwort, sichtbar gekennzeichnet.
- 73 Tests (Score, Hebel, Belege, Zustände, Kosten, Leser für Anzeigenseiten, Einzelabruf, ganzer Ablauf).
