# ImmoBoost: Hinweise für Claude Code

Ergänzt die `CLAUDE.md` im Repo-Wurzelordner. Hier steht nur, was für den Ordner `immoboost/` gilt.

## Befehle (im Ordner `immoboost`)

- `npm test` alle Tests · `npm run typecheck` Typen · beide müssen vor jeder Übergabe grün sein
- `npm start` Server auf `http://127.0.0.1:8810` · `npm run dev` mit Neustart bei Änderungen
- `npm run einrichten` Browser für PDF und PriceHubble-Lauf · `npm run demo:reset` Daten löschen (Server vorher beenden)
- `npm run bild -- …` Befehle der Bildwerkstatt für die Claude-Session (`docs/bildwerkstatt.md`): `liste`, `auftrag`, `deckel`, `buchen`, `einlesen`, `verwerfen`, `storno`
- `npm run ph:vermessen` liest die Bauart des PriceHubble-Formulars. Gegen das echte Dash nur der Konto-Inhaber, nie Claude allein.

## Wo was liegt

- Was gebaut wird: `docs/spec.md` (Abnahmekriterien AK1-AK39). Warum es so gebaut ist: `docs/adr/`.
- Regeln ohne Datenbank in `src/domain/`, Abläufe in `src/vorgang/`, Seiten in `src/views/`, Aufrufe in `src/app.tsx` und `src/routen/`.
- Der Zustand eines Vorgangs ändert sich nur über `setzeZustand` in `src/vorgang/dienst.ts`.

## Regeln

