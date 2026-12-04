# ADR 0006: Ein Prüfaufruf als Grundlage, Report ohne zweiten KI-Aufruf

**Datum:** 03.12.2026 · **Status:** angenommen · **Phase:** P2

## Kontext

Die Spezifikation sah für den Report einen eigenen KI-Aufruf vor (geschätzt 0,11 $). Der Report zeigt aber fast nur, was der Gratis-Check schon bewertet hat: alle 8 Bereiche mit Begründung und Beleg. Neu sind nur die Fragen der Kaufinteressenten. Dazu kommt: Der Verkäufer klickt den Bestätigungslink in der Mail und erwartet den Report sofort, nicht nach einer Minute Wartezeit.

Für die neue Anzeige (15 €) braucht es die Bildreihenfolge und einen Score nach dem Umschreiben.

## Optionen

1. **Je Stufe ein voller Aufruf mit Bildern.** Einfach zu denken, aber drei Aufrufe mit je rund 20.000 Bild-Tokens, drei Stellen, an denen etwas erfunden werden kann, und Wartezeit nach dem Klick auf den Bestätigungslink.
2. **Ein Prüfaufruf liefert alles, spätere Stufen rechnen oder schreiben nur noch Text.** Der Gratis-Check gibt zusätzlich Fragen und eine Bildliste (Motiv, Qualität je Bild) zurück. Der Report entsteht im Code. Die neue Anzeige kommt aus einem Aufruf ohne Bilder. Die Nachher-Prüfung läuft ohne Bilder und übernimmt die Bildwelt von vorher.
3. **Antwort des ersten Aufrufs zwischenspeichern (Prompt-Cache) und darauf aufbauen.** Spart Eingabekosten, aber der Cache lebt nur Minuten, und zwischen Check und Kauf können Tage liegen.

## Entscheidung

Option 2.

- Der Gratis-Check liefert: Eckdaten, 8 Bereiche, Kurzurteil, Fragen mit je einem Beleg, Bildliste.
- Fragen ohne gültigen Beleg und Bildeinträge mit falscher Nummer streicht der Code. Sie machen die Bewertung nicht ungültig.
- Der Report ist eine reine Rechenfunktion über die gespeicherte Bewertung (`src/report/report.ts`). Der Preisvergleich mit dem Marktband wird gerechnet, nicht formuliert.
- Die neue Anzeige schreibt ein zweiter Aufruf nur aus Text. Der Code vergleicht jede Zahl mit dem Original und verwirft den Text bei einer fremden Zahl.
- Der Nachher-Score kommt aus derselben Prüfung auf dem neuen Text. Die Bildwelt wird von vorher übernommen, weil die Fotos dieselben sind.

## Folgen

- Der Report kostet nichts und ist sofort da. Die ganze Treppe sinkt in der Schätzung von 0,55-0,70 $ auf 0,50-0,60 $.
- Der erste Aufruf wird etwas größer (geschätzt 1.000 Ausgabe-Tokens mehr). Wer nie eine E-Mail angibt, verursacht diese Mehrkosten trotzdem.
- Der Nachher-Score sagt nur etwas über den Text. Bessere Fotos zeigen sich erst bei einer neuen Prüfung mit neuen Bildern. Das steht so auf der Seite.
- Die Zahlenprüfung fängt erfundene Zahlen, keine erfundenen Wörter („saniert“, „ruhig“). Dagegen stehen nur der Prompt und die Nachher-Prüfung. Für einen echten Betrieb gehört ein Lesen durch einen Menschen oder ein zweiter Prüfaufruf dazu.
- Alle Annahmen zu Tokens und Kosten sind Schätzungen. Gemessen wird beim ersten Lauf mit echtem Schlüssel.
