# ADR 0011: Hausdossier aus einem Guss

Stand: 04.12.2026 · Status: angenommen (Entscheidungen von Christian am 04.12.2026) · Ergänzt ADR 0010

## Kontext

Das Hausdossier für 300 € bestand aus vier Stücken mit zwei Gesichtern: eigenes Deckblatt, dahinter 18 Seiten des PriceHubble-Reports in dessen Layout (blaue Balken, andere Schrift, eigene Fußzeile mit Siegel), dann Befund und Foto-Leitfaden in unserem Layout. Der Kopf mit Logo stand nur auf der ersten Seite jedes eigenen Teils. Mit echtem Export waren es 35 Seiten.

Christian will ein Dossier, das wie aus einem Guss aussieht, im Look der Website, aufgeräumter als bisher, mit Marktwert und Preisspanne vorn.

Seine vier Entscheidungen aus der Rückfrage:

1. Die Seiten des PriceHubble-Reports bleiben als Seiten erhalten, bekommen aber Kopf, Fuß und Logo von ImmoBoost.
2. PriceHubble wird im Dossier nicht genannt.
3. Die eigenen Seiten werden kompakt: 10 bis 14.
4. Vorbild für den Look ist das Musterexposé der Website.

## Gemessen

An drei echten Exporten (03. und 04.12.2026, je 20 Seiten A4), nur Maße und Zählwerte, kein Inhalt:

- oben oder links ein farbiger Balken, bis 5,5 mm breit
- Inhalt zwischen 19 mm und 264 mm von oben
- unten eine Linie bei rund 272 mm, darunter die Fußzeile mit Siegel und dem Namen des Dienstes (Textzeilen bei 287 und 290 mm)
- der Name des Dienstes steht auf den Seiten 2 bis 19 nur in dieser Fußzeile

## Optionen für die Seiten der Marktanalyse

1. **Seite einbetten und beschneiden** (pdf-lib, `embedPage` mit Ausschnitt). Scharf in jeder Vergrößerung, kleine Datei. Aber der Text unter dem Beschnitt bleibt im PDF: unsichtbar, aber auffindbar und kopierbar. Eine Suche nach dem Namen des Dienstes fände ihn auf jeder Seite.
2. **Seite zeichnen und als Bild einsetzen** (pdfjs und `@napi-rs/canvas`, 170 dpi, beschnitten mit sharp). Vom Export steht kein Text mehr im Dossier. Die Datei wird größer, der Text der Analyse ist nicht mehr markierbar.
3. **Inhalte auslesen und neu setzen.** Sähe am einheitlichsten aus. Jedes Stück (Karten, Vergleichsobjekte, Diagramme) bräuchte eigenes Auslesen, gemessen an zwei bis drei Exporten, und bräche bei jeder Änderung am Export.

## Entscheidung

- **Option 2.** Jede Seite der Marktanalyse wird gezeichnet, am Rand beschnitten (links, oben, rechts je 8 mm, unten 27 mm) und als Bild in eine eigene Seite A4 gesetzt. Seiten ohne Fotos bleiben PNG, Seiten mit Fotos werden JPEG. So gilt Entscheidung 2 auch für die Datei, nicht nur für das Auge.
- **Ein Kopf, ein Fuß.** Eine Vorlage (eine Seite ohne Hintergrund: Logo, Stand, Linie, Fußlinie) liegt auf jeder Seite ab Seite 2, auch auf den Seiten der Marktanalyse. Die Fußzeile mit Teil und „Seite n von N“ setzt weiter das Zusammenführen. Die eigenen Druckdokumente lassen oben Platz und tragen keinen eigenen Kopf mehr.
- **Neuer Aufbau.** Deckblatt → Teil 1 Marktwert (eigene Wert-Seite, dahinter die Marktanalyse) → Teil 2 Unsere Einschätzung → Teil 3 Foto-Leitfaden. Weil die Wert-Seite dazukommt, behalten die Seiten des Exports ihre Nummer nicht mehr.
- **Deckblatt** nach dem Vorbild des Musterexposés: Titelbild über die ganze Breite, darauf Objekt, Ort und eine Karte mit Marktwert und Spanne, darunter Eckdaten als Kacheln, Hinweis, Vermerk und Inhalt.
- **Wert-Seite:** Marktwert groß, Spanne als Balken, Wert je m², darunter Preisempfehlung mit Rechnung und das Marktband. Die Preisempfehlung steht damit vorn und nicht mehr in Teil 2.
- **Stile** stehen in `src/public/dossier.css` und gelten nur für Dokumente mit `<body class="dossier">`. Der Report (`druck.css` allein) ändert sich nicht.
- **Texte:** Im Dossier steht „Marktanalyse“ und „das Bewertungsmodell“. Texte aus der Feldabbildung, die den Dienst nennen, werden für das Dossier umgeschrieben (`ohneQuelle`).
- **Im Zweifel hält die Freigabe an.** Steht der Name des Dienstes im sichtbaren Teil einer Seite, also nicht nur in der abgeschnittenen Fußzeile, gibt die App das Dossier nicht frei (`marke_sichtbar`). Die Vorschau zeigt es weiter. Geprüft wird der Text der Seite, kein Bildinhalt.

