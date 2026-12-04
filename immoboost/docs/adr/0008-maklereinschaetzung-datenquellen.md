# ADR 0008: Hausdossier als Maklereinschätzung, Datenquellen der drei neuen Bausteine

**Datum:** 03.12.2026 · **Status:** angenommen · **Phase:** nach P4, Version 0.6.0

## Kontext

Christian hat am 03.12.2026 entschieden: Das Hausdossier soll sich wie die Einschätzung lesen, die sonst ein Makler macht. Dazu kommen drei Bausteine in den Befund: Preisempfehlung (AK22), Unterlagen-Checkliste (AK23), Vermarktungsplan (AK24).

Bisher gilt (ADR 0006, AK14): Der Befund entsteht im Code aus gespeicherten Daten, ohne KI-Aufruf. Das PriceHubble-PDF wird nur angehängt, sein Marktwert wird nicht gelesen. Eine Preisempfehlung braucht aber genau diese Zahl. Und ein Vermarktungsplan verleitet zu freiem Text, bei dem niemand prüfen kann, woher eine Aussage stammt.

Zu entscheiden war je Baustein: Woher kommen Zahl und Aussage, und wer steht dafür ein?

## Optionen

**Marktwert für die Preisempfehlung**
1. **Text des PriceHubble-PDF im Code auslesen.** Kein Handgriff für den Prüfer. Aber der Aufbau des Exports ist nicht vermessen, er kann sich ändern, und eine falsch gelesene Zahl stünde ungeprüft in einem Dokument für 300 €. Ein von Hand hochgeladenes PDF kann anders aussehen als der Export des Skripts.
2. **Der Prüfer trägt Marktwert, untere und obere Grenze bei der Freigabe ein.** Drei Zahlen, ein Mensch liest sie im PDF ab, das er ohnehin prüft. Der Code prüft die Reihenfolge und warnt bei großem Abstand zum Preis der Anzeige.
3. **Nur das Marktband je m² mal Wohnfläche.** Geht immer, auch in der Demo. Aber das Marktband kennt nur Angebotspreise einer Stadt, nicht dieses Haus. Neben einer PriceHubble-Schätzung stünden dann zwei Zahlen, die sich widersprechen.
4. **PriceHubble-API.** Sauber, aber nicht im Vertrag (Spezifikation, Kapitel 6).

**Unterlagen-Checkliste**
1. **KI liest die Anzeige noch einmal.** Erkennt auch Umschreibungen, kostet einen Aufruf und braucht wieder eine Belegprüfung.
2. **Feste Liste je Objektart, Stand aus Wortmustern im gespeicherten Anzeigentext und aus der Bildliste des Checks.** Jeder Treffer ist ein wörtliches Zitat. Erkennt nur, was die Anzeige beim Namen nennt.

**Vermarktungsplan**
1. **KI schreibt freien Text**, mit Belegpflicht je Aussage, Kostenprotokoll, fester Demo-Antwort und Rückfall auf Regeltext. Liest sich flüssiger. Braucht vier zusätzliche Bauteile, und der Rückfall muss ohnehin gebaut werden.
2. **Regeln im Code.** Zielgruppe aus Eckdaten und Wortmustern, Foto-Liste aus der Bildliste, Besichtigung als feste Schrittfolge, Zeitplan aus den Lücken dieser Anzeige. Klingt nüchterner, ist aber in jedem Satz prüfbar.

## Entscheidung

- **Preisempfehlung:** Option 2, mit Option 3 als Rückfall. Hängt ein echtes PriceHubble-PDF an (Lauf gegen das echte Dash oder Hand-Upload), sind die drei Werte Pflicht vor der Freigabe. Sie liegen in eigenen Spalten der Tabelle `dossier`, mit Name des Prüfers und Zeitpunkt. Kommt ein neues PriceHubble-PDF, verfallen sie. Stammt Teil 2 von der nachgebauten Seite, gibt es keinen Marktwert: Dann rechnet der Baustein aus dem Marktband je m² mal Wohnfläche und sagt das im Dossier.
- **Rechnung:** Der Verhandlungspuffer ist der Aufschlag auf den erwarteten Verkaufspreis. Mit Marktwert: Startpreis = Marktwert × (1 + Puffer), ebenso für untere und obere Grenze. Der erwartete Abschluss ist der Marktwert. Mit Marktband: Dessen Werte sind schon Angebotspreise, deshalb ist der Startpreis der mittlere Wert mal Wohnfläche, und der erwartete Abschluss ist Startpreis ÷ (1 + Puffer). Gerundet wird auf volle 1.000 €. Puffer (5 %) und Rundung stehen in `konfig/dossier.json`. Das Dossier zeigt die Formel mit den eingesetzten Zahlen.
- **Nie eine erfundene Zahl:** Fehlt der Marktwert bei echtem PDF, fehlt das Marktband für den Ort oder fehlt die Wohnfläche, nennt der Baustein keine Zahl, sondern was fehlt. Bei echtem PDF ohne eingetragenen Marktwert rechnet er nicht ersatzweise mit dem Marktband.
- **Unterlagen-Checkliste:** Option 2. Drei Stände: „in der Anzeige genannt“ (mit Zitat oder Bildnummer), „laut Anzeige noch nicht da“ (mit Zitat, wenn die Anzeige selbst das Fehlen nennt), „nicht genannt“. Das Wort „vorhanden“ benutzt die Liste nicht.
- **Vermarktungsplan:** Option 2, ohne KI-Aufruf. Der Auftrag ließ beides zu und sagte: im Zweifel ohne KI. Der Zweifel ist begründet: Der Rückfall auf Regeltext müsste ohnehin gebaut und getestet werden, und Christians erster echter Durchlauf folgt direkt auf diesen Ausbau. Ein Baustein weniger, der dabei scheitern kann.
- **Herkunft der Wohnfläche:** Die Preisempfehlung nimmt die Wohnfläche aus der Eingabe für PriceHubble. Dort steht sie mit Herkunft `anzeige` oder `verkaeufer` (seit 0.6.0 trägt der Verkäufer fehlende Pflichtangaben selbst ein).

## Folgen

- Das Hausdossier kostet weiter 0 $ an KI. `ki_lauf` bekommt keinen neuen Zweck, es gibt keine neue Demo-Antwort zu pflegen.
- Der Prüfer hat einen Handgriff mehr. Ein Tippfehler in einer der drei Zahlen landet im Dossier, wenn die Reihenfolge zufällig stimmt. Dagegen steht die Warnung bei mehr als 50 % Abstand zum Preis der Anzeige und die Vorschau, die der Prüfer vor der Freigabe liest. Für einen echten Betrieb: zweites Augenpaar oder API.
- Die Preisempfehlung aus dem Marktband ist grob: Sie kennt Lage, Zustand und Ausstattung nicht. Sie steht nur in Dossiers ohne echte Schätzung (Demo) und sagt das.
- Checkliste und Plan erkennen nur wörtliche Nennungen. „Alle Papiere da“ zählt nicht als Energieausweis. Das ist gewollt: lieber „nicht genannt“ als ein Stand ohne Beleg.
- Der Plan liest sich nüchterner als ein Text eines Maklers. Ein späterer KI-Baustein könnte die Regel-Ergebnisse ausformulieren. Dann gilt die Regel aus der `CLAUDE.md`: Prüfung im Code und Test.
- AK14 ändert sich nicht in der Bauart: Der Befund bleibt eine reine Rechenfunktion über gespeicherte Daten. Neu ist, dass eine Eingabe des Prüfers (Marktwert) dazugehört.
