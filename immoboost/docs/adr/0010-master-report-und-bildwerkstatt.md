# ADR 0010: Master-Report mit eigenem Deckblatt, Bildwerkstatt als Schritt des Prüfers

**Datum:** 03.12.2026 · **Status:** angenommen · **Phase:** nach P4, Version 0.8.0

## Kontext

Christian hat am 03.12.2026 entschieden:

1. Der Report für 300 € sieht aus wie der PriceHubble-Report. Er steht vorn, unser Befund folgt dahinter.
2. Ein eigenes Deckblatt im ImmoBoost-Look ersetzt Seite 1 des PriceHubble-Reports.
3. KI-Bilder über Higgsfield (Seedream 5.5, Nano Banana Pro): Brauchbare echte Fotos werden aufgewertet und gehen in die Galerie. Fehlende Motive gibt es nur als Vorlage (Beispielbild plus Anleitung), nie als Bild des Hauses.
4. Erzeugt werden die Bilder von einer Claude-Session als Schritt des Prüfers. Higgsfield ist nur über den Claude-Anschluss erreichbar, nicht aus der App.
5. Deckel: 100 Credits am Tag, höchstens 12 Bilder je Dossier.
6. Rechtsfragen des Produkts sind für die Challenge ausgeklammert. Es bleibt: Sperren nie umgehen, Personendaten nicht ins Repo.

Bisher (ADR 0002, 0008): Das Hausdossier ist Befund plus unverändertes PriceHubble-PDF. Nach dem Kauf startet der Lauf sofort und lädt die Fotos der Anzeige in einem Stück hoch. Im ersten echten Dossier stand Bild 3 als Titelbild vorn. Im Skript fand sich kein Fehler. Vermutung: Das Dash lädt mehrere Dateien gleichzeitig hoch, und die Reihenfolge der Ankunft entscheidet.

## Entscheidungen

### 1. Reihenfolge im PDF und Seitenzahlen

**Deckblatt → PriceHubble ohne Seite 1 (Teil 1) → Befund (Teil 2) → Foto-Leitfaden (Teil 3).**

- Befund und Leitfaden entstehen als zwei eigene PDFs. Ihre Seitenzahl ist damit bekannt, bevor das Deckblatt entsteht. Das Inhaltsverzeichnis auf dem Deckblatt rechnet daraus: Teil 1 beginnt auf Seite 2, Teil 2 auf Seite `Seiten(PriceHubble) + 1`, Teil 3 direkt dahinter.
- Weil das Deckblatt genau eine Seite ist und genau eine Seite ersetzt, behalten die Seiten des PriceHubble-Reports ihre Nummer im Dokument.
- Die Fußzeile der eigenen Seiten setzt `pdf-lib` nach dem Zusammenführen: Text links, „Seite n von N“ rechts. Der Browser druckt für diese Teile keine Fußzeile mehr, sonst zählte jeder Teil für sich.
- Vom gerenderten Deckblatt wird nur die erste Seite übernommen. Die Druckseite hat eine feste Höhe, damit nichts überläuft.
- Am PriceHubble-Report wird außer Seite 1 nichts entfernt und nichts geschwärzt. Ein PDF mit weniger als zwei Seiten wird nicht angenommen (Hand-Upload) und führt zu keinem Dossier (Bau).
- **Gemessen am Export vom 03.12.2026 (20 Seiten):** Ein E-Mail-Muster steht auf Seite 1 und auf Seite 20, dort dieselbe Adresse mit Namensteilen. Telefonmuster fand der Scan keine. Das war falsch, siehe Nachtrag: Die Nummer auf Seite 20 ist gesperrt gesetzt. Seite 20 blieb in 0.8.0 drin. Seit 0.8.1 fällt sie weg (Nachtrag unten).

Verworfen: das Deckblatt über Seite 1 legen (der alte Inhalt bliebe im PDF lesbar) und Seite 1 behalten (der Report trüge dann den Konto-Inhaber als Makler auf dem Titel).

### 2. Neuer Zustand `bilder_fertig`

`dossier_bezahlt` → `bilder_fertig` → `ph_laeuft`.

- `dossier_bezahlt` heißt jetzt: bezahlt, wartet auf die Bildwerkstatt. `bilder_fertig` heißt: Die Bilder stehen fest, der Lauf steht aus.
- Ein Lauf startet nur von `bilder_fertig` oder, als neuer Versuch, von `mensch_uebernimmt`. War die Lauf-Sperre belegt, startet ein Vorgang auf `bilder_fertig` danach von selbst. Diese Aufgabe hatte bisher `dossier_bezahlt`.
- Mit dem Abschluss steht die Auswahl fest. Danach ändert die Bildwerkstatt nichts mehr.