- Keine Texte, Bilder oder Namen aus echten Anzeigen ins Repo. Die Beispiel-Anzeige ist erfunden.
- Sperren und Sicherheitsabfragen fremder Seiten nie umgehen. Abgerufen wird nur der eine Link der eigenen Anzeige (ADR 0005).
- Keine echte Zahlung, kein echter Mailversand, keine Zugangsdaten im Repo. Schlüssel nur in `.env`.
- Die KI liefert Text, der Code prüft: Belege, Zahlen, Score und Reihenfolgen rechnet der Code. Neue KI-Ausgaben brauchen eine Prüfung im Code und einen Test.
- E-Mail-Adressen nie ins Log schreiben.
- Nach dem Start schreibt der Server nichts mehr auf die Konsole, kein `console.log` in laufendem Code: Im Markier-Modus des Windows-Fensters blockiert jede Ausgabe und der Server steht. Meldungen gehen über `log` in die Datei (`src/protokoll.ts`).
- Der Server hört nur auf `127.0.0.1`.
- PriceHubble (ADR 0002): Der Lauf geht an die nachgebaute Seite, solange nicht beide Schalter `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja` stehen. Diese Schalter setzt nur der Konto-Inhaber. Kein Test und kein Lauf von Claude geht an das echte Dash. Das Skript tippt nie ein Passwort, öffnet nie die Dossier-Liste und fasst nur Dossiers mit dem Titel `ImmoBoost-Demo …` an.
- Im Hausdossier wird nichts ohne Marke ergänzt: Jede Annahme braucht einen Grund, Pflichtangaben werden nie geraten.
- Kein Hausdossier geht ohne Freigabe raus: Das fertige PDF entsteht nur in `gibFrei` (`src/vorgang/freigabe.ts`), der Verkäufer bekommt es nur über `hausdossierPfad`.
- Anmeldung (ADR 0007): Passwörter nur als scrypt-Hash, Zugänge nur aus der `.env`, nie im Code, im Log oder im Chat. Jede neue Route für Prüfer oder Makler hängt unter `/pruefer` oder `/makler`, sonst greift der Schutz nicht.
- Der Makler bekommt nur Kontakte mit geltender Einwilligung. Die Kennung des Maklers kommt aus der Sitzung, nie aus der Anfrage.
- Maklereinschätzung (ADR 0008, AK22 bis AK24): Preisempfehlung, Unterlagen-Checkliste und Vermarktungsplan rechnet der Code ohne KI-Aufruf. Keine Zahl und kein Stand ohne Grundlage: Fehlt sie, steht im Baustein, was fehlt. Den Marktwert liest nur der Prüfer aus dem PriceHubble-PDF ab, der Code liest das PDF nicht. Rechenannahmen stehen in `konfig/dossier.json`, nie im Code.
- Auftritt: „Die Einschätzung, die sonst ein Makler macht“ (`MAKLER_ZEILE` in `src/views/hausdossier.tsx`). Nie „ohne Makler“: Der Makler bewirbt den Link.
- Echte KI nur auf das Wort des Konto-Inhabers. Steht ein Schlüssel in der `.env`, geht auch die Beispiel-Anzeige an die echte API. Jeder eigene Lauf (Live-Durchlauf, Probe, Video) startet deshalb mit `IMMOBOOST_KI=attrappe`, nur je Befehl gesetzt, und beginnt erst, wenn die Startzeile `"ki":"attrappe"` zeigt. Die `.env` nicht ändern, den Schlüssel nie ausgeben.
- Lange Läufe (ADR 0009, AK25 bis AK30): Check und neue Anzeige laufen im Hintergrund, der Stand steht in der Tabelle `lauf`. Jeder angezeigte Schritt ist ein echter Schritt: Wer einen Schritt in `src/domain/fortschritt.ts` ergänzt, meldet Beginn und Ende an der Stelle, an der die Arbeit geschieht. Der Balken rechnet nie mit der Uhr. Vor dem Ergebnis zeigt die Seite keine Punktzahl, keine Punkte, keinen Hebel und keine Begründung, auch nicht im Abruf des Stands.
- Abbrechen bricht wirklich ab: Jeder neue Aufruf nach außen (Abruf, KI, Browser) nimmt das Signal des Laufs an. Beim Hausdossier-Lauf wirkt der Abbruch ab dem Schritt `anlegen_klick` nicht mehr.
- Bildwerkstatt (ADR 0010, AK31 bis AK39): Die App erzeugt kein Bild und ruft keinen Bildanbieter auf. KI-Bilder kommen nur über `npm run bild -- einlesen` gegen eine Buchung, über den Hand-Upload des Prüfers oder aus dem Demo-Satz. Erst buchen, dann erzeugen. Der Deckel (Tag und je Dossier) wird nie im Code umgangen.
- Was zum PriceHubble-Upload geht, entscheidet allein `baueGalerie` in `src/domain/galerie.ts`: Fotos der Anzeige und angenommene aufgewertete Fassungen dieser Fotos. Eine Vorlage (Beispielbild) geht nie hoch und steht nur im Foto-Leitfaden. Wer einen neuen Weg zu den Fotos des Laufs baut, baut ihn über diese Funktion.
- Jedes KI-Bild trägt im Dossier seinen Vermerk aus `VERMERK`: „KI-aufgewertet“ oder „Beispielbild, kein Foto Ihres Hauses“. Bei Upload-Dateien steht er im Bild (`src/pdf/vermerk.ts`).
- Nach dem Kauf wartet der Vorgang auf `dossier_bezahlt` auf die Bildwerkstatt. Ein Lauf startet nur von `bilder_fertig` oder `mensch_uebernimmt`. Nach dem Abschluss ändert die Bildwerkstatt nichts mehr.
- Aufbau des Hausdossiers (AK31): Deckblatt, PriceHubble ohne dessen Seite 1 und ohne dessen letzte Seite (im echten Export die Seite „Preisstrategie“ mit dem Ansprechpartner des Kontos), Befund, Foto-Leitfaden. Am PriceHubble-PDF wird sonst nichts entfernt und nichts geschwärzt. Der Code zählt Seiten und liest keinen Inhalt: Bei einem echten PDF entscheidet der Prüfer über die letzte Seite (`setzeLetzteSeite`), ohne Entscheidung gibt es keine Freigabe. Tests, die nach `nimmHandPdf` freigeben, rufen vorher `setzeMarktwert` und `setzeLetzteSeite`.
- Ein Muster-Scan beweist nicht, dass eine Seite frei von Kontaktangaben ist: Im echten Export ist die Telefonnummer gesperrt gesetzt und wurde nicht gefunden (03.12.2026). Das Deckblatt ist genau eine Seite: Wer dort Inhalt ergänzt, rendert es und sieht nach, dass nichts abgeschnitten ist.
- Eigene Probe-Server laufen neben dem Server des Konto-Inhabers nur mit eigenem Port und eigenem Datenordner (`IMMOBOOST_PORT`, `IMMOBOOST_DATEN`). Den Ordner `data/` und `npm run demo:reset` fasst ein Probe-Lauf nicht an.
- Anleitung für den echten Lauf: `docs/echter-durchlauf.md`. Es gibt kein Startskript, das das echte Ziel einschaltet, und es kommt keines dazu.

