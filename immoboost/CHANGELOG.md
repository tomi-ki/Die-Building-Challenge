# Changelog ImmoBoost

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