Verworfen: ein Kennzeichen in der Tabelle `dossier` statt eines Zustands. Dann hätte `dossier_bezahlt` zwei Bedeutungen, und der Selbststart nach einem Lauf müsste ein zweites Feld prüfen.

### 3. Datenmodell (Migration 8, nur neue Tabellen und Spalten)

- **`ki_bild`:** je KI-Bild eine Zeile. `art` ist `aufgewertet` (mit `bezug_bild`, der Nummer des Originalfotos) oder `vorlage` (mit `motiv`, der Kennung des Motivs). Eine Prüfregel der Datenbank lässt keine Mischform zu. Dazu Datei, Maße, Modell, Credits, `herkunft` (`sitzung`, `hand`, `demo`), Buchung, `status` (`offen`, `angenommen`, `verworfen`), wer wann entschieden hat.
- **`bild_buchung`:** das Buch. Je Erzeugung eine Zeile mit Vorgang, Tag, Modell, Credits und Status (`reserviert`, `eingelesen`, `verworfen`, `storniert`). Kein Fremdschlüssel auf den Vorgang, wie bei `ki_lauf`.
- **`dossier`:** `bilder_stand` (`offen`, `freigegeben`, `ohne_ki`), `galerie_json` (Reihenfolge der Originalfotos und was nicht in die Galerie geht), `bilder_durch`, `bilder_am`.
- Dateien liegen unter `bildwerkstatt/<Vorgang>/` im Datenordner: `auftrag.json`, `ki/` (eingelesene Bilder, als JPEG, lange Kante höchstens 2.048 px), `galerie/` (die Dateien für den Upload, nummeriert in der Reihenfolge der Galerie).

### 4. Harte Regel für die Galerie

`baueGalerie` in `src/domain/galerie.ts` ist die einzige Stelle, die entscheidet, was hochgeladen wird. Sie kennt nur zwei Quellen: die Fotos der Anzeige und KI-Bilder mit `art = aufgewertet`, `status = angenommen` und einem Bezug auf ein vorhandenes Foto. Eine Vorlage kommt durch diese Funktion nie, gleich was in `galerie_json` steht. `fotoPfade` für den Lauf ruft nur sie. Steht `bilder_stand` nicht auf `freigegeben`, kommen nur Originale.

Je Originalfoto gilt höchstens eine angenommene Fassung. Sie ersetzt das Original in der Galerie, beide zusammen gehen nie hoch.

Der Vermerk „KI-aufgewertet“ wird in die Upload-Datei gezeichnet (`sharp`), weil das Bild in der Galerie des PriceHubble-Reports ohne unseren Text steht. Im Foto-Leitfaden steht der Vermerk zusätzlich als Text am Bild.

### 5. Zusammenarbeit von App und Claude-Session

Die App erzeugt keine Bilder und ruft Higgsfield nicht auf. Die Claude-Session arbeitet nach `docs/bildwerkstatt.md` und spricht mit der App über ein Befehlswerkzeug (`npm run bild -- …`), das direkt auf der Datenbank arbeitet. Der Server kann dabei laufen (SQLite im WAL-Modus).

| Befehl | Wirkung |
|---|---|
| `bild liste` | Vorgänge, die auf die Bildwerkstatt warten |
| `bild auftrag <Vorgang>` | schreibt `auftrag.json` neu und gibt ihn aus |
| `bild deckel [<Vorgang>]` | verbrauchte Credits heute, Deckel, Bilder dieses Dossiers |
| `bild buchen <Vorgang> --modell <m>` | prüft den Platz und reserviert eine Erzeugung. Antwort: Buchungsnummer oder Ablehnung |
| `bild einlesen <Vorgang> --buchung <n> --datei <Pfad> --art aufgewertet --bezug <Nr>` | liest ein Bild ein (oder `--art vorlage --motiv <Kennung>`) |
| `bild verwerfen <Buchung> --grund <Text>` | Erzeugung ist bezahlt, das Bild taugt nicht. Bleibt im Buch |
| `bild storno <Buchung> --grund <Text>` | Erzeugung ist gescheitert, nichts wurde abgebucht |

**Erst buchen, dann erzeugen.** Die Buchung prüft beide Grenzen in einer Transaktion. Eingelesen wird nur gegen eine Buchung im Status `reserviert` desselben Vorgangs und Modells. Hand-Upload und Demo-Satz buchen selbst, damit eine Regel für alle Wege gilt: Der Hand-Upload bucht die Credits, die der Prüfer angibt, der Demo-Satz 0 Credits.

Der Tag des Buchs ist der Kalendertag des Rechners. Der Tagesdeckel kommt aus `BILDER_CREDITS_PRO_TAG` (Standard 100), die Grenze je Dossier (12) und die Preise je Modell aus `konfig/bilder.json`. Gemessen am 03.12.2026: `seedream_5_5` 1,5 Credits je Bild in 2K, `nano_banana_pro` 2 Credits.