## Fallen

- **Kleine Bilder (seit 0.9.0):** Jedes kleine Bild einer Seite steht im Baustein `Zoom` (`src/views/teile.tsx`), sonst öffnet es sich nicht in der Lightbox. Bilder mit gleicher `gruppe` lassen sich durchblättern. Die Lightbox baut `app.js`, ohne Inline-Skript.
- **Symbole:** nur aus `src/views/symbole.tsx`, selbst gezeichnet. Keine fremden Symbolsätze, keine Bilddateien.
- **Logo:** `src/public/logo.svg`, `logo-hell.svg` (auf Petrol), `favicon.svg`. In PDFs als data-Adresse (`LOGO_DATEN` in `src/pdf/druck-css.ts`). Die Druckfassung lädt weiter nichts nach.
- **Farben:** Petrol `--petrol` für Schrift und Struktur, Terrakotta `--akzent` für Knöpfe, Grün nur für „gut“. Die Handschrift (`--hand`, Klasse `hand`) steht in Terrakotta als Dachzeile der Kundenseiten und an den Fotokarten der Startseite. Arbeitsseiten und PDFs nehmen die gesperrte Dachzeile (Klasse `ueber`).
- **Ist und Soll:** Eine nur aufgehellte Fassung (`modell = lokal_aufgehellt`, Herkunft `lokal`) ist kein KI-Bild: kein KI-Vermerk, keine Buchung. Den Vermerk eines Bildes immer über `vermerkFuer` holen, nie direkt aus `VERMERK`. Ein Einrichtungsvorschlag (`einrichtung`) kommt nie in die Galerie: Das entscheidet nur `src/domain/galerie.ts`.
- **PriceHubble-PDF lesen:** nur über `src/pdf/ph-werte.ts`. Die Datei gibt nur drei Zahlen und die Seitennummer zurück. Nie Text der Seite „Preisstrategie“ loggen oder ausgeben: Dort steht der Ansprechpartner des Kontos. Der Text im PDF ist gesperrt gesetzt, gesucht wird ohne Leerzeichen.
- **Musterexposé:** Bilder und Grundrisse liegen fertig in `demo/bilder/` (`muster-*`). `npm run demo:bilder` erzeugt sie nicht. Die Route `/muster/bild/` liefert nur Dateien, die `demo/musterexpose.json` nennt.
- **Skripte mit Rückstrichen (Regex, Pfade) nie durch die Shell schreiben:** Ein Heredoc frisst die Rückstriche. Nur mit Write oder Edit.

- Bilder einer Anzeige kommen nur aus der Galerie (`#viewad-product .galleryimage-element`), nie von der ganzen Seite: Unter „Andere Anzeigen des Anbieters“ und „Das könnte dich auch interessieren“ stehen Bild-Einträge fremder Anzeigen. Die nachgebaute Seite der Tests (`test/anzeigenseite.ts`) trägt beide Abschnitte, damit jeder Test das mitprüft.

