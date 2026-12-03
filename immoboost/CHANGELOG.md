# Changelog ImmoBoost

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