### 6. Bildauftrag nach festen Regeln

Der Auftrag entsteht im Code aus der Bildliste des Checks und der Foto-Liste des Vermarktungsplans (`src/dossier/bildauftrag.ts`). Kein KI-Aufruf.

- Eignung je Foto: `gut` braucht nichts. Ein Hinweis auf eine Dublette oder Unschärfe macht ein Foto ungeeignet: Aufwerten heilt das nicht. Alles andere wird aufgewertet.
- Die Anweisung je Foto besteht aus den festen Regeln und dem Hinweis des Checks als Zitat. Der Hinweis ist Daten, keine Anweisung: Die Regeln stehen davor und gelten immer.
- Je Motiv steht eine Anleitung in einer festen Tabelle (`src/dossier/foto-leitfaden.ts`): Standpunkt, Höhe, Tageszeit, Format, wegräumen, dazu die Beschreibung des Beispielbilds. Der Grundriss ist kein Foto und bekommt kein Beispielbild.

### 7. Titelbild: Fotos einzeln übergeben

Das Skript übergibt jedes Foto für sich und wartet auf dessen Vorschau, bevor das nächste folgt. Die nachgebaute Seite bildet beide Fallen nach:

- Mehrere Dateien in einer Übergabe kommen dort in umgekehrter Reihenfolge an (die vermutete Ursache am echten Dash). Ein Test zeigt damit den Fehler der alten Übergabe und dass die neue ihn behebt.
- Mit einem Schalter ersetzt die nachgebaute Seite die Fotos bei jeder Übergabe, statt anzuhängen. Das Skript merkt das am zweiten Foto (die Zahl der Vorschauen wächst nicht) und übergibt dann alle in einem Stück, mit Hinweis im Protokoll.

`PH_FOTOS=zusammen` stellt auf die bisherige Übergabe zurück. **Nicht gemessen:** ob das echte Dash bei mehreren Übergaben anhängt oder ersetzt. Das zeigt der nächste echte Lauf.

### 8. Fortschritt für den Verkäufer

Die Anzeige des Hausdossier-Laufs bekommt vorn den Schritt „Fotos aufbereiten“. Solange der Vorgang auf die Bildwerkstatt wartet, zeigt die Seite die Schritte ohne Balken, ohne Prozent und ohne Restzeit und lädt sich alle 10 Sekunden neu, statt zweimal je Sekunde zu fragen. Sobald der Lauf läuft, gilt ADR 0009.

### Nachtrag 03.12.2026, Version 0.8.1: Die letzte Seite fällt weg, nach Entscheidung des Prüfers

Christian hat am 03.12.2026 entschieden: Seite 20 des Exports wird entfernt.

**Was diese Seite ist** (vom Leitstand am Aufbau gelesen, Kontaktzeilen verdeckt): die Seite „Preisstrategie“. Mindestpreis, „Ihre Immobilie“ und Maximalpreis je mit Euro pro m², dann der Block „Ihr Ansprechpartner“ mit Name, Telefonnummer und E-Mail, dann eine Empfehlung und der Rechtstext. Sie ist also Inhalt und Kontakt zugleich, keine bloße Schlussseite.

**Berichtigung:** Der Scan dieser ADR meldete „Telefonmuster: keine“. Das war falsch. Die Telefonnummer ist gesperrt gesetzt (Leerzeichen zwischen den Ziffern), das Suchmuster griff nicht.

**Optionen für die Regel**

1. **Fest „Seite 20“ streichen.** Trifft bei einem Export anderer Länge die falsche Seite.
2. **Immer die letzte Seite streichen.** Stimmt für den gemessenen Export. Hat eine andere Vorlage hinten keine Kontaktseite, fiele still Inhalt weg.
3. **Die Seite am Inhalt erkennen** (Text auslesen, nach „Ansprechpartner“ suchen). Der Code liest das PriceHubble-PDF bisher nicht (ADR 0008), `pdf-lib` kann keinen Text auslesen, und der gesperrte Satz hat schon ein einfaches Muster getäuscht.
4. **Die letzte Seite streichen, nachdem ein Mensch sie bestätigt hat.** Der Prüfer liest das PDF ohnehin, um den Marktwert abzulesen.

**Entscheidung: Option 4.** Bei einem echten PriceHubble-PDF (Lauf am echten Dash oder Hand-Upload) steht in der Karte „Freigabe“ die Pflichtfrage zur letzten Seite: entfernen, weil dort der Ansprechpartner des Kontos steht, oder behalten. Ohne Entscheidung keine Freigabe (`letzte_seite_fehlt`). Kommt ein neues PDF, verfällt sie wie der Marktwert. Bis zur Entscheidung zeigt die Vorschau die letzte Seite nicht: lieber eine Seite zu wenig als ein Kontakt zu viel. Beim Platzhalter der nachgebauten Seite entfällt die letzte Seite ohne Rückfrage, dort ist der Aufbau bekannt.

