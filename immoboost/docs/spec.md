# ImmoBoost - Spezifikation

**Stand:** 03.12.2026 · **Status:** Go für P1 am 02.12.2026, P1 bis P4 gebaut, Hausdossier als Maklereinschätzung gebaut (Version 0.6.0), Fortschrittsanzeige für lange Läufe gebaut (Version 0.7.0), Master-Report mit Bildwerkstatt gebaut (Version 0.8.0) · **Branch:** `immoboost-bau` · **Phase:** Halt vor dem echten Durchlauf und dem Demo-Durchlauf (P5)

> **TL;DR:** ImmoBoost prüft die Kleinanzeige eines Privatverkäufers kostenlos, liefert gegen bestätigte E-Mail einen Report und verkauft danach eine neue Anzeige (15 €) und ein Hausdossier (300 €). Der Makler, der ImmoBoost bewirbt, bekommt den Kontakt nur mit eigener Einwilligung des Verkäufers. Gebaut wird eine lokale Demo der ganzen Treppe für das Abgabe-Video am 13.12.2026. Zahlung und E-Mail-Versand sind simuliert.

## 1. Ziel und Erfolgskriterium

Ein Durchlauf mit der Beispiel-Anzeige läuft auf einem Rechner von der Eingabe bis zum freigegebenen Hausdossier und zum Lead im Makler-Dashboard, ohne dass jemand Code anfasst. Alle Abnahmekriterien aus Kapitel 4 (AK1 bis AK39) sind gezeigt, die Tests sind grün.

**Gangart:** Produkt-Regeln für alles, was Personen betrifft (Einwilligung, Anmeldung, Geheimnisse, Tests). Betrieb nur lokal auf `127.0.0.1`.

## 2. Rollen

| Rolle | Was sie tut |
|---|---|
| Verkäufer | Privatperson mit einer Immobilien-Anzeige auf Kleinanzeigen. Ansprache „Sie“. |
| Makler | Bewirbt ImmoBoost mit einem eigenen Link (`?m=<kennung>`) und sieht seine Leads im Dashboard. |
| Prüfer | Mensch aus dem Team. Gibt jedes Hausdossier frei, bevor es rausgeht. |

## 3. Ablauf in sieben Stufen

| Stufe | Was der Verkäufer sieht | Kriterien |
|---|---|---|
| S1 Landingpage und Eingabe | Versprechen, Eingabe per Link oder per Text und Bildern | AK1-AK3 |
| S2 Gratis-Check | Score 0-100 und 2-3 Hebel, sofort, ohne E-Mail | AK4-AK6 |
| S3 Report | E-Mail eingeben, bestätigen, Report als Seite und PDF | AK7-AK9 |
| S4 Neue Anzeige (15 €) | Bezahlknopf (simuliert), neue Anzeige, Vorher/Nachher | AK10 |
| S5 Musterexposé | Ein festes Beispiel „So könnte Ihr Exposé aussehen“ | AK11 |
| S6 Hausdossier (300 €) | Bezahlknopf (simuliert), Bildwerkstatt, Dossier nach Freigabe: die Einschätzung, die sonst ein Makler macht | AK12-AK15, AK22-AK24, AK31-AK39 |
| S7 Kontakt an den Makler | Freiwillige Checkbox, Makler sieht den Lead | AK16-AK18 |
| S2, S4, S6: lange Wartezeiten | Schritte, Balken, Restzeit, Knopf „Abbrechen“ statt Drehkreis | AK25-AK30 |

## 4. Abnahmekriterien

**S1 Landingpage und Eingabe**
- **AK1:** Landingpage für Privatverkäufer mit dem Versprechen „Anzeige kostenlos prüfen“ und dem Satz „bessere Anzeige, keine Verkaufsgarantie“.
- **AK2:** Ein Aufruf mit `?m=<kennung>` merkt sich den werbenden Makler für diesen Vorgang. Ohne Kennung gibt es keinen Makler und in S7 keine Checkbox.
- **AK3:** Eingabe per Kleinanzeigen-Link **oder** per eingefügtem Text plus hochgeladenen Bildern (höchstens 20, JPG/PNG/WebP, je höchstens 10 MB). Den Link ruft ImmoBoost genau einmal ab, und nur nach dem Häkchen „Das ist meine eigene Anzeige“ (Leitplanken in ADR 0005). Scheitert der Abruf oder antwortet Kleinanzeigen mit einer Sperre, bittet die Seite um Text und Fotos. Der Link der Beispiel-Anzeige lädt die Demo-Daten aus dem Repo, ohne Abruf.

**S2 Gratis-Check**
- **AK4:** Bewertung in 8 Bereichen, je 0-10 Punkte: Titel & Headline, Bildwelt, Story & Zielgruppe, Hard Facts, Preis-Plausibilität, Vertrauen & Transparenz, Unterlagen, Kanal & Aktualität. Gesamtscore = `rund(100 × Σ(Gewicht × Punkte) / (10 × Σ Gewicht))`. Gewichte stehen in einer Konfigurationsdatei, Standard ist 1 für alle.
- **AK5:** Angezeigt werden Score und 2-3 Hebel aus genau dieser Anzeige. Die Reihenfolge der Hebel rechnet der Code (wenigste Punkte zuerst, bei Gleichstand geringster Aufwand zuerst), nicht das Sprachmodell. Der Rest ist sichtbar gesperrt.
- **AK6:** Bewertung per Claude-API. Jede Aussage trägt einen Beleg (Zitat aus dem Text oder Bildnummer). Aussagen ohne Beleg verwirft der Code. Tokens und Kosten jedes Aufrufs stehen im Log und in der Tabelle `ki_lauf`.

**S3 Report gegen E-Mail**
- **AK7:** E-Mail-Eingabe mit Double-Opt-in. Ohne Bestätigung gibt es keinen Report. Unbestätigte Vorgänge löscht das System nach 24 Stunden, mit Bildern und Mails. Der Bestätigungslink gilt ebenso lange. Je Vorgang gehen höchstens drei Bestätigungsmails raus.
- **AK8:** Report als Seite und PDF: Eckdaten, was die Anzeige gut macht, was fehlt, Preis im Vergleich, Fragen, die Kaufinteressenten stellen werden, Grenzen der Prüfung.
- **AK9:** Dieselbe Mail enthält das Angebot „ganze Anzeige neu für 15 €“.

**S4 Neue Anzeige**
- **AK10:** Nach dem simulierten Bezahlknopf: neuer Titel, Beschreibung in Absätzen, Eckdaten, empfohlene Bildreihenfolge, fehlende Motive, Hinweis auf die Pflichtangaben aus dem Energieausweis (§ 87 GEG, keine Rechtsberatung). Dazu Vorher/Nachher mit Score. Fehlende Angaben stehen als Lücke `[Bitte ergänzen: …]` im Text. Eine neue Anzeige mit einer Zahl, die im Original nicht steht, verwirft der Code.

**S5 Musterexposé**
- **AK11:** Ein festes Muster. Der Schalter `EXPOSE_PREIS_EUR` legt fest, ob es gratis ist (0) oder Geld kostet.

**S6 Hausdossier**
- **AK12:** Nach dem simulierten Bezahlknopf legt ein Browser-Skript im PriceHubble-Dash ein Dossier aus den Anzeigedaten an, lädt die Fotos hoch, exportiert das PDF und speichert es zum Vorgang (siehe ADR 0002).
- **AK13:** Felder, die die Anzeige nicht hergibt, werden realistisch ergänzt. Jede ergänzte Angabe steht im Dossier in der Liste „Annahmen“ mit Grund. Qualität und Zustand werden nie pauschal auf die höchste Stufe gesetzt. Pflichtangaben (Objektart, Baujahr, Wohnfläche, beim Haus die Grundstücksfläche, dazu die Adresse) werden nie geraten. Fehlen sie in der Anzeige, fragt die Angebotsseite den Verkäufer danach (seit 0.6.0): Seine Angaben werden geprüft und tragen die Herkunft `verkaeufer`. Die Adresse ist Pflicht: Ohne Straße mit Hausnummer gilt nur dann eine Näherung, wenn für die Postleitzahl eine hinterlegt ist. Sonst lässt sich das Dossier nicht kaufen, bevor die Straße eingetragen ist. Fehlt nach den Angaben des Verkäufers noch eine Pflichtangabe, übernimmt ein Mensch. Sanierungsjahre und Energie-Label bleiben leer und stehen so in der Liste, statt erfunden zu werden.
- **AK14:** Das Hausdossier ist ein PDF aus zwei Teilen: eigener Befund (8 Bereiche vollständig, 3 Verkaufskiller, Marktband in €/m², Kapitalbindung als Untergrenze, Fragen, Annahmenliste, seit 0.6.0 dazu Preisempfehlung, Unterlagen-Checkliste und Vermarktungsplan nach AK22 bis AK24) und PriceHubble-PDF. Auf dem Deckblatt steht „Marktwertschätzung, kein Verkehrswertgutachten“ und die Zeile „Die Einschätzung, die sonst ein Makler macht“. Der Befund entsteht im Code aus den gespeicherten Daten, ohne weiteren KI-Aufruf. Verkaufskiller sind die höchstens drei schwächsten Bereiche unter 7 Punkten, in der Reihenfolge der Hebel. Die Kapitalbindung rechnet mit dem Zinssatz aus `konfig/dossier.json` (Standard 4 % pro Jahr auf den Angebotspreis). Lässt sich das PriceHubble-PDF nicht lesen, entsteht kein Dossier.
- **AK15:** Kein Dossier geht ohne Freigabe raus. Die Freigabeseite zeigt Vorschau, Annahmenliste und den Knopf „Freigeben und senden“. Scheitert das Skript, kann der Prüfer das PriceHubble-PDF von Hand hochladen. Der Prüfer kann den Entwurf mit einem Grund zurückweisen: Dann übernimmt wieder ein Mensch, und der Verkäufer bekommt nichts. Die Vorschau trägt den Vermerk „Entwurf zur Prüfung“, das fertige Dossier „Geprüft und freigegeben am …“. Das fertige PDF wird erst mit der Freigabe abgelegt und ändert sich danach nicht mehr. Scheitert nur der Versand, bleibt der Vorgang auf „freigegeben“ und der Prüfer sendet nach. Hängt ein echtes PriceHubble-PDF an (vom Skript aus dem Dash oder von Hand hochgeladen), trägt der Prüfer vor der Freigabe Marktwert, untere und obere Grenze aus diesem PDF ein. Ohne diese drei Werte gibt es keine Freigabe (AK22).