- Das Hausdossier besteht aus vier Druckdokumenten (Deckblatt, Wert-Seite, Befund, Leitfaden) und einer Vorlage für den Kopf. In Tests liefert `falschesPdf` sie einzeln (`deckblatt()`, `wert()`, `befund()`, `leitfaden()`) oder zusammen (`dossier()`). Das Deckblatt entsteht zuletzt, weil es die Seitenzahlen der anderen braucht. Die Attrappe liefert je Dokument zwei Seiten: Daher zählt ein Test-Dossier 1 + 2 + Marktanalyse + 2 + 2 Seiten.
- Im Hausdossier wird PriceHubble nicht genannt (ADR 0011, Entscheidung von Christian). Neue Texte im Dossier sagen „Marktanalyse“ und „das Bewertungsmodell“. Die Seiten des Exports kommen nur als beschnittene Bilder hinein (`src/pdf/raster.ts`), nie als kopierte Seiten: Sonst stünde der Text der abgeschnittenen Fußzeile weiter in der Datei. Seiten der Prüfer dürfen den Namen nennen.
- Stile des Hausdossiers stehen in `src/public/dossier.css` und gelten nur unter `<body class="dossier">`. `druck.css` gehört auch dem Report: Wer dort ändert, ändert beide.
- Der Kopf jeder Seite ab Seite 2 kommt aus der Vorlage (`rahmenHtml`), die das Zusammenführen auf die Seite legt. Druckdokumente des Dossiers bekommen deshalb `rand: "kopf"` und einen durchsichtigen Hintergrund. Ein weißer Hintergrund in der Vorlage würde den Inhalt verdecken.
- Kommt ein Motiv neu auf die Foto-Liste (`MOTIVE` in `src/dossier/vermarktung.ts`), braucht es eine Anleitung in `src/dossier/foto-leitfaden.ts`. Ein Test prüft das.
- Die Fußzeile aller Seiten ab Seite 2 im Hausdossier setzt `pdf-lib` beim Zusammenführen (Standardschrift Helvetica, nur WinAnsi-Zeichen). Der Browser druckt dort keine.
- Skripte, die JavaScript-Text mit `\n` oder `\w` in eine Datei schreiben, verlieren leicht einen Rückstrich. Solche Dateien mit dem Schreibwerkzeug anlegen.
- Nach Änderungen an `stil.css` oder `app.js` die Zahl `STAND` in `src/views/layout.tsx` hochzählen.
- Look (seit 0.5.0): Die Handschrift (Klasse `hand`) steht nur als kurze Dachzeile über Überschriften und als Notiz an Bildern, nie in Formularen, Zahlen, Tabellen, Knöpfen oder Fehlermeldungen. Seiten für Prüfer, Makler und Postfach bekommen `art="nuechtern"` und echte Tabellen (Klasse `liste`).
- Neue Dateien unter `src/public/` liefert der Server nur aus, wenn sie in der Liste `STATISCH` in `src/app.tsx` stehen. Schriften und Bilder kommen nie von einem fremden Server.
- Klassennamen in `stil.css` gelten für alle Seiten. Vor einem neuen Namen suchen, ob es ihn schon gibt (`notiz` ist das Notizfeld des Maklers).
- Die PDFs laufen ohne Netz: Ihre Schriften stehen als data-Adresse im Dokument (`src/pdf/druck-css.ts`). Farben für den Druck stehen in `druck.css`, nicht in `stil.css`.
- Texte der Startseite: Der Look kommt aus dem Entwurf, die Aussagen aus `docs/spec.md`. Die Zahlen des Beispiels (`BEISPIEL` in `src/views/landing.tsx`) sind die Messwerte der Demo, ein Test hält beides zusammen. Nie mit „ohne Makler“ werben, keine erfundenen Kundenstimmen.
- Die Fotos der Demo entstehen mit `npm run demo:bilder` aus `../HomePage-Mockups/assets/img`. Ändern sich Zahl oder Reihenfolge der Bilder der Beispiel-Anzeige, müssen `demo/attrappe-bewertung.json` (Bildwelt, Bildliste) und `demo/attrappe-anzeige.json` (Bildreihenfolge) mitziehen.
- Die Seiten erlauben keine Inline-Stile und keine Inline-Skripte (Content-Security-Policy). Breiten und Farben über Klassen.
- Feste Demo-Antworten in `demo/attrappe-*.json` hängen zusammen: Zitate müssen wörtlich im jeweiligen Text stehen, sonst verwirft die Belegprüfung den Bereich. Die Tests prüfen das.
- Windows: Dateien mit Rückstrichen im Inhalt nicht über Shell-Heredocs schreiben.
- Alle Texte und Suchmuster des PriceHubble-Formulars stehen in `src/ph/selektoren.ts`. Ändert sich das Formular, nur dort anpassen und die nachgebaute Seite (`src/ph/nachbau.tsx`) nachziehen.
- Playwright mit `tsx`: an `evaluate` keine Funktion übergeben, sondern einen Text. `tsx` hängt an Funktionen einen Helfer, den es im Browser nicht gibt. Der Text muss sich selbst aufrufen (`(() => …)()`): Einen Text, der nur eine Funktion beschreibt, ruft Playwright nicht auf, auch nicht bei `locator.evaluate`, und liefert dann nichts zurück. Für die Foto-Skripte macht das `rufe` in `src/ph/treiber.ts`.
- Foto-Upload im PriceHubble-Lauf (`ladeFotosHoch` in `src/ph/treiber.ts`): Wie das echte Dash ein Foto zeigt, ist nicht gemessen. Das Skript legt sich deshalb auf keinen Selektor fest, sondern zählt, was nach der Übergabe dazukommt, und wartet auf das Ende der Anfragen. Die nachgebaute Seite stellt vier Darstellungen nach (`fotoDarstellung`). Wer die Erkennung ändert, lässt alle vier Tests laufen.
- Weißer Rand (`src/bild/rand.ts`): `verarbeiteBild` schneidet ihn ab, bevor irgendetwas das Foto weiterverwendet. Die Datei des Vorgangs (`bild.datei`) ist dann das beschnittene Foto, die gelieferte Datei liegt daneben als `<name>.roh.<endung>`. Beschnitten wird nur, wenn mindestens zwei Seiten einen Rand in derselben Farbe haben, der an einer geraden Linie endet. Die Schwellen stehen oben in der Datei. Bereits geprüfte Vorgänge bleiben, wie sie sind.
- Die Tests in `test/ph-treiber.test.ts` starten einen echten Browser und dauern rund 30 Sekunden.
- Die Browser von Playwright liegen im Projektordner `.pw-browsers/` (`src/pw-pfad.ts`, muss vor `playwright` geladen sein). Aus der Claude-App heraus ist der Benutzerordner umgeleitet, der sichtbare Chromium startet von dort nicht.
- Check und neue Anzeige antworten sofort und arbeiten im Hintergrund weiter. `baueApp` in `test/hilfe.ts` wartet deshalb nach jedem Aufruf, bis kein Lauf mehr arbeitet. Wer den Stand unterwegs prüfen will, baut mit `laeufeAbwarten: false` und hält den Lauf mit einem wartenden Prüfer an (`test/lauf.test.ts`).
- Beim Streamen liest das SDK die strukturierte Ausgabe selbst und wirft bei abgeschnittenem JSON einen Fehler. `src/ki/claude.ts` holt sich die Antwort dann aus `stream.currentMessage`, damit Verbrauch und Kosten nicht verloren gehen.
- Der Klassenname `lauf` gehört der Ansicht des Prüfers. Die Fortschrittsanzeige heißt `fortschritt`, ihre Teile `lauf-…`.
- Tests melden sich mit `meldeAn(app, "pruefer")` oder `"makler"` an (`test/hilfe.ts`). Die Test-Zugänge rechnen den Hash mit kleinen Kosten, im Betrieb gilt `STANDARD_KOSTEN`.
- Das fertige Hausdossier darf das Wort „Entwurf“ nicht enthalten, auch nicht als Klassenname in `druck.css`. Ein Test prüft das.
- Zitate in Checkliste und Vermarktungsplan sind wörtliche Ausschnitte aus dem gespeicherten Anzeigentext (`src/dossier/unterlagen.ts`, `vermarktung.ts`). Wer dort Wortmuster ändert, prüft im Test, dass das Zitat im Text steht.
- Ein Hand-Upload gilt als echtes PriceHubble-PDF: Danach verlangt die Freigabe den Marktwert. Tests, die nach `nimmHandPdf` freigeben, rufen vorher `setzeMarktwert`.
- Ein Vorgang mit Lücken entsteht im Test, indem man nach `kaufeAnzeige` `eckdaten_json` und `rohtext` in der Tabelle `anzeige` ändert (`test/nachtrag.test.ts`). Ohne KI-Schlüssel kennt der Server selbst nur die Beispiel-Anzeige.
- Skripte, die Dateien mit Rückstrichen schreiben, als Datei anlegen, nicht per Heredoc: Dort kommen doppelte Rückstriche halbiert an.
- Die Bauart des echten Formulars steht in `docs/pricehubble-formular.md`. Die nachgebaute Seite muss dieselben Kennungen tragen.