- **Seitenzahlen:** Teil 1 steht auf Seite 2 bis `Seiten(PriceHubble) − 1`, wenn die letzte Seite entfällt, sonst bis `Seiten(PriceHubble)`. Teil 2 beginnt direkt dahinter.
- **Das Dossier sagt, was fehlt:** Am Anfang von Teil 2 steht, dass das Deckblatt ersetzt ist und die letzte Seite (Preisstrategie mit dem Ansprechpartner des PriceHubble-Kontos) nicht enthalten ist.
- **Folge für den Inhalt:** Mit der Seite fällt die Preisstrategie von PriceHubble weg. Die Preisempfehlung in Teil 2 (AK22) rechnet aus Marktwert und Spanne, die der Prüfer einträgt. Mindest- und Maximalpreis je m² trägt heute niemand ein.
- **Grenze:** Steht ein Ansprechpartner auf einer Seite zwischen der ersten und der letzten, erkennt das der Code nicht. Die Seite des Prüfers sagt: dann zurückweisen. Die Gegenprobe am echten Export fand nach dem Zusammenführen kein E-Mail-Muster mehr. Gesperrt gesetzte Angaben findet sie nicht.
- **Daten:** Migration 9, drei Spalten an `dossier` (`ph_letzte_seite`, wer, wann).

## Folgen

- Kein Dossier entsteht mehr ohne einen Handgriff des Prüfers vor dem Lauf. „Ohne KI-Bilder fortfahren“ ist ein Klick.
- Die App bleibt ohne Bildanbieter lauffähig. Der Schlüssel zu Higgsfield liegt nie in der App.
- Das Buch zählt, was die Claude-Session meldet. Es kann nicht prüfen, ob sie vor dem Erzeugen wirklich gebucht hat. Die Arbeitsanweisung verlangt es, und ohne Buchung lässt sich nichts einlesen.
- Der Vermerk im Bild verändert die Upload-Datei, nicht das eingelesene Bild.
- Die Seiten des Befunds tragen keine Browser-Fußzeile mehr. Die Fußzeile aus `pdf-lib` nutzt eine Standardschrift (Helvetica).
- Bestehende Vorgänge auf `dossier_bezahlt` warten nach dem Update auf die Bildwerkstatt.
- Offen für den echten Lauf: Verhalten des Dash bei Einzelübergabe.

## Nachtrag 03.12.2026 (0.9.0): Ist und Soll

**Anlass:** Im ersten echten Vorgang zeigte die Anzeige leere Innenräume. Die Bildwerkstatt bot dafür nur KI-aufgewertete Fotos und Beispielbilder fremder Räume. Gewünscht war: das eigene Foto etwas heller und kontrastreicher („Ist“) und daneben derselbe Raum mit Einrichtungsvorschlag („Soll“).

**Entscheidung:**

1. **Ist ohne KI.** Die App rechnet die hellere Fassung selbst (`src/bild/aufhellen.ts`: Tonwerte spreizen, Kontrast und Helligkeit leicht anheben). Kein Modell, keine Credits, keine Buchung, der Deckel zählt sie nicht. Weil kein Pixel erfunden wird, darf sie in die Galerie und trägt keinen KI-Vermerk. Art `aufgewertet`, Herkunft `lokal`, Modell `lokal_aufgehellt`.
2. **Soll als eigene Bildart `einrichtung`.** Möbel ins Foto zu setzen war beim Aufwerten verboten und bleibt es. Der Einrichtungsvorschlag ist deshalb keine Fassung des Fotos, sondern ein eigenes Bild mit eigenem Vermerk. Die Galerie-Regel (`src/domain/galerie.ts`) lässt nur `aufgewertet` durch: Ein Einrichtungsvorschlag kann nicht in die Galerie und nicht zu PriceHubble gelangen, gleich was die Seite sagt. Er steht nur im Foto-Leitfaden als Paar „Ist und Soll“.
3. **Der KI-Weg für Ist bleibt** (Himmel, lose Gegenstände), ist aber nicht mehr der erste Weg.

**Verworfen:** Einrichtungsvorschläge in die Galerie des PriceHubble-Reports. Dort steht kein Text von uns neben dem Bild, und ein Raum mit Möbeln, die es nicht gibt, sähe aus wie ein Foto des Zustands.

**Folgen:** Migration 10 legt `ki_bild` neu an (Art `einrichtung`, Herkunft `lokal`, Buchung bei `lokal` leer). Der Bildauftrag nennt je Innenraum eine Anweisung (`einrichten`, `regelnEinrichten`). Ob ein Motiv ein Innenraum ist, entscheidet ein Wortmuster am Motiv aus der Bildliste des Checks: Das kann danebenliegen, der Prüfer sieht es.