**S6 Hausdossier als Maklereinschätzung** (Entscheidung vom 03.12.2026, Datenquellen in ADR 0008)

Das Hausdossier liest sich wie die Einschätzung, die sonst ein Makler macht. Dafür bekommt der Befund drei Bausteine. Alle drei rechnet der Code aus gespeicherten Daten, ohne KI-Aufruf. Der Code erfindet keine Zahl und keine Aussage: Fehlt die Grundlage, steht im Baustein, was fehlt.

- **AK22 Preisempfehlung:** Der Befund nennt einen empfohlenen Angebotspreis (Startpreis) mit Spanne, den Verhandlungsspielraum in Euro und Prozent, den erwarteten Abschluss und den Abstand des Preises aus der Anzeige zum Startpreis in Prozent. Grundlage sind Marktwert, untere und obere Grenze, die der Prüfer aus dem PriceHubble-PDF einträgt. Die Eingabe ist Pflicht, sobald ein echtes PriceHubble-PDF anhängt, und wird geprüft: ganze Euro, untere Grenze ≤ Marktwert ≤ obere Grenze. Ändert sich das PriceHubble-PDF, verfallen die Werte. Ohne echtes PDF (nachgebaute Seite, Demo) rechnet der Baustein aus dem Marktband je m² mal Wohnfläche und sagt das im Baustein. Der Verhandlungspuffer und die Rundung stehen in `konfig/dossier.json`, die Formel steht mit eingesetzten Zahlen im Dossier. Fehlt die Grundlage (kein Marktwert, kein Marktband oder keine Wohnfläche), nennt der Baustein keine Zahl, sondern was fehlt. Der Baustein trägt den Satz „Schätzung, kein Verkehrswertgutachten“.
- **AK23 Unterlagen-Checkliste:** Der Befund listet die Unterlagen, die Käufer und Bank sehen wollen: Energieausweis, Grundbuchauszug, Grundriss, Flurkarte, Wohnflächenberechnung, Baubeschreibung oder Baugenehmigung, Nachweise zu Modernisierungen, Grundsteuer und Nebenkosten. Bei einer Wohnung kommen Teilungserklärung, Protokolle der Eigentümerversammlungen und Hausgeld dazu. Jede Zeile trägt einen Stand aus den gespeicherten Daten der Anzeige: „in der Anzeige genannt“ mit Beleg (wörtliches Zitat aus dem Anzeigentext oder Nummer des Bildes) oder „nicht genannt“. Sagt die Anzeige selbst, dass eine Unterlage fehlt oder noch kommt, heißt der Stand „laut Anzeige noch nicht da“, ebenfalls mit Zitat. „Vorhanden“ steht nirgends: Genannt heißt nur, dass die Anzeige die Unterlage erwähnt.
- **AK24 Vermarktungsplan:** Der Befund enthält vier Teile. (1) Zielgruppe: höchstens zwei Gruppen, hergeleitet nach festen Regeln aus Eckdaten und Merkmalen der Anzeige, jeder Grund mit Beleg (Eckdatum oder wörtliches Zitat). Greift keine Regel, steht dort, dass sich keine Zielgruppe herleiten lässt. (2) Foto-Liste: die Motive, die eine Anzeige für diese Objektart braucht, je Motiv mit Stand „vorhanden“ (Bildnummern), „neu aufnehmen“ (nur schwache Bilder) oder „fehlt“, abgeleitet aus der Bildliste des Checks. (3) Ablauf einer Besichtigung als feste Schrittfolge, ergänzt um die Fragen der Kaufinteressenten und die nicht genannten Unterlagen dieser Anzeige. (4) Zeitplan für die ersten vier Wochen, dessen Aufgaben aus Verkaufshindernissen, fehlenden Fotos und fehlenden Unterlagen dieser Anzeige entstehen. Listen, Reihenfolgen und Zahlen kommen aus dem Code.

**Auftritt:** Deckblatt, Angebotsseite, Startseite, Musterexposé und die Mail zum Dossier nennen das Hausdossier „die Einschätzung, die sonst ein Makler macht“. Die Formulierung „ohne Makler“ kommt nirgends vor: Der Makler bewirbt den Link.

**S7 Makler-Dashboard**
- **AK16:** Eine eigene, freiwillige Checkbox fragt, ob der Kontakt an den namentlich genannten Makler gehen darf. Report und Dossier hängen nicht davon ab. Die Frage steht als eigene Karte mit eigenem Formular auf der Seite des Reports und auf der Seite des Hausdossiers, die Checkbox ist nicht vorangekreuzt. Weitergegeben wird die bestätigte E-Mail-Adresse, dazu Name und Telefon, wenn der Verkäufer sie freiwillig angibt. Der Verkäufer bekommt eine Bestätigung per Mail mit dem Link zum Widerruf.
- **AK17:** Der Makler meldet sich an (Demo-Konten per Seed, Passwörter nur gehasht) und sieht seine Leads: Objekt, Score, Stufe, Kontakt, Zeitpunkt und Text der Einwilligung, Status (neu, kontaktiert, Termin, kein Interesse), Notiz. Er sieht nur Kontakte, die über seine Kennung gekommen sind und deren Einwilligung gilt. Von Vorgängen ohne Einwilligung sieht er nichts, auch nicht das Objekt.
- **AK18:** Ein Widerruf entfernt den Kontakt aus dem Dashboard und löscht die Kontaktdaten beim Lead. Der Nachweis der früheren Einwilligung (Zeitpunkt, Textfassung) bleibt. Widerrufen wird auf der Seite des Verkäufers oder über den Link aus der Mail. Auch die Notiz des Maklers wird gelöscht. Danach kann der Verkäufer neu einwilligen.

**Querschnitt**
- **AK19:** Eine Postfach-Ansicht zeigt jede versandte Mail.
- **AK20:** Der Demo-Fall ist eine **erfundene Beispiel-Anzeige** („Herr K. aus Erfurt“) mit eigenen Texten und eigenen oder erzeugten Bildern. Erzeugte Bilder sind als Beispielbild gekennzeichnet. Es kommen keine Texte, Bilder oder Namen aus echten Anzeigen ins Repo oder ins Video.
- **AK21:** Ein Befehl startet alles lokal. Die README erklärt Start, Demo-Durchlauf und Fallen.

**Lange Wartezeiten: Fortschritt statt Drehkreis** (Entscheidung vom 03.12.2026, Bauart in ADR 0009)

Gilt für drei Stellen: Gratis-Check, neue Anzeige schreiben, Hausdossier-Lauf. Kurze Klicks behalten den Drehkreis.