## Folgen

- Probe mit der Beispiel-Anzeige und dem Export vom 04.12.2026 als Marktanalyse: 30 Seiten, davon 12 eigene (ohne KI-Bilder im Foto-Leitfaden), 5,2 MB. Mit dem alten Aufbau waren es bei einem echten Export 35 Seiten.
- Der Bau dauert länger: mit 18 Seiten Marktanalyse rund 7 Sekunden beim ersten Mal, danach rund 4. Die letzten vier Ergebnisse bleiben im Speicher, Vorschau und Freigabe zeichnen dieselben Seiten nicht zweimal.
- Neue feste Abhängigkeit `@napi-rs/canvas` (war bisher nur über `pdfjs-dist` da).
- Der Ausschnitt hängt am Aufbau des Exports. Ändert der Dienst Ränder oder Fußzeile, bleibt ein Rest stehen oder Inhalt fällt weg. Der Prüfer sieht das in der Vorschau, die Prüfung auf den Namen fängt den einen Fall ab.
- Die Seiten der Marktanalyse behalten innen ihr eigenes Design (Schrift, Blau der Markierungen). Das ist gewollt (Entscheidung 1).
- Logos und Siegel als Bild erkennt die App nicht. An den drei Exporten standen sie nur in der Fußzeile.
- Die nachgebaute Seite liefert ihr PDF jetzt wie der echte Export: Der Name steht nur in der Fußzeile.
- Die Entscheidung des Prüfers zur letzten Seite (ADR 0010) bleibt. Der Satz im Dossier, dass Deckblatt und letzte Seite des Reports fehlen, entfällt: Im Dossier gibt es keinen Report mehr, auf den er sich bezöge.

## Nachtrag 04.12.2026, 03:00: eigene Seiten und Farben

Christian nach dem ersten Blick: Die Seite „Beschreibung“ und die Galerie sehen zusammengeklatscht aus, die blauen Balken sehen zu sehr nach PriceHubble aus. Seine Entscheidungen: Balken weg mit Petrol-Schrift, Text der Anzeige sauber gesetzt, „Details zur Immobilie“ mit auf die Beschreibungs-Seite.

- **Drei Seiten des Exports werden ersetzt**, nicht verschönert: Ein Bild einer Seite lässt sich nicht neu setzen. Text und Fotos liegen in der App. Die eigene Seite „Ihr Objekt“ entsteht aus der Eingabe für die Marktwertschätzung und dem Text der Anzeige (`src/dossier/objekt.ts`), die eigene Galerie aus der freigegebenen Galerie. Die Seiten des Exports dazu erkennt `src/pdf/raster.ts` an ihrer Überschrift und lässt sie aus. Aus dem Text der Seite verlässt nur die Art der Seite diese Datei.
- **Umfärben am Bild:** Eine Farbe gilt als Blau des Exports, wenn sie auf der Linie zwischen Weiß und diesem Blau liegt (gemessen: 6, 106, 190). Sie wird in gleicher Stärke Petrol. Ein Balken ist eine Zeile, die zu mehr als der Hälfte volles Blau ist: Dort wird Blau weiß und Weiß Petrol. Auf Seiten mit Fotos (viele verschiedene Farben) ändert sich nur das volle Blau, damit kein Himmel umkippt.
- Folgen: Mit dem Export vom 04.12.2026 als Marktanalyse 29 Seiten (1 + 3 + 15 + 8 + 2), 4,8 MB. Hat ein Export mehr als eine Galerie-Seite und trägt die zweite keine Überschrift, bleibt sie als Bild stehen. Überschriften der übrigen Seiten bleiben schwarz in der Schrift des Exports.

## Offen

- **Vertrag:** Ob die Daten des Dienstes ohne dessen Namen und in eigenem Layout an Verkäufer gehen dürfen, muss der Konto-Inhaber prüfen. Der Code setzt Christians Entscheidung um, er beantwortet diese Frage nicht.
- Website und Mail nennen PriceHubble weiter an einzelnen Stellen (Fortschritt des Laufs, Meldung nach einem Abbruch). Die Entscheidung galt dem Dossier.
- Auswahl einzelner Seiten der Marktanalyse durch den Prüfer (heute: alle außer erster und, nach Entscheidung, letzter).
