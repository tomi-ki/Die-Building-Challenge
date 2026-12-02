# Changelog ImmoBoost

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