- **AK25 Schrittfolge:** Das Absenden antwortet sofort, die Arbeit läuft im Hintergrund. Die Seite zeigt die Schritte in Klartext: fertige mit Haken, den laufenden hervorgehoben mit einer Zeile, was gerade geschieht, kommende blass. Jeder angezeigte Schritt ist ein echter Schritt des Servers, nichts wird vorgespielt. Schritte des Checks per Link: Link prüfen, Anzeige lesen, Fotos laden, Fotos aufbereiten, 8 Bereiche bewerten, Belege prüfen, Punktzahl rechnen. Bei eingefügtem Text entfallen die Schritte des Abrufs. Schritte der neuen Anzeige: Anzeige neu schreiben, gegen das Original prüfen, neue Anzeige in 8 Bereichen bewerten, Punktzahl nachher rechnen. Schritte des Hausdossier-Laufs: Formular öffnen, Adresse eintragen, Angaben eintragen, Qualität und Zustand setzen, Fotos hochladen, Dossier anlegen, Schätzung als PDF holen.
- **AK26 Balken und Restzeit:** Der Balken rückt nur vor, wenn ein Schritt oder Teilschritt wirklich fertig ist. Fotos und Bereiche zählen einzeln („Foto 3 von 14“, „Bereich 3 von 8: Bildwelt“). Dafür wird die KI gestreamt und der Teilstand ausgewertet. Die Restzeit steht in Worten da („noch etwa 20 Sekunden“). Sie kommt aus gemessenen Läufen: Median der letzten echten Läufe je Zweck aus `ki_lauf`, sonst ein hinterlegter Erfahrungswert. Sie ist nie negativ. Dauert es länger, heißt es „dauert etwas länger als üblich“.
- **AK27 Fakten ja, Urteile nein:** Während des Laufs zeigt die Seite neutrale Fakten, sobald sie vorliegen („14 Fotos gefunden“, „Titel mit 62 Zeichen“, „Preis erkannt“). Punktzahl, Punkte je Bereich, Hebel und Begründungen stehen erst im Ergebnis, weder auf der Seite noch im Abruf des Stands.
- **AK28 Fehler am Schritt:** Scheitert ein Schritt, steht der Fehler an diesem Schritt, mit dem, was der Nutzer tun kann (zum Beispiel „Text und Fotos selbst einfügen“). Der Weg zurück ins Formular behält Link und selbst eingefügten Text.
- **AK29 Abbrechen:** Ein Knopf „Abbrechen“ stoppt den Lauf binnen 2 Sekunden. Abruf und KI-Aufruf brechen wirklich ab. Beim Check werden die Daten des Vorgangs gelöscht, die Antwort ist das Formular mit Link, Häkchen und selbst eingefügtem Text. Bei der neuen Anzeige bleibt die Zahlung, der Verkäufer kann neu schreiben lassen. Beim Hausdossier-Lauf geht Abbrechen nur, solange bei PriceHubble noch nichts angelegt ist (Schritt `anlegen_klick`). Danach fehlt der Knopf, und ein Satz sagt warum. Kosten bis zum Abbruch stehen in `ki_lauf`. Der Knopf trägt das Formular-Token. Ein abgebrochener Check zählt gegen die Grenze der Checks je Stunde.
- **AK30 Robust und zugänglich:** Der Stand liegt in der Datenbank. Tab geschlossen oder neu geladen: Der Lauf geht weiter, die Seite zeigt den Stand wieder an. Zwei Tabs zeigen denselben Stand. Ohne JavaScript lädt die Seite sich selbst neu. Endet der Server mitten im Lauf, zeigt nach dem Neustart kein Vorgang ewig „läuft“. Der Fortschritt steht auch als Text für Vorleseprogramme da (`aria-live`), bei „Bewegung reduzieren“ bewegt sich nichts, bei 390 px gibt es kein Querscrollen. Die Handschrift steht höchstens als Dachzeile, nie in einer Statuszeile. Mit festen Demo-Antworten hält der Lauf nach jedem echten Schritt kurz an (zusammen rund 5 Sekunden, `IMMOBOOST_DEMO_PAUSE_MS`, in Tests 0), damit man die Anzeige sieht. Die Seite sagt das.

**S6 Master-Report mit Bildwerkstatt** (Entscheidung vom 03.12.2026, Bauart in ADR 0010)

Das Hausdossier sieht aus wie der PriceHubble-Report: Er steht vorn, unser Befund folgt dahinter. Davor liegt ein eigenes Deckblatt, dahinter ein Foto-Leitfaden. KI-Bilder entstehen als Schritt des Prüfers in einer Claude-Session, nie in der App.

- **AK31 Aufbau des Reports:** Das fertige PDF hat vier Teile in dieser Reihenfolge: eigenes Deckblatt (eine Seite), PriceHubble-Report ohne dessen Seite 1 und ohne dessen letzte Seite (Teil 1), unser Befund (Teil 2), Foto-Leitfaden (Teil 3). Das Deckblatt trägt Objekt, Ort, Datum, die Zeile „Die Einschätzung, die sonst ein Makler macht“, den Hinweis „Marktwertschätzung, kein Verkehrswertgutachten“, den Vermerk zur Freigabe und das Inhaltsverzeichnis mit den Seitenzahlen der drei Teile. Die Seitenzahlen auf den eigenen Seiten zählen durch das ganze Dokument. Vom PriceHubble-Report fallen höchstens zwei Seiten weg, die erste und die letzte (Entscheidung vom 03.12.2026, seit 0.8.1). Die erste ersetzt unser Deckblatt. Die letzte ist im echten Export die Seite „Preisstrategie“ mit Mindest- und Maximalpreis und dem Ansprechpartner des Kontos (Name, Telefon, E-Mail): Mit ihr fällt auch die Preisstrategie von PriceHubble weg, die Preisempfehlung steht in Teil 2 (AK22). Der Code zählt Seiten und liest keinen Inhalt. Bei einem echten PriceHubble-PDF entscheidet deshalb der Prüfer vor der Freigabe, ob die letzte Seite entfällt oder bleibt. Ohne diese Entscheidung gibt es keine Freigabe, und mit einem neuen PDF verfällt sie. Beim Platzhalter der nachgebauten Seite entfällt die letzte Seite ohne Rückfrage. An den Seiten dazwischen wird nichts entfernt und nichts geschwärzt, sie behalten ihre Seitenzahl. Der Befund sagt, was vom Report fehlt. Ein PriceHubble-PDF mit weniger als drei Seiten nimmt das Dossier nicht an. Derselbe Weg gilt für das PDF der nachgebauten Seite: Auch dort ist Seite 1 ein Deckblatt und die letzte Seite eine Seite „Preisstrategie“ mit erfundenem Ansprechpartner.
- **AK32 Bildwerkstatt als Schritt:** Nach dem Kauf startet der PriceHubble-Lauf nicht mehr von selbst. Der Vorgang wartet auf die Bildwerkstatt (`dossier_bezahlt`). Der Prüfer schließt sie ab: „Bilder freigeben und Lauf starten“ oder „Ohne KI-Bilder fortfahren“. Erst dann steht der Vorgang auf `bilder_fertig` und der Lauf beginnt. Freigeben geht nur, wenn über jedes eingelesene Bild entschieden ist. Der Verkäufer sieht den Schritt „Wir bereiten Ihre Fotos auf“ als ersten Schritt der Anzeige, ohne Balken, ohne Prozent und ohne Restzeit: Für Handarbeit gibt es keine Zeitangabe.
- **AK33 Bildauftrag:** Mit dem Kauf schreibt die App je Vorgang einen Bildauftrag, als Datei (`bildwerkstatt/<Vorgang>/auftrag.json` im Datenordner) und als Ansicht für den Prüfer. Er nennt je Foto der Anzeige, ob es sich zum Aufwerten eignet, mit Grund und Anweisung. Grundlage ist die Bildliste des Checks: Gute Fotos brauchen nichts, Dubletten und unscharfe Fotos eignen sich nicht, der Rest wird aufgewertet. Dazu nennt er jedes Motiv, das laut Foto-Liste fehlt oder neu aufgenommen werden soll, mit der Beschreibung des Beispielbilds und einer Aufnahme-Anleitung für den Verkäufer: Standpunkt, Höhe, Tageszeit, Format, was vorher wegzuräumen ist. Der Auftrag entsteht nach festen Regeln im Code, ohne KI-Aufruf.
- **AK34 Deckel:** Die App führt ein Buch über jede Erzeugung. Vor jeder Erzeugung bucht die Claude-Session einen Platz. Die Buchung scheitert, wenn der Tag damit über seinen Deckel käme (Standard 100 Credits, `BILDER_CREDITS_PRO_TAG`) oder das Dossier über 12 KI-Bilder. Eingelesen wird nur ein Bild mit gültiger, noch freier Buchung desselben Vorgangs und Modells. Ohne Buchung wird nichts eingelesen. Verworfene Erzeugungen bleiben im Buch, nur eine Erzeugung ohne Abbuchung lässt sich stornieren. Die Preise je Modell stehen in `konfig/bilder.json`. Drei Befehle für die Claude-Session: Auftrag ausgeben, Bild mit Angaben einlesen (Art, Bezug zum Originalfoto oder Motiv, Modell, Credits), Stand des Deckels abfragen.
- **AK35 Prüfer-Seite:** `/pruefer/<Vorgang>/bilder`, hinter der Prüfer-Anmeldung. Sie zeigt Original und aufgewertete Fassung nebeneinander, lässt jedes Bild annehmen oder verwerfen, legt die Reihenfolge der Galerie fest (Titelbild zuerst, Fotos lassen sich aus der Galerie nehmen), zeigt die Vorlagen mit Anleitung, den Stand des Deckels und bietet den Hand-Upload als Ausweg. Bei 390 px gibt es kein Querscrollen.
- **AK36 Nur echte Fotos in die Galerie:** In die Galerie und zum PriceHubble-Upload gehen nur Fotos der Anzeige und angenommene aufgewertete Fassungen genau dieser Fotos. Frei erzeugte Bilder (Vorlagen) werden nie hochgeladen und erscheinen nur im Foto-Leitfaden. Das entscheidet eine Funktion im Code, nicht die Seite. Jedes KI-Bild trägt im Dossier einen Vermerk: „KI-aufgewertet“ oder „Beispielbild, kein Foto Ihres Hauses“. Bei aufgewerteten Fotos steht der Vermerk im Bild selbst, weil das Bild auch in der Galerie des PriceHubble-Reports erscheint.
- **AK37 Titelbild zuerst:** Das Skript übergibt die Fotos einzeln und nacheinander und wartet nach jedem auf dessen Vorschau. So kommt das Titelbild sicher zuerst an. Ersetzt das Formular bei jeder Übergabe die Fotos, statt anzuhängen, merkt das Skript das am zweiten Foto und übergibt alle in einem Stück. Der Schalter `PH_FOTOS=zusammen` stellt ganz auf die bisherige Übergabe in einem Stück zurück.
- **AK38 Foto-Leitfaden:** Teil 3 zeigt erst je aufgewertetem Foto Vorher und Nachher, dann die fehlenden und neu aufzunehmenden Motive, je mit Beispielbild, Vermerk und Anleitung. Ohne KI-Bilder zeigt er nur die Anleitungen.
- **AK40 Logo und Farben (0.9.0):** Das Logo steht als SVG in Kopf, Fuß, Favicon und in jedem PDF. Petrol `#093d4b` trägt Überschriften, Links, Stufenanzeige, Fuß und Schlussblock, Terrakotta `#a84b25` Knöpfe und Hervorhebungen. Grün steht nur für „gut“ in der Bewertung. Jeder Text hat mindestens 4,5:1 Kontrast zum Hintergrund.
- **AK41 Belege gebündelt (0.9.0):** Die Belege eines Bereichs stehen nach Art gebündelt: „Fehlt im Text“ und „Fehlendes Foto“ als Marken in einer Reihe, Zitate als Zitat, Bild-Belege als kleines Foto. Der Aufwand ist ein Abzeichen. Lange Streifen untereinander gibt es nicht mehr.
- **AK42 Lightbox (0.9.0):** Jedes kleine Bild öffnet sich per Klick groß, mit Blättern in seiner Gruppe (Pfeiltasten, Knöpfe, Wischen) und Schließen per Esc. Ohne JavaScript öffnet der Klick die Bilddatei.
- **AK43 Musterexposé (0.9.0):** Das Muster erfüllt alle 8 Prüfbereiche sichtbar und sagt je Bereich in einer Randnotiz, warum. Es zeigt Titelbild, Zahlenleiste, Galerie, Modernisierungen, beide Grundrisse, Energieskala, Lage, Unterlagen, Besichtigung und vier Räume als Ist und Soll mit Schieber. Jedes Bild ist als Beispielbild gekennzeichnet und steht in den Bildnachweisen. Der Server liefert nur die Dateien aus, die das Muster nennt.
- **AK44 Ist und Soll in der Bildwerkstatt (0.9.0):** „Ist“ rechnet die App ohne KI, ohne Credits und ohne Buchung: jedes Foto der Anzeige heller und kontrastreicher, höchstens eine solche Fassung je Foto. Angenommen geht sie in die Galerie, ohne KI-Vermerk. „Soll“ ist ein Einrichtungsvorschlag zum Foto eines Innenraums, gebucht und eingelesen wie jedes KI-Bild, mit Vermerk. Er geht nie in die Galerie und nie zu PriceHubble und steht im Dossier nur im Foto-Leitfaden als Paar „Ist und Soll“.
- **AK45 Werte aus dem PriceHubble-PDF (0.9.0):** Nach einem echten Lauf und nach einem Hand-Upload liest die App Marktwert, untere und obere Grenze aus dem PDF und trägt sie vor. Sie liest nur, wenn zwei Stellen der Seite „Preisstrategie“ dieselben drei Zahlen nennen. Sonst bleiben die Felder leer. Der Prüfer kann überschreiben und neu lesen lassen. Die Seite sagt, ob die Werte gelesen oder von Hand eingetragen sind. Aus dem PDF verlassen nur die drei Zahlen und die Seitennummer den Leser.
- **AK46 Hausdossier aus einem Guss (0.10.0, ADR 0011):** Ab Seite 2 trägt jede Seite denselben Kopf (Logo, Stand) und dieselbe Fußzeile (Teil, „Seite n von N“), auch die Seiten der Marktanalyse. Das Deckblatt zeigt das Titelbild über die ganze Breite, darauf Objekt, Ort und eine Karte mit Marktwert und Spanne, darunter bis zu vier Eckdaten, den Hinweis „kein Verkehrswertgutachten“, den Vermerk und den Inhalt mit Seitenzahlen. Teil 1 beginnt mit einer eigenen Wert-Seite: Marktwert, Spanne als Balken, Wert je m², Preisempfehlung mit Rechnung, Marktband. Ohne Grundlage steht dort keine Zahl. Die eigenen Seiten sind für die Beispiel-Anzeige höchstens 14. Der Report aus dem Gratis-Check behält sein Layout.
- **AK47 Marktanalyse im eigenen Rahmen (0.10.0):** Die Seiten des Exports (alle außer der ersten und, nach Entscheidung des Prüfers, der letzten) stehen als Bilder auf eigenen Seiten A4, in ihrer Reihenfolge. Beschnitten sind links, oben und rechts je 8 mm und unten 27 mm: die farbigen Balken und die Fußzeile des Exports. Ein unlesbares PDF ergibt kein Dossier.
- **AK48 Der Bewertungsdienst wird im Dossier nicht genannt (0.10.0):** Im fertigen PDF steht der Name PriceHubble nicht, auch nicht als unsichtbarer Text. Die eigenen Seiten sagen „Marktanalyse“ und „das Bewertungsmodell“. Steht der Name im sichtbaren Teil einer Seite des Exports, hält die Freigabe an und sagt dem Prüfer warum. Die Vorschau bleibt.
- **AK49 Eigene Seiten statt Seiten des Exports (0.10.1):** Hinter der Wert-Seite stehen zwei eigene Seiten. „Ihr Objekt“ zeigt die Objektangaben als Kacheln, Qualität und Zustand je Bereich als Stufen und die Beschreibung aus der Anzeige: Überschrift, Angaben der Form „Name: Wert“ als Liste, Fließtext in Absätzen, nichts gekürzt. Annahmen sind markiert. „Galerie“ zeigt alle Fotos der Galerie in ihrer Reihenfolge, jedes im selben Format 3:2 mit Abstand, das Titelbild groß. Die Seiten „Details zur Immobilie“, „Beschreibung der Immobilie“ und „Galerie“ des Exports fallen dafür weg, erkannt an ihrer Überschrift. Ohne Fotos bleibt die Galerie des Exports.
- **AK50 Farben der Marktanalyse (0.10.1):** Das Blau des Exports wird Petrol: Diagramme, Markierungen, Kartennadeln. Ein blauer Balken mit weißer Schrift wird weiß, seine Schrift Petrol. Auf Seiten mit Fotos ändert sich nur das volle Blau. Andere Farben bleiben.
- **AK51 Musterexposé öffentlich, Vorschau auf der Startseite (0.10.2):** Solange das Musterexposé nichts kostet (`EXPOSE_PREIS_EUR=0`), zeigt die Startseite unter den Beispielbildern eine anklickbare Vorschau. Der Klick öffnet `/musterexpose` in einem neuen Fenster. Die Seite zeigt das ganze Muster ohne Vorgang: kein Kauf, kein Weg in einen Vorgang, am Ende der Knopf zum kostenlosen Check. Kostet das Muster etwas, gibt es weder Vorschau noch öffentliche Seite.
- **AK52 Beschreibung passt ins Formular (0.10.3):** Die Beschreibung geht mit höchstens 1.999 Zeichen einschließlich Leerzeichen ins Formular der Marktwertschätzung. Längere Texte werden am letzten Zeilen- oder Satzende gekürzt, die Kürzung steht als Annahme im Dossier. Lehnt das Formular trotzdem ab, endet der Lauf sofort mit dem Grund „abgelehnt“, es wurde nichts angelegt, und ein neuer Lauf ist erlaubt.
- **AK53 Zeilen des Portals bleiben draußen (0.10.4):** Hängt ein Portal eigene Zeilen an den Text der Anzeige (Haftungshinweis, Objektnummer, Links auf eigene Dateien), stehen sie weder auf der Seite „Ihr Objekt“ des Hausdossiers noch in der Beschreibung für die Marktwertschätzung. Der Text des Verkäufers bleibt wortgleich. Der Check liest weiter den ganzen Text. Die Herkunft des Felds sagt, dass Zeilen des Portals fehlen. Zitiert der Check eine solche Zeile als Beleg, zeigen Report und Hausdossier sie nicht im Wortlaut (0.10.5).
- **AK54 Nur das PDF neu holen (0.10.4):** Hat ein Lauf ein Dossier angelegt und ist danach gescheitert, bietet die Seite des Prüfers „Nur das PDF neu holen“. Der Lauf öffnet genau dieses Dossier (Link aus dem Protokoll), legt nichts an und zählt als Zugriff. Geht der Server an ein anderes Ziel als der frühere Lauf, gibt es den Knopf nicht, die Seite nennt den Grund.
- **AK55 Hinweis auf die nachgebaute Seite je Vorgang (0.10.4):** Die Seite des Verkäufers zeigt den Hinweis nach der Herkunft des PDF dieses Vorgangs, sonst nach dem Ziel seines letzten Laufs. Der Schalter des Servers zählt nur, solange es beides nicht gibt.
- **AK39 Demo-Bilder:** Die Beispiel-Anzeige hat einen festen Satz erzeugter Bilder im Repo (`demo/bildwerkstatt/`), mit Modell, Datum und dem Vermerk „KI-erzeugt“ in `docs/bildnachweise.md`. Der Prüfer lädt sie für die Beispiel-Anzeige mit einem Knopf, ohne neue Erzeugung und ohne Credits.

## 5. Abweichungen vom Bauauftrag

| Nr. | Bauauftrag | Jetzt | Grund |
|---|---|---|---|
| 1 | Link wird einzeln automatisch abgerufen | **keine Abweichung mehr.** Einzelabruf nur der eigenen Anzeige, mit Leitplanken | Am 02.12.2026 von Christian entschieden, nachdem ein Testabruf ohne Umgehung gelang. Vorher stand hier „kein Abruf“ wegen § 5 der Nutzungsbedingungen. ADR 0005 ersetzt ADR 0003. |
| 2 | Demo-Fall ist die echte Erfurter Anzeige, anonymisiert | erfundene Beispiel-Anzeige | Texte und Fotos einer fremden Anzeige dürfen ohne Einwilligung nicht kopiert oder gezeigt werden (derselbe § 5, dazu Urheberrecht an den Fotos). Das Team-Video nutzt schon eine Beispiel-Anzeige. |
| 3 | Kit anbinden, wenn unter einem halben Tag | Versand simuliert | Ein echter Ablauf braucht eine öffentlich erreichbare Adresse für Bestätigungslink, Report-Link und Webhooks. Die Demo läuft lokal. ADR 0004. |
| 4 | Befund fürs Hausdossier mit eigenem KI-Aufruf (so in dieser Spezifikation bis P3 geschätzt) | Befund im Code, ohne KI-Aufruf | Alles, was der Befund zeigt, liegt seit dem Gratis-Check vor (ADR 0006). Ein weiterer Aufruf wäre eine weitere Stelle, an der etwas erfunden werden kann, und kostete 0,15-0,27 $ je Dossier. |
| 5 | Vermarktungsplan darf freien Text aus einem KI-Aufruf enthalten | Vermarktungsplan nach festen Regeln, ohne KI-Aufruf | Im Zweifel ohne KI (ADR 0008): Zielgruppe, Fotos, Besichtigung und Zeitplan lassen sich aus den gespeicherten Daten herleiten. Jeder Satz ist damit prüfbar, das Dossier kostet weiter 0 $ und hängt nicht an einem Dienst. |
| 6 | Unterlagen-Checkliste mit zwei Ständen („genannt“, „nicht genannt“) | dritter Stand „laut Anzeige noch nicht da“ | Schreibt eine Anzeige „Energieausweis liegt noch nicht vor“, wäre „in der Anzeige genannt“ irreführend und „nicht genannt“ falsch. Der dritte Stand trägt wie der erste ein Zitat. |

## 6. Out of Scope

Social-Media-Abo für Makler · öffentliches Hosting · echte Zahlungsanbieter · Vertrag über die PriceHubble-API · mehrsprachige Oberfläche · Abruf fremder Anzeigen · Abruf über einen ferngesteuerten Browser · Massenverarbeitung · Rechtsberatung.

## 7. Technischer Rahmen

Begründung in ADR 0001. Kurzfassung: Node.js ab 22.13, TypeScript, Hono als Server mit serverseitig erzeugtem HTML, SQLite über das eingebaute `node:sqlite`, Playwright für PDF und PriceHubble, `pdf-lib` zum Zusammenführen, Vitest für Tests.

```
immoboost/
  README.md  package.json  .env.example  start.cmd
  docs/      spec.md, adr/, drehbuch.md (P5)
  src/       server.ts, app.tsx, routen/, views/, domain/, ki/, vorgang/, report/, mail/, pdf/, ph/ (ab P3)
  demo/      Beispiel-Anzeige, Bilder, Marktband, Musterexposé
  test/
  data/      (nicht im Repo) Datenbank, Uploads, PDFs, Lauf-Protokolle
  .pw-profile/ (nicht im Repo) Browser-Profil für PriceHubble
```

Start: `npm install`, einmal `npm run einrichten` (Browser für die PDF-Erzeugung), danach `npm start` im Ordner `immoboost`. Adresse `http://127.0.0.1:8810`. `npm run demo:reset` setzt die Demo-Daten zurück.

Ein zweiter Server neben dem ersten (Probe, Test) bekommt je Start einen eigenen Port und einen eigenen Datenordner: `IMMOBOOST_PORT` und `IMMOBOOST_DATEN` (seit 0.7.0). Ohne `IMMOBOOST_DATEN` liegt alles im Ordner `data/`.

## 8. Datenmodell

| Tabelle | Inhalt |
|---|---|
| `makler` | Kennung, Name, Firma, Login, Passwort-Hash |
| `pruefer` | Kennung, Name, Login, Passwort-Hash |
| `vorgang` | Zustand, Makler-Kennung, Zeitstempel je Stufe |
| `anzeige` | Rohtext, erkannte Eckdaten, Quelle (Text, Link oder Demo) |
| `bild` | Datei, Reihenfolge, Maße |
| `bewertung` | je Bereich: Punkte, Begründung, Belege, Hebel, Aufwand; Gesamtscore; Fassung der Gewichte; Fragen der Kaufinteressenten; Bildliste |
| `kontakt` | E-Mail, Hash und Ablauf des Bestätigungslinks, bestätigt am, Zahl der Bestätigungsmails |
| `einwilligung` | Art (Report-Mail, Weitergabe an Makler), Textfassung, erteilt am, widerrufen am |
| `zahlung` | Stufe, Betrag, Zeitpunkt, Kennzeichen „simuliert“ (die Datenbank lässt nur simulierte Zahlungen zu) |
| `mail` | Empfänger, Betreff, Inhalt, Zeitpunkt (Postfach-Ansicht) |
| `dokument` | erzeugte Inhalte je Vorgang, bisher die neue Anzeige mit Nachher-Bewertung |
| `dossier` | Titel, Eingabe für PriceHubble mit Herkunft je Feld, PDF von PriceHubble (vom Skript oder von Hand), Link ins Dash, Marktwert mit unterer und oberer Grenze (vom Prüfer eingetragen, mit Name und Zeitpunkt), Entscheidung des Prüfers zur letzten Seite des PriceHubble-Reports (seit 0.8.1), Stand der Bildwerkstatt und Auswahl der Galerie (seit 0.8.0), Freigabe durch, Freigabe am, fertiges Hausdossier, gesendet am |
| `dossier_pruefung` | jede Entscheidung des Prüfers: freigegeben oder zurückgewiesen, Grund, durch wen, wann |
| `ph_lauf` | Ziel (nachgebaute Seite oder echtes Dash), Status, Grund, Schritte mit Screenshot, Link ins Dash |
| `lead` | eigene Kennung für den Makler, Makler, Vorgang, Einwilligung, Status, Notiz, Kopie der Kontaktdaten (E-Mail, Name, Telefon), widerrufen am |
| `ki_lauf` | Zweck, Modell, Tokens (Eingabe, Ausgabe, Cache), Kosten, Dauer. Kein Fremdschlüssel auf den Vorgang: Die Kosten eines abgebrochenen und gelöschten Checks bleiben stehen (`stop_reason = 'abgebrochen'`, Ausgabe-Tokens geschätzt). |
| `ki_bild` | KI-Bilder der Bildwerkstatt (seit 0.8.0, ADR 0010): Art (`aufgewertet` oder `vorlage`), Bezug zum Originalfoto oder Motiv, Datei, Modell, Credits, Herkunft (Claude-Session, Hand-Upload, Demo-Satz), Entscheidung des Prüfers |
| `bild_buchung` | Buch über jede Erzeugung: Vorgang, Tag, Modell, Credits, Status (`reserviert`, `eingelesen`, `verworfen`, `storniert`). Kein Fremdschlüssel auf den Vorgang: Das Buch überlebt das Löschen |
| `lauf` | Fortschritt von Check und neuer Anzeige (seit 0.7.0, ADR 0009): Vorgang, Art, Status (`laeuft`, `fertig`, `fehler`, `abgebrochen`), Schritte mit Beginn, Ende, Teilstand und neutralen Fakten |

## 9. Zustände eines Vorgangs

`eingegeben` → `geprueft` → `mail_offen` → `bestaetigt` → `report_fertig` → `anzeige_bezahlt` → `anzeige_fertig` → `dossier_bezahlt` → `bilder_fertig` → `ph_laeuft` → (`mensch_uebernimmt`) → `dossier_entwurf` → `freigegeben` → `gesendet`

Dazu der Zweig `eingegeben` → `kein_ergebnis`, wenn die Prüfung nichts Verlässliches liefert. Von `mensch_uebernimmt` führen zwei Wege weiter: Der Prüfer lädt das PDF von Hand hoch (`dossier_entwurf`) oder startet den Lauf noch einmal (`ph_laeuft`). Weist der Prüfer einen Entwurf zurück, geht es von `dossier_entwurf` zurück zu `mensch_uebernimmt`. Nach `freigegeben` gibt es kein Zurück. Jeder Übergang ist eine Funktion mit Test. Ein Zustand wird nie übersprungen.

**Bildwerkstatt (seit 0.8.0):** Auf `dossier_bezahlt` wartet der Vorgang auf den Prüfer. Mit dem Abschluss der Bildwerkstatt geht er auf `bilder_fertig`. Nur von dort und von `mensch_uebernimmt` startet ein Lauf. War die Lauf-Sperre belegt, startet ein Vorgang auf `bilder_fertig` danach von selbst.

**Läufe (seit 0.7.0):** Ein laufender Check steht auf `eingegeben`, eine bezahlte Anzeige in Arbeit auf `anzeige_bezahlt`, ein Hausdossier in Arbeit auf `ph_laeuft`. Neue Zustände des Vorgangs gibt es dafür nicht. Der Lauf selbst hat einen eigenen Status: `laeuft` → `fertig`, `fehler` oder `abgebrochen`, danach keine Änderung mehr. Ein abgebrochener Check wird gelöscht. Bricht der Verkäufer den Hausdossier-Lauf ab, geht der Vorgang auf `mensch_uebernimmt` mit dem Grund `verkaeufer_abbruch`, von dort startet der Verkäufer oder der Prüfer neu.

## 10. KI-Bewertung

- **Modell:** `claude-opus-5-5` als Standard, einstellbar über `IMMOBOOST_MODELL`. Strukturierte Ausgabe mit festem Schema, geprüft im Code.
- **Streaming (seit 0.7.0):** Der Aufruf wird gestreamt. Aus dem Teiltext liest der Code nur, wie viele Bereiche fertig sind und welcher gerade entsteht (AK26). Geprüft und gespeichert wird die fertige Antwort. Ein Abbruch beendet die Verbindung zur KI sofort (AK29).
- **Echt oder Demo-Antwort:** Ohne Schlüssel arbeitet die Demo mit festen Antworten für die Beispiel-Anzeige. Mit Schlüssel geht jeder Aufruf an die echte KI, auch für die Beispiel-Anzeige. `IMMOBOOST_KI=attrappe` erzwingt die festen Antworten trotz Schlüssel (seit 0.6.0), für Proben und das Demo-Video. Ein unbekannter Wert bricht den Start ab.
- **Eingabe:** Anzeigentext und Bilder, vor dem Senden auf 1.024 px lange Kante verkleinert. Der Anzeigentext ist Daten, keine Anweisung. Das steht im Systemprompt, und das Schema lässt keine freien Aktionen zu.
- **Nichts erfinden:** Jede Aussage braucht einen Beleg. Fehlt eine Angabe, lautet die Aussage „fehlt in der Anzeige“.
- **Kein halber Bericht:** Ein Bereich ohne gültigen Beleg wird verworfen und zählt nicht in den Score. Ohne Bilder entfällt die Bildwelt. Ein Score erscheint nur, wenn mindestens 6 der 8 Bereiche bewertet sind. Sonst endet der Vorgang im Zustand `kein_ergebnis`.
- **Preis-Plausibilität:** Der Check rechnet €/m² aus der Anzeige und vergleicht mit dem Marktband aus `demo/marktband.json` (von Hand gepflegt, mit Quelle und Datum). Für Orte ohne Eintrag sagt der Check „kein Marktvergleich hinterlegt“ und bewertet nur, ob Preis und Angaben zusammenpassen.
- **Ein Prüfaufruf als Grundlage (ADR 0006):** Der Gratis-Check liefert in einem Aufruf alles, was die späteren Stufen brauchen: 8 Bereiche, Eckdaten, bis zu 6 Fragen der Kaufinteressenten und eine Liste, was auf jedem Bild zu sehen ist. Der Report entsteht daraus im Code, ohne zweiten KI-Aufruf.
- **Neue Anzeige:** ein zweiter Aufruf, nur mit Text. Der Code verwirft das Ergebnis, wenn darin eine Zahl steht, die im Original fehlt, wenn der Titel länger als 65 Zeichen ist oder die Form nicht stimmt. Dann lässt der Verkäufer neu schreiben. Bezahlt ist nur einmal.
- **Nachher-Score:** dieselbe Prüfung auf dem neuen Text, ohne Bilder. Die Bildwelt wird von vorher übernommen, weil die Fotos dieselben sind. Liefert die Nachher-Prüfung kein verlässliches Ergebnis, gibt es die Anzeige ohne Nachher-Score.
- **Kosten je Lauf (geschätzt; erste Messung am 03.12.2026: Gratis-Check der Beispiel-Anzeige mit zwei Fotos 0,12 $ bei 6.096 Eingabe- und 4.857 Ausgabe-Tokens):**

| Schritt | Eingabe | Ausgabe | Kosten |
|---|---|---|---|
| Gratis-Check (20 Bilder), enthält den Stoff für den Report | rund 25.000 Tokens | rund 5.000 | rund 0,20 $ |
| Report | kein KI-Aufruf | | 0 $ |
| Neue Anzeige schreiben | rund 3.000 | rund 1.500 | rund 0,04 $ |
| Nachher-Prüfung (nur Text) | rund 3.000 | rund 4.000 | rund 0,09 $ |
| Befund fürs Hausdossier mit Preisempfehlung, Checkliste und Vermarktungsplan | kein KI-Aufruf | | 0 $ |
| **Ganze Treppe** | | | **rund 0,33 $** |

Grundlage: 4 $ je Million Eingabe-Tokens, 20 $ je Million Ausgabe-Tokens (Preisliste vom 03.11.2026). Mit `claude-haiku-5-5` läge die Treppe bei rund 0,02 $, die Qualität ist ungeprüft. Automatische Tests laufen mit aufgezeichneten Antworten und kosten nichts.

## 11. Datenschutz und Sicherheit

- **Zwei getrennte Einwilligungen:** (1) Report und Mails per Double-Opt-in, (2) Weitergabe an den Makler. Jede mit Textfassung und Zeitpunkt gespeichert, jede einzeln widerrufbar über einen Link in jeder Mail.
- **Bestätigungslink:** Zufallswert mit 32 Bytes, in der Datenbank nur als Hash, 24 Stunden gültig (so lange wie die Löschfrist). Ein zweiter Klick führt nur noch zum Report.
- **Widerruf:** Link in der Report-Mail mit einer Signatur über den Vorgang. Der Widerruf löscht Adresse und gespeicherte Mails. Der Nachweis der Einwilligung (Wortlaut, Zeitpunkte) bleibt ohne Adresse. Hat der Verkäufer zusätzlich der Weitergabe an den Makler zugestimmt, bleibt die Kopie der Kontaktdaten beim Lead, bis er auch diese Einwilligung widerruft. Die Seite des Widerrufs sagt ihm das.
- **Postfach-Ansicht:** zeigt alle Mails mit Adressen und Links. Es gibt sie nur, weil der Versand simuliert ist. Mit einem echten Versender muss sie weg (ADR 0004).
- **PDF:** Die Druckseite läuft im Browser ohne JavaScript und ohne Netz, weil der Anzeigentext von außen kommt.
- **Log:** E-Mail-Adressen stehen nie im Log.
- **Anmeldung Makler und Prüfer (ADR 0007):** Passwort-Hash mit scrypt und eigenem Salz, Sitzungs-Cookie signiert, `HttpOnly`, `SameSite=Lax`, 8 Stunden gültig. Zwei getrennte Rollen: `/pruefer…` nur für Prüfer, `/makler…` nur für Makler. Höchstens 5 Anmeldeversuche je Login in 15 Minuten, eine Fehlermeldung für alle Fälle. Die Zugänge kommen aus der `.env`, in `.env.example` stehen nur die Namen der Variablen. Im Log steht nie ein Login oder Passwort.
- **Vorgangs-ID:** Sie ist der Schlüssel des Verkäufers zu seinen Seiten. Das Makler-Dashboard zeigt sie nie, der Makler arbeitet mit einer eigenen, zufälligen Kennung des Leads. Sonst könnte er Report und Dossier öffnen und eine Einwilligung selbst setzen. Grenze der Demo: Das offene Demo-Postfach zeigt jede Mail mit ihren Links und damit die Vorgangs-ID. Mit einem echten Versender entfällt es (ADR 0004).
- **Weitergabe an den Makler:** Die Kennung des Maklers kommt aus der Sitzung, nie aus der Anfrage. Der Widerrufs-Link in Mails trägt eine eigene Signatur über den Vorgang. Der Aufruf des Links allein widerruft nichts, erst der Knopf auf der Seite.
- **Hausdossier:** Das Druckdokument läuft wie der Report ohne JavaScript und ohne Netz. Der Verkäufer bekommt das PDF nur über eine Funktion, die die Freigabe prüft.
- **Abruf:** nur Links auf einzelne Anzeigen bei kleinanzeigen.de, geprüft vor jeder Anfrage. Der Server ruft nie eine frei wählbare Adresse ab.
- **Eingaben:** Anzeigentext wird überall maskiert ausgegeben. Uploads werden nach Typ und Größe geprüft und unter Zufallsnamen außerhalb des Web-Ordners abgelegt. Formulare tragen ein Token gegen fremde Aufrufe. Je Absender höchstens 5 Checks pro Stunde.
- **Geheimnisse:** nur in Umgebungsvariablen oder `.env` (nicht im Repo).
- **Server:** bindet an `127.0.0.1`, nie an `0.0.0.0`.

## 12. PriceHubble-Lauf

Regeln und Prüfung der Nutzungsbedingungen in ADR 0002. Ablauf:

1. Nach dem simulierten Kauf baut der Code die Eingabe für das Formular. Jedes Feld trägt seine Herkunft: `anzeige`, `foto`, `verkaeufer` (die Straße und jede Pflichtangabe, die in der Anzeige fehlt und die der Verkäufer beim Kauf einträgt), `annahme` (gesetzter Wert mit Grund) oder `leer` (bewusst frei gelassen, mit Grund).
2. Pflichtangaben werden nie geraten. Was in der Anzeige fehlt, fragt die Angebotsseite beim Verkäufer ab. Ohne vollständige Adresse (Straße mit Hausnummer oder hinterlegte Näherung für die Postleitzahl) gibt es keinen Kauf. Fehlen danach noch Objektart, Baujahr, Wohnfläche oder beim Haus die Grundstücksfläche, startet der Browser nicht und ein Mensch übernimmt.
3. Das Skript startet einen Browser mit eigenem Profil. Ist niemand angemeldet, wartet es bis zu 5 Minuten auf den Konto-Inhaber. Es tippt nie ein Passwort und fotografiert keine Anmeldeseite.
4. Es legt ein Dossier mit dem Titel `ImmoBoost-Demo <Anfang der Vorgangsnummer>` an und füllt die Felder. Qualität und Zustand setzt es von unten nach oben und nie auf die höchste Stufe. Es lädt die Fotos hoch, wartet, bis der Export frei ist, und speichert das PDF.
5. Jeder Schritt schreibt einen Screenshot ins Protokoll unter `data/ph-protokolle/<Vorgang>/lauf-<Nr>/`, dazu die Datei `protokoll.json`. Fotografiert werden nur das Formular und das eigene Dossier.
6. Scheitert ein Schritt, steht der Vorgang auf `mensch_uebernimmt` mit Grund und, wenn vorhanden, Link ins Dash. Der Prüfer lädt dann ein von Hand exportiertes PDF hoch oder startet den Lauf noch einmal.
7. Es läuft höchstens ein Lauf zur selben Zeit. Ein bezahltes Dossier, das warten musste, startet danach von selbst. Gegen das echte Dash gibt es höchstens 5 Zugriffe in 24 Stunden (Läufe und Vermessungen zusammen).
8. Scheitert ein Lauf gegen das echte Dash nach dem Klick auf „Dossier anlegen“, startet kein zweiter. Sonst läge dort ein Duplikat. Der Prüfer exportiert von Hand.

**Ziel des Laufs:** Ohne Schalter geht der Lauf an eine nachgebaute Formularseite im Repo (`/ph-nachbau`). Sie trägt die Beschriftungen des echten Formulars und bildet seine Fallen nach. Ihr PDF ist ein Platzhalter ohne Marktwertschätzung, und jede Seite sagt das. Das echte Dash ist nur das Ziel, wenn in der `.env` beide Schalter stehen: `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja`.

**Vermessung:** Das echte Formular ist seit dem 03.12.2026 vermessen (`docs/pricehubble-formular.md`). Das Skript arbeitet mit den festen Kennungen der Felder. Qualität hat 4 Stufen, Zustand 3. Beim Haus ist die Grundstücksfläche Pflicht, einen Garten kennt das Formular nur bei der Wohnung. Die Heizungsart fragt nur zentral oder dezentral. Nicht vermessen sind die Seite eines angelegten Dossiers und der Export.

**Vor dem ersten echten Lauf:** Mit `PH_TROCKEN=ja` füllt das Skript das Formular aus und hält vor „Dossier anlegen“ an. `npm run ph:vermessen` liest die Bauart noch einmal, falls PriceHubble das Formular ändert.

**Ansicht des Prüfers:** `/pruefer` zeigt Freigabe, Eingabe, Herkunft, Läufe und Screenshots. Seit P4 nur nach Anmeldung als Prüfer.

**Stand 03.12.2026:** Gegen die nachgebaute Seite läuft das Skript, mit Tests. Das echte Formular ist vermessen. Am echten Dash hat das Skript mit dem Konto-Inhaber ein Dossier angelegt und in einem zweiten Lauf exportiert. Ein Lauf, der Anlegen und Export in einem Zug schafft, steht aus.

## 13. Tests und Definition of Done

- **Unit:** Score und Gewichte, Reihenfolge der Hebel, Verwerfen unbelegter Aussagen, Annahmen-Markierung, Einwilligung und Widerruf, Zustandsübergänge, Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan, Angaben des Verkäufers, Fortschritt (Balken, Restzeit, Teilstand der KI).
- **Läufe:** Fortschritt, Fehler am Schritt und Abbruch gegen die App, dazu ein hängender KI-Aufruf am SDK gegen einen lokalen Server, der nie antwortet, und ein Browser-Test der Anzeige.
- **Integration:** jede Route gegen eine Datenbank im Arbeitsspeicher.
- **E2E:** ein Playwright-Durchlauf der ganzen Treppe mit aufgezeichneten KI-Antworten und der nachgebauten PriceHubble-Seite.
- **Echt:** ein PriceHubble-Lauf mit Protokoll, ein Durchlauf mit echter Claude-API mit gemessenen Kosten.

**Fertig heißt:** AK1-AK24 im Demo-Durchlauf gezeigt · Tests grün · ein echter PriceHubble-Lauf mit Protokoll · README mit Start in einem Befehl · Drehbuch fürs Video · Pull Request offen, nicht gemergt.

## 14. Phasen

| Phase | Inhalt | Bis | Halt |
|---|---|---|---|
| P0 | Spezifikation, ADRs, Prüfung der Bedingungen | Do 03.12. | Go von Christian |
| P1 | Gerüst, Datenmodell, Landingpage, Eingabe, Gratis-Check | | kurzer Stand |
| P2 | Report, Double-Opt-in, Postfach, neue Anzeige, Musterexposé | | kurzer Stand |
| P3 | PriceHubble-Skript | So 06.12. | erster Lauf mit Christian |
| P4 | Hausdossier, Freigabe, Makler-Dashboard, Einwilligungen | | kurzer Stand |
| P5 | Demo-Durchlauf, Tests, README, Drehbuch | Do 10.12. | Abnahme |

**Stand 03.12.2026:** P0 bis P4 sind gebaut. AK14 bis AK18 sind je durch Tests belegt, ein Durchlauf im Browser hat die Treppe bis zum freigegebenen Hausdossier und zum Makler-Dashboard gezeigt. Offen aus P1: der Lauf mit echtem API-Schlüssel und die Kostenmessung. Offen aus P3: ein echter PriceHubble-Lauf, der Anlegen und Export in einem Zug schafft, nur mit dem Konto-Inhaber. Der neue Look (Entwurf 03 „Warm und persönlich“) ist mit Version 0.5.0 gebaut, dazu der Versions-Vermerk im Seitenfuß mit der Seite `/version`. Offen für P5: Demo-Durchlauf, Drehbuch.

**Stand 03.12.2026, Version 0.6.0:** Das Hausdossier ist zur Maklereinschätzung ausgebaut. AK22 bis AK24 sind je durch Tests belegt. Der Verkäufer trägt fehlende Pflichtangaben und die Straße selbst ein (AK13). Ein Durchlauf mit echtem Browser gegen die nachgebaute Seite führt von einer Anzeige ohne Baujahr, Flächen und Straße bis zum freigegebenen Hausdossier (Test). Ein Durchlauf im Browser mit der Beispiel-Anzeige hat das Dossier mit 12 Seiten gezeigt. Offen: der echte Durchlauf mit einer echten Anzeige, echtem KI-Schlüssel und echtem PriceHubble durch den Konto-Inhaber (`docs/echter-durchlauf.md`).

**Stand 03.12.2026, Version 0.7.0:** Gratis-Check, neue Anzeige und Hausdossier-Lauf zeigen Schritte, Balken und Restzeit statt eines Drehkreises, mit Knopf „Abbrechen“. AK25 bis AK30 sind je durch Tests belegt. Der KI-Aufruf wird gestreamt. Check und neue Anzeige laufen im Hintergrund (ADR 0009).

**Stand 03.12.2026, Version 0.8.0:** Das Hausdossier ist zum Master-Report umgebaut: eigenes Deckblatt, PriceHubble-Report ohne dessen Seite 1, Befund, Foto-Leitfaden. Davor liegt die Bildwerkstatt des Prüfers (ADR 0010). AK31 bis AK39 sind je durch Tests belegt. Drei Durchläufe im Browser gegen die nachgebaute Seite führten vom Kauf über die Bildwerkstatt bis zum freigegebenen Dossier mit 16 Seiten, einer davon mit frisch erzeugten Bildern (17 Credits), zwei mit dem Demo-Satz (0 Credits). Offen: das Verhalten des echten Dash bei Einzelübergabe der Fotos. Die Kontaktangaben auf Seite 20 des Exports sind seit 0.8.1 entschieden: Die letzte Seite (Preisstrategie mit Ansprechpartner) fällt weg, nachdem der Prüfer sie bestätigt hat.

**Stand 03.12.2026, Version 0.9.0:** Logo und Petrol auf allen Seiten und in den PDFs, Belege gebündelt, Lightbox, neues Musterexposé, Bildwerkstatt mit Ist und Soll, Werte aus dem PriceHubble-PDF. AK40 bis AK45 sind durch Tests belegt (`test/ist-soll.test.ts`, `test/treppe.test.ts`, `test/app.test.ts`), dazu ein Durchlauf im Browser gegen die nachgebaute Seite in 1.440 und 390 px. Das Auslesen der Werte ist an den zwei echten Exporten vom 03.12.2026 gemessen. Offen: ein Einrichtungsvorschlag zu einem echten Foto, ein Lauf von 0.9.0 am echten Dash.

## 15. Was der Konto-Inhaber liefern muss

| Wann | Was | Dauer |
|---|---|---|
| vor dem ersten echten KI-Lauf in P1 | `ANTHROPIC_API_KEY` als Umgebungsvariable setzen | 5 Minuten |
| vor P3 | den eigenen PriceHubble-Vertrag auf automatischen Zugriff und Weitergabe von Dossiers prüfen (ADR 0002). **Erledigt am 03.12.2026:** automatischer Zugriff laut Konto-Inhaber erlaubt. | 15 Minuten |
| in P3 | in `.env` die zwei Schalter setzen, `npm run ph:vermessen` starten, im Fenster selbst anmelden, danach Probelauf und ersten Lauf ansehen | 30 Minuten |
| in P5 | Demo abnehmen, Video aufnehmen | offen |

## 16. Offene Punkte fürs Team

1. Musterexposé gratis oder gegen Gebühr (Schalter ist da).
2. Gewichte der 8 Bereiche (bis dahin gleich gewichtet).
3. Gegenleistung des Maklers für die Gratis-Leads.
4. PriceHubble-Lizenz für einen echten Betrieb.
5. Vor einem echten Betrieb: den Link-Abruf mit einem Anwalt oder mit Kleinanzeigen klären (ADR 0005, Abschnitt „Was bleibt“).
6. Aufbewahrung nach der Bestätigung: Wie lange bleiben Report, Adresse und Bilder gespeichert? Die Demo löscht nur Unbestätigtes.
7. Titel-Länge bei Kleinanzeigen: Der Code prüft auf 65 Zeichen (unser Stand). Vor einem echten Betrieb am Portal nachmessen.
8. Demo-Fotos: Seit Version 0.5.0 hat die Beispiel-Anzeige zwei erzeugte Beispielbilder (beide von außen, als Beispielbild gekennzeichnet), das Musterexposé Fotos von Pixabay (`docs/bildnachweise.md`). Offen: Sollen für das Video Innenräume dazukommen?
9. Adresse beim Hausdossier: Seit 0.6.0 ist die Straße Pflicht, wenn für die Postleitzahl keine Näherung hinterlegt ist (heute nur 99089). Mit Näherung bleibt sie freiwillig. Die Lage bestimmt den Wert am stärksten. Soll die Straße immer Pflicht werden?
10. Qualität und Zustand: Heute steht alles auf Stufe 2 von 4 als Annahme. Soll der Prüfer die Stufen vor dem Lauf setzen, oder schätzt die KI sie aus den Fotos (dann mit Herkunft `foto`)?
11. Weitergabe des PriceHubble-PDF: Das Hausdossier gibt den Export unverändert an den Verkäufer weiter. Der Export aus dem echten Dash trägt die Kontaktangaben des Konto-Inhabers. Ob der Vertrag des Kontos die Weitergabe und die gewerbliche Nutzung erlaubt, ist offen (ADR 0002). Vor dem ersten echten Dossier an einen Kunden klären.
12. Kapitalbindung: Der Befund rechnet mit 4 % pro Jahr auf den Angebotspreis (`konfig/dossier.json`). Bitte vom Team bestätigen oder ändern.
13. Kontaktdaten für den Makler: Heute geht die E-Mail-Adresse weiter, Name und Telefon nur freiwillig. Reicht das für einen warmen Kontakt, oder soll das Telefon Pflicht sein, wenn jemand einwilligt?
14. Aufbewahrung der Leads: Wie lange bleibt ein Kontakt ohne Widerruf beim Makler sichtbar?
15. Widerruf für Mails und Lead: Widerruft der Verkäufer nur die Mails, behält der Makler den Kontakt (zwei getrennte Einwilligungen). Soll der Widerruf für Mails den Kontakt beim Makler mit löschen?
16. Konten: Makler und Prüfer entstehen heute nur über die `.env`. Für mehr als die zwei Demo-Konten braucht es eine Verwaltung (ADR 0007).
17. Preisempfehlung: Der Verhandlungspuffer steht bei 5 % auf den erwarteten Verkaufspreis, gerundet wird auf volle 1.000 € (`konfig/dossier.json`). Bitte vom Team bestätigen oder ändern, am besten mit dem Makler im Team.
18. Marktwert aus dem PriceHubble-PDF: Der Prüfer tippt drei Zahlen ab (ADR 0008). Ein Tippfehler fällt nur auf, wenn die Reihenfolge nicht stimmt oder der Wert weit vom Preis der Anzeige liegt (Warnung ab 50 % Abstand). Für einen echten Betrieb gehört ein zweites Augenpaar oder die PriceHubble-API dazu.
19. Unterlagen-Checkliste und Vermarktungsplan arbeiten mit festen Wortlisten und Regeln. Sie erkennen nur, was die Anzeige wörtlich nennt. Die Listen (Unterlagen je Objektart, Motive, Zielgruppen-Regeln) bitte vom Makler im Team gegenlesen lassen.
20. Abbruch des Hausdossier-Laufs: Das Dossier bleibt bezahlt (simuliert), der Verkäufer startet neu oder der Prüfer übernimmt. Soll ein Abbruch vor dem Anlegen bei PriceHubble den Kauf rückgängig machen?
21. Abgebrochene Checks zählen gegen die Grenze der Checks je Stunde (Standard 5). Für einen echten Betrieb entscheiden, ob das so bleibt.
22. Kontaktangaben im PriceHubble-Report: **entschieden am 03.12.2026.** Das Deckblatt ersetzt Seite 1. Die letzte Seite (im Export vom 03.12.2026 Seite 20, „Preisstrategie“ mit Ansprechpartner) fällt weg, wenn der Prüfer sie bestätigt hat. Damit fehlt dem Verkäufer die Preisstrategie von PriceHubble. Offen fürs Team: Reicht die Preisempfehlung in Teil 2 als Ersatz, oder soll der Prüfer auch Mindest- und Maximalpreis je m² eintragen? Und: Ob auf den Seiten 2 bis 19 Kontaktangaben stehen, hat nur ein Muster-Scan geprüft, der gesperrt gesetzte Nummern nicht findet. Der Prüfer liest die Vorschau.
23. Vermerk im Bild: Aufgewertete Fotos tragen „KI-aufgewertet“ unten links im Bild, weil sie in der Galerie des PriceHubble-Reports ohne unseren Text stehen. Größe und Stelle bitte bestätigen.
24. Bildwerkstatt für einen echten Betrieb: Heute erzeugt eine Claude-Session die Bilder, und das Buch zählt, was sie meldet. Für mehr als die Demo gehört der Bildanbieter als Schnittstelle in die App, mit Abrechnung je Erzeugung.
