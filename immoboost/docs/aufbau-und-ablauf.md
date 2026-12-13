# ImmoBoost: Aufbau und Ablauf, Frontend und Backend

> Wie die lokale Demo gebaut ist und was in jeder Stufe der Kundentreppe passiert. Ordner, Komponenten, Datenmodell, Zustände, Routen, Schalter, Schutzregeln des PriceHubble-Skripts, Start und Tests. Mit der Infografik für Team, Jury und Video.
>
> **Stand:** 3. Dezember 2026 · **Fassung:** Version 0.4.0, Commit e07001f · **Branch:** immoboost-bau · **Abgabe:** 13. Dezember 2026, 20 Uhr

## Auf einen Blick

> **TL;DR:** ImmoBoost ist ein einziger Node-Prozess auf 127.0.0.1:8810: Hono rendert die Seiten auf dem Server, SQLite hält die Daten, ein Zustandsautomat führt jeden Vorgang durch die Treppe. Seit P4 ist die ganze Treppe gebaut, vom Gratis-Check bis zum freigegebenen Hausdossier und zum Makler-Dashboard (237 Tests grün). Offen ist P5: Demo-Durchlauf, Drehbuch, Video. Zahlung und E-Mail sind simuliert.

ImmoBoost prüft die Kleinanzeige eines privaten Immobilien-Verkäufers. Der Check ist kostenlos, der volle Report kommt gegen eine bestätigte E-Mail-Adresse, danach folgen die neu geschriebene Anzeige für 15 € und das Hausdossier für 300 € mit einer Marktwertschätzung von PriceHubble. Ein Prüfer aus dem Team gibt jedes Dossier frei. Der Makler, der ImmoBoost empfiehlt, bekommt den Kontakt nur, wenn der Verkäufer eigens einwilligt.

Diese Doku beschreibt den Stand des Commits `e07001f` auf dem Branch `immoboost-bau` (Version 0.4.0, Phasen P0 bis P4). Die erste Fassung vom Mittag desselben Tages beschrieb den Commit `5e8cc1a` vor P4.

### Zahlen zum Merken

| Was | Wert | Quelle |
|---|---|---|
| Tests am Commit `e07001f` | 237 grün in 18 Dateien | gemessen am 03.12.2026 in einer Kopie des Commits |
| Laufzeit der Tests | rund 58 Sekunden | gemessen, derselbe Lauf |
| Tabellen in der Datenbank | 17, dazu `schema_version` | `src/db.ts`, 5 Migrationen |
| Zustände eines Vorgangs | 14 | `src/domain/zustand.ts` |
| Bereiche der Bewertung | 8, je 0 bis 10 Punkte | `src/domain/bereiche.ts` |
| Score der Beispiel-Anzeige | 48 vorher, 63 nachher | `README.md`, feste Demo-Antworten |
| Kosten der ganzen Treppe mit KI | rund 0,33 $ | geschätzt, `docs/spec.md` Kapitel 10 |

### Was gebaut ist, was offen ist, was simuliert ist

| Teil | Stand | Beleg |
|---|---|---|
| Landingpage, Eingabe per Link oder Text und Bildern | gebaut (P1) | AK1 bis AK3, `src/app.tsx` |
| Gratis-Check mit Score, Hebeln und Belegprüfung | gebaut (P1) | AK4 bis AK6, `src/vorgang/dienst.ts` |
| Report gegen bestätigte E-Mail, als Seite und PDF | gebaut (P2) | AK7 bis AK9, `src/vorgang/kontakt.ts` |
| Neue Anzeige für 15 € mit Vorher und Nachher | gebaut (P2) | AK10, `src/vorgang/kauf.ts` |
| Musterexposé mit Preisschalter | gebaut (P2) | AK11, `src/views/expose.tsx` |
| Kauf des Hausdossiers, Feldabbildung, Browser-Lauf | gebaut (P3) | AK12 und AK13, `src/ph/` |
| Hausdossier als ein PDF aus zwei Teilen | gebaut (P4) | AK14, `src/dossier/`, `src/pdf/zusammen.ts` |
| Freigabe durch den Prüfer, Versand danach | gebaut (P4) | AK15, `src/vorgang/freigabe.ts` |
| Einwilligung zur Weitergabe, Makler-Dashboard, Widerruf | gebaut (P4) | AK16 bis AK18, `src/vorgang/weitergabe.ts` |
| Anmeldung für Makler und Prüfer | gebaut (P4) | ADR 0007, `src/konto/` |
| Demo-Durchlauf als E2E-Test, Drehbuch, Video | offen (P5) | `docs/spec.md` Kapitel 14 |
| Zahlung | simuliert | Tabelle `zahlung`, Spalte `simuliert` |
| E-Mail-Versand | simuliert | Tabelle `mail`, Seite `/postfach` |
| Ziel des PriceHubble-Laufs | Nachbau im Repo als Standard | `/ph-nachbau`, zwei Schalter |
| KI-Bewertung ohne Schlüssel | feste Demo-Antworten | `demo/attrappe-*.json` |

## Die Infografik

Die Infografik zeigt ImmoBoost auf einem Blatt: oben die Kundentreppe mit Preis und Ergebnis je Stufe, darunter die acht Schichten der Technik. Jede Zelle sagt, was die Schicht in dieser Stufe tut. Sie ist für alle gedacht: Team, Jury und Video.

![ImmoBoost auf einem Blatt: Kundentreppe und Technik-Schichten, Stand 13.12.2026 (v0.10.5)](infografik-aufbau.svg)

### So liest man sie

- **Voller grüner Punkt:** gebaut in den Phasen P0 bis P4 und mit Tests belegt.
- **Gestrichelter Ring:** simuliert. Der Teil läuft in der Demo, aber ohne echten Dienst dahinter.
- **Halber orangefarbener Punkt:** offen bis zur Abgabe. Er steht nur noch im Kasten unten, keine Zelle der Treppe ist mehr offen.
- **Leere Zelle:** Die Schicht arbeitet in dieser Stufe nicht.

Die Infografik liegt als SVG neben dieser Datei: `infografik-aufbau.svg`. Sie wird von einem Skript erzeugt, die Texte darin sind gegen den Code geprüft.

## Aufbau: Ordner und Komponenten

Die ganze Anwendung ist ein Prozess. `npm start` ruft `tsx src/server.ts` auf, ohne Build-Schritt. Der Server hört nur auf `127.0.0.1`. Die Begründung für den Stack steht in ADR 0001.

### Ordner

```
immoboost/
  README.md  CHANGELOG.md  CLAUDE.md  package.json  .env.example  start.cmd
  docs/      spec.md, adr/0001 bis 0007, pricehubble-formular.md
  konfig/    gewichte.json (8 Bereiche), dossier.json (Kapitalbindung)
  demo/      Beispiel-Anzeige mit zwei Beispielbildern, Marktband, feste Antworten, Musterexposé
  scripts/   einrichten, demo-reset, demo-bilder, ph-vermessen, ph-lauf
  src/
    server.ts, app.tsx, config.ts, db.ts, sitzung.ts, pw-pfad.ts
    routen/    treppe.tsx, dossier.tsx, makler.tsx, konto.tsx
    views/     Seiten als JSX, auf dem Server zu HTML gerendert
    domain/    Regeln ohne Datenbank: Score, Hebel, Belege, Zustände, Kapitalbindung
    vorgang/   Abläufe: Check, Kontakt, Kauf, Dossier, Freigabe, Weitergabe, Löschen
    konto/     Anmeldung und Passwort-Hash für Makler und Prüfer
    dossier/   Befund und Druckfassung des Hausdossiers
    anzeige/   Einzelabruf, Leser für Kleinanzeigen, Bilder, Marktband
    ki/        Prompt, Schema, Claude-Anbindung, feste Demo-Antworten, Kosten
    report/    Report als Rechenfunktion über die gespeicherte Bewertung
    mail/      Mailer (Postfach) und Mailtexte
    pdf/       PDF aus HTML über Playwright, Zusammenführen mit pdf-lib
    ph/        PriceHubble: Feldabbildung, Selektoren, Treiber, Nachbau, Zähler
    public/    stil.css, app.js, druck.css, fonts/ (drei Schriften), img/ (zwei Fotos der Startseite)
  test/      18 Testdateien (Vitest)
  data/      entsteht beim Start, nicht im Repo
```

### Frontend

Es gibt kein eigenes Frontend-Projekt. Jede Seite ist eine JSX-Funktion in `src/views/`, die Hono auf dem Server zu HTML rendert (`hono/jsx`). Der Browser bekommt fertiges HTML, eine CSS-Datei (`stil.css`) und eine kleine Skriptdatei (`app.js`).

| Datei in `src/views/` | Seiten |
|---|---|
| `layout.tsx` | Rahmen aller Seiten, Zahl `STAND` für den Cache der CSS- und JS-Datei |
| `landing.tsx` | Startseite mit Eingabe per Link oder Text und Bildern |
| `ergebnis.tsx` | Ergebnis des Gratis-Checks, „kein Ergebnis“, Hinweisseiten |
| `report.tsx` | Report als Seite und als Druckfassung, Karte zur Weitergabe an den Makler |
| `anzeige.tsx` | Angebot für 15 € und die Seite „Ihre neue Anzeige“ |
| `expose.tsx` | Musterexposé |
| `dossier.tsx` | Angebot für 300 €, Stand des Laufs, Ansicht des Prüfers mit Freigabe |
| `hausdossier.tsx` | Druckfassung des Befunds, Teil 1 des Hausdossiers |
| `konto.tsx` | Anmeldeseite, Leiste mit Konto und Abmelden |
| `makler.tsx` | Dashboard des Maklers mit seinen Kontakten |
| `postfach.tsx` | Demo-Postfach und Seiten zum Widerruf |
| `teile.tsx` | Bausteine: Score-Ring, Bereichskarte, Balkenliste, Demo-Hinweis |

Drei Regeln prägen das Frontend. Die Content-Security-Policy erlaubt nur eigene Quellen, also keine Inline-Stile und keine Inline-Skripte. Jedes Formular trägt ein Token, das an das Sitzungs-Cookie `ib_s` gebunden ist. Seiten, auf denen im Hintergrund etwas läuft, laden sich alle 3 Sekunden selbst neu.

> **Look seit Version 0.5.0:** Die ganze Treppe trägt den Look „Warm und persönlich“ (Entwurf 03 der Homepage-Entwürfe): Creme, Terrakotta, Salbei, Schriften Fraunces, Nunito Sans und Caveat, alle lokal. Die Handschrift steht nur als kurze Dachzeile über Überschriften und als Notiz an Bildern (Klasse `hand`), nie in Formularen, Zahlen, Tabellen, Knöpfen oder Fehlermeldungen. Prüfer, Makler und Postfach laufen als `art="nuechtern"` mit echten Tabellen. Neue Klassen gehören in `src/public/stil.css`, Inline-Stile sind gesperrt, und nach jeder Änderung an CSS oder JS zählt man `STAND` in `src/views/layout.tsx` hoch. Die PDFs haben eigene Stile in `druck.css`, die Schriften bettet `src/pdf/druck-css.ts` ein.

### Pakete

| Paket | Wofür |
|---|---|
| `hono`, `@hono/node-server` | Server und JSX auf dem Server |
| `node:sqlite` (eingebaut) | Datenbank, kein natives Zusatzpaket |
| `@anthropic-ai/sdk`, `zod` | Claude-API mit strukturierter Ausgabe nach Schema |
| `sharp` | Bilder prüfen und für die KI auf 1.024 px verkleinern |
| `cheerio` | Anzeigenseite von Kleinanzeigen lesen |
| `playwright` | PDF-Erzeugung und PriceHubble-Lauf |
| `pdf-lib` | Befund und PriceHubble-PDF zu einem Hausdossier zusammenführen |
| `tsx`, `typescript`, `vitest` | Start ohne Build, Typprüfung, Tests |

### Backend

Alle Teile, die nach außen greifen, bekommt die App von außen gereicht (`AppTeile` in `src/app-typen.ts`): Prüfer, Schreiber, Mailer, PDF-Erzeuger, PriceHubble-Treiber, Abrufer, Mengenbegrenzer. Die Tests setzen dort Attrappen ein.

| Baustein | Datei | Aufgabe |
|---|---|---|
| Start | `src/server.ts` | lädt `.env`, öffnet die Datenbank, legt die Demo-Konten an, wählt KI oder feste Antworten, räumt auf |
| App | `src/app.tsx` | Sicherheits-Header, Sitzung, Startseite, `POST /pruefen`, hängt die Routen an |
| Routen | `src/routen/` | `treppe.tsx` (S2 bis S5), `dossier.tsx` (S6, Prüfer), `makler.tsx` (S7), `konto.tsx` (Anmeldung) |
| Konfiguration | `src/config.ts` | liest die Umgebungsvariablen, Ziel des PriceHubble-Laufs, Demo-Zugänge |
| Datenbank, Zustände | `src/db.ts`, `src/domain/zustand.ts` | Migrationen, Demo-Konten, Geheimnis für Token, erlaubte Übergänge |
| Check | `src/vorgang/dienst.ts`, `src/vorgang/auswertung.ts` | legt den Vorgang an, lässt bewerten, prüft Belege, rechnet Score und Hebel. Einziger Ort für `setzeZustand` |
| Kontakt, Kauf | `src/vorgang/kontakt.ts`, `src/vorgang/kauf.ts` | Double-Opt-in, Einwilligung für Mails, Widerruf, simulierte Zahlung, neue Anzeige, Nachher-Score |
| Dossier | `src/vorgang/dossier.ts` | Kauf, Lauf-Sperre, Protokoll, Hand-Upload |
| Freigabe | `src/vorgang/freigabe.ts`, `src/dossier/befund.ts`, `src/dossier/druck.tsx` | Befund ohne KI-Aufruf, Hausdossier bauen, freigeben, zurückweisen, senden |
| Weitergabe | `src/vorgang/weitergabe.ts` | Einwilligung für den Makler, Leads, Widerruf |
| Konto | `src/konto/anmeldung.ts`, `src/konto/passwort.ts` | Sitzung im signierten Cookie, scrypt-Hash |
| Löschen | `src/vorgang/loeschen.ts` | löscht Vorgänge ohne bestätigte E-Mail nach 24 Stunden |
| KI | `src/ki/claude.ts`, `src/ki/attrappe.ts` | zwei Umsetzungen von `AnzeigenPruefer` und `AnzeigenSchreiber` |
| Mail | `src/mail/mailer.ts` | Schnittstelle `Mailer`, einzige Umsetzung schreibt in die Tabelle `mail` |
| PDF | `src/pdf/erzeuger.ts`, `src/pdf/zusammen.ts` | Chromium ohne JavaScript und Netz, Zusammenführen |
| PriceHubble | `src/ph/` | Feldabbildung mit Herkunft, Suchmuster, Browser-Skript, nachgebaute Seite, Zähler |

## Datenmodell

Eine SQLite-Datei unter `data/immoboost.sqlite`, 5 Migrationen in `src/db.ts`.

| Tabelle | Migration | Inhalt | Besonderheit |
|---|---|---|---|
| `einstellung` | 1 | Schlüssel und Wert | Geheimnis für Token und Cookies |
| `makler` | 1 | Kennung, Name, Firma, Login, Passwort-Hash | Demo-Konto `demo-makler` |
| `vorgang` | 1 | ID, Zustand, Makler-Kennung, Fehler, Zeitstempel | ID aus 16 Zufallsbytes, 22 Zeichen |
| `anzeige` | 1 | Quelle, Link, Rohtext, Eckdaten als JSON | Quelle ist `text`, `demo` oder `link` |
| `bild` | 1 | Nummer, Datei, kleine Fassung für die KI, Maße | Dateien unter `data/uploads/` |
| `bewertung` | 1, 2 | Score, Bereiche, Hebel, Kurzurteil, Marktband, Fragen, Bildliste | Prüfer ist `claude` oder `attrappe` |
| `ki_lauf` | 1 | Zweck, Modell, Tokens, Kosten, Dauer | je KI-Aufruf eine Zeile |
| `kontakt` | 2 | E-Mail, Hash und Ablauf des Bestätigungslinks | der Link selbst wird nie gespeichert |
| `einwilligung` | 2 | Art, Fassung, Wortlaut, erteilt am, widerrufen am | Art `report_mail` oder `makler_weitergabe` |
| `zahlung` | 2 | Stufe, Betrag, Zeitpunkt | `CHECK (simuliert = 1)` |
| `mail` | 2 | Art, Empfänger, Betreff, Text | Grundlage des Demo-Postfachs |
| `dokument` | 2 | erzeugte Inhalte als JSON | bisher nur die Art `neue_anzeige` |
| `dossier` | 3, 4 | Eingabe mit Herkunft, PriceHubble-PDF, fertiges Hausdossier | PDF vom `skript` oder von `hand` |
| `ph_lauf` | 3 | Ziel, Status, Grund, Schritte mit Screenshot | Status `laeuft`, `fertig`, `mensch_uebernimmt` |
| `pruefer` | 4 | Kennung, Name, Login, Passwort-Hash | Demo-Konto `demo-pruefer` |
| `dossier_pruefung` | 4 | Entscheidung, Grund, durch wen, wann | `freigegeben` oder `zurueckgewiesen` |
| `lead` | 4, 5 | Makler, Einwilligung, Status, Notiz, Kontakt, Kennung | `neu`, `kontaktiert`, `termin`, `kein_interesse` |

### Dateien neben der Datenbank

| Ordner in `data/` | Inhalt |
|---|---|
| `uploads/<Vorgang>/` | Bilder im Original und als kleine Fassung für die KI |
| `pdf/<Vorgang>/report.pdf` | Report-PDF, je Vorgang einmal erzeugt |
| `dossier/<Vorgang>/` | PriceHubble-PDF und nach der Freigabe das fertige `hausdossier.pdf` |
| `ph-protokolle/<Vorgang>/lauf-<Nr>/` | Screenshots je Schritt und `protokoll.json` |
| `log/immoboost.log` | eine JSON-Zeile je Ereignis, ohne E-Mail-Adressen |
| `pw-nachbau/` | Browser-Profil für Läufe gegen die nachgebaute Seite |

> **Nicht weitergeben:** Im Ordner `data/` kann ein echtes PriceHubble-PDF mit dem Kontaktblock des Konto-Inhabers liegen. Der Ordner gehört nicht ins Repo, nicht in Unterlagen und nicht ins Video.

Die Migrationen laufen beim Start, jede genau einmal. Fast alle Tabellen hängen mit `ON DELETE CASCADE` am Vorgang: Wer den Vorgang löscht, löscht alles dazu.

Der Makler arbeitet nie mit der Vorgangs-ID. Sie ist der Schlüssel des Verkäufers zu seinen Seiten. Deshalb trägt jeder Lead seit Migration 5 eine eigene Kennung, und das Dashboard zeigt nur diese.

## Zustände und Übergänge

Jeder Vorgang hat genau einen Zustand. Erlaubt sind nur die Übergänge aus der Tabelle `ERLAUBT` in `src/domain/zustand.ts`. Der einzige Weg, den Zustand zu ändern, ist `setzeZustand` in `src/vorgang/dienst.ts`. Ein unerlaubter Wechsel wirft einen Fehler. Neu mit P4 ist der Weg vom Entwurf zurück zu `mensch_uebernimmt`: Weist der Prüfer zurück, lädt ein Mensch ein neues PDF hoch oder startet den Lauf noch einmal.

| Zustand | Bedeutung | Gesetzt von | Weiter nach |
|---|---|---|---|
| `eingegeben` | Vorgang angelegt, Bewertung läuft | `starteCheck` | `geprueft`, `kein_ergebnis` |
| `kein_ergebnis` | kein verlässliches Ergebnis, Sackgasse | `starteCheck` | - |
| `geprueft` | Score und Hebel stehen | `starteCheck` | `mail_offen` |
| `mail_offen` | Bestätigungsmail ist raus | `fordereReportAn` | `bestaetigt` |
| `bestaetigt` | Adresse bestätigt, Einwilligung gespeichert | `bestaetige` | `report_fertig` |
| `report_fertig` | Report-Mail ist raus, Report sichtbar | `stelleReportZu` | `anzeige_bezahlt` |
| `anzeige_bezahlt` | 15 € simuliert gebucht | `kaufeAnzeige` | `anzeige_fertig` |
| `anzeige_fertig` | neue Anzeige gespeichert | `erzeugeAnzeige` | `dossier_bezahlt` |
| `dossier_bezahlt` | 300 € simuliert gebucht, Eingabe steht | `kaufeDossier` | `ph_laeuft` |
| `ph_laeuft` | Browser-Lauf arbeitet | `starteLauf` | `dossier_entwurf`, `mensch_uebernimmt` |
| `mensch_uebernimmt` | Lauf gescheitert oder Entwurf zurückgewiesen | Lauf, `weiseZurueck`, Aufräumen beim Start | `dossier_entwurf`, `ph_laeuft` |
| `dossier_entwurf` | PriceHubble-PDF liegt vor, wartet auf Prüfung | Lauf oder `nimmHandPdf` | `freigegeben`, `mensch_uebernimmt` |
| `freigegeben` | Prüfer hat freigegeben, fertiges PDF abgelegt | `gibFrei` | `gesendet` |
| `gesendet` | Mail mit dem Hausdossier ist raus | `sendeDossier` | - |

### Was der Zustand steuert

- **Zugang zu Seiten:** Die Routen prüfen mit `istMindestens`, ob ein Vorgang die Stufe erreicht hat. Der Report ist erst ab `report_fertig` zu sehen, das fertige Hausdossier erst ab `freigegeben`.
- **Löschen:** Vorgänge in `eingegeben`, `kein_ergebnis`, `geprueft` oder `mail_offen` löscht der Server, wenn sie 24 Stunden nicht bewegt wurden.
- **Kein Überspringen:** Jeder Kauf prüft den genauen Zustand davor. Die Tabelle `zahlung` lässt je Vorgang und Stufe nur eine Zeile zu.

## Ablauf je Stufe

Die Spezifikation zählt sieben Stufen S1 bis S7. Die Infografik fasst sie zu sechs Treppenstufen zusammen: S1 und S2 sind dort der Gratis-Check, das Musterexposé (S5) steht als Zwischenstufe vor dem Hausdossier, und die Freigabe ist eine eigene Stufe.

### S1 Landingpage und Eingabe

Die Startseite `GET /` zeigt das Versprechen und das Formular. Ein Aufruf mit `?m=<Kennung>` merkt sich den werbenden Makler im Cookie `ib_m` und speichert ihn später am Vorgang. `POST /pruefen` kennt drei Wege:

1. **Link der Beispiel-Anzeige:** lädt Text und zwei Beispielbilder aus `demo/`. Abgerufen wird nichts.
2. **Link einer eigenen Anzeige ohne Text:** ein Einzelabruf bei Kleinanzeigen, nur mit dem Häkchen „Das ist meine eigene Anzeige“, nur für Links der Form `https://www.kleinanzeigen.de/s-anzeige/…`, mit ehrlicher Kennung, ohne Cookies. Bei einer Sperre bittet die Seite um Text und Fotos (ADR 0005).
3. **Text und Bilder:** mindestens 80 und höchstens 20.000 Zeichen, höchstens 20 Bilder, JPG, PNG oder WebP, je höchstens 10 MB.

Grenzen: 5 Checks je Absender und Stunde (`CHECKS_PRO_STUNDE`), 10 Abrufe je Stunde über alle Nutzer (`ABRUFE_PRO_STUNDE`).

### S2 Gratis-Check

`starteCheck` legt Vorgang, Anzeige und Bilder an, sucht das Marktband für den Ort und ruft den Prüfer auf. Der Prüfer ist die Claude-API oder, ohne Schlüssel, die feste Demo-Antwort.

- **Ein Aufruf für alles (ADR 0006):** Die KI liefert 8 Bereiche, Eckdaten, Kurzurteil, bis zu 6 Fragen der Kaufinteressenten und eine Liste, was auf jedem Bild zu sehen ist.
- **Der Code prüft:** Jede Aussage braucht einen Beleg, also ein wörtliches Zitat aus dem Text oder eine gültige Bildnummer. Bereiche ohne gültigen Beleg fallen weg. Ohne Bilder entfällt die Bildwelt.
- **Kein halber Bericht:** Sind mehr als 2 der 8 Bereiche nicht bewertbar, endet der Vorgang in `kein_ergebnis`.
- **Score:** `rund(100 × Σ(Gewicht × Punkte) / (10 × Σ Gewicht))` über die gültigen Bereiche. Die Gewichte stehen in `konfig/gewichte.json`, zurzeit alle 1.
- **Hebel:** 2 bis 3 Bereiche, sortiert im Code: wenigste Punkte zuerst, dann geringster Aufwand, dann höheres Gewicht.

Die Ergebnisseite `GET /v/<Vorgang>` zeigt Score und Hebel mit Beleg. Die übrigen Bereiche sind sichtbar gesperrt.

### S3 Report gegen E-Mail (Versand simuliert)

1. `POST /v/<Vorgang>/email` prüft die Adresse und speichert sie mit dem Hash eines Zufallswerts (32 Bytes). Die Bestätigungsmail landet im Postfach. Zustand `mail_offen`. Höchstens drei Bestätigungsmails je Vorgang.
2. `GET /bestaetigen/<Token>` gilt 24 Stunden. Der Klick speichert die Einwilligung mit Fassung, Wortlaut und Zeitpunkt (`bestaetigt`), schickt die Report-Mail mit dem Angebot für 15 € und setzt `report_fertig`.
3. `GET /v/<Vorgang>/report` zeigt den Report, `GET /v/<Vorgang>/report.pdf` dasselbe als PDF. Der Report entsteht ohne zweiten KI-Aufruf als Rechenfunktion über die gespeicherte Bewertung (`src/report/report.ts`).
4. **Widerruf:** Der Link `/abmelden/<Vorgang>/<Signatur>` aus der Report-Mail löscht Adresse und gespeicherte Mails. Der Nachweis der Einwilligung bleibt, ohne Adresse.

### S4 Neue Anzeige für 15 € (Zahlung simuliert)

`POST /v/<Vorgang>/anzeige-kaufen` bucht die simulierte Zahlung (`anzeige_bezahlt`) und erzeugt die Anzeige:

- Ein zweiter KI-Aufruf schreibt nur aus Text: Titel, Beschreibung, Bildreihenfolge, fehlende Motive, Pflichtangaben nach § 87 GEG.
- Der Code verwirft das Ergebnis, wenn eine Zahl darin steht, die im Original fehlt, oder wenn der Titel länger als 65 Zeichen ist. Fehlende Angaben stehen als Lücke `[Bitte ergänzen: …]` im Text.
- Der Nachher-Score kommt aus derselben Prüfung auf dem neuen Text, ohne Bilder. Die Bildwelt wird von vorher übernommen.
- Scheitert das Erzeugen, bleibt der Vorgang in `anzeige_bezahlt`. `POST /v/<Vorgang>/anzeige-erzeugen` versucht es noch einmal, bezahlt ist nur einmal.

Die Seite `GET /v/<Vorgang>/anzeige` zeigt Vorher und Nachher. Zustand `anzeige_fertig`.

### S5 Musterexposé

`GET /v/<Vorgang>/expose` zeigt ein festes Muster aus `demo/musterexpose.json`, ab `report_fertig`. Mit `EXPOSE_PREIS_EUR` über 0 liegt es hinter einem simulierten Bezahlknopf (`POST /v/<Vorgang>/expose-kaufen`). Der Zustand ändert sich dabei nicht.

### S6 Hausdossier für 300 € (Zahlung simuliert)

1. `GET /v/<Vorgang>/dossier-angebot` zeigt vor dem Kauf drei Listen: „Das steht in Ihrer Anzeige“, „Das nehmen wir an“, „Das lassen wir leer“. Der Verkäufer kann Straße und Hausnummer freiwillig angeben.
2. `POST /v/<Vorgang>/dossier-kaufen` bucht die simulierte Zahlung, speichert die Eingabe mit der Herkunft jedes Feldes (`dossier_bezahlt`) und startet den Lauf im Hintergrund (`ph_laeuft`).
3. **Herkunft je Feld:** `anzeige`, `foto`, `verkaeufer`, `annahme` oder `leer`. Pflichtangaben (Objektart, Baujahr, Wohnfläche, Adresse, beim Haus die Grundstücksfläche) werden nie geraten. Fehlt eine, startet der Browser nicht und ein Mensch übernimmt.
4. **Der Lauf:** Das Skript füllt das Formular „Neues Dossier“, lädt die Fotos hoch, legt an, exportiert das PDF und speichert es unter `data/dossier/<Vorgang>/`. Jeder Schritt steht mit Screenshot im Protokoll. Danach `dossier_entwurf`.
5. **Scheitert der Lauf:** `mensch_uebernimmt` mit Grund. Der Prüfer lädt ein von Hand exportiertes PDF hoch oder startet den Lauf noch einmal. Ein hochgeladenes PDF wird sofort gelesen: Beschädigte oder verschlüsselte Dateien fallen dort auf.
6. `GET /v/<Vorgang>/dossier` zeigt dem Verkäufer den Stand und lädt sich neu, solange der Lauf arbeitet.

**Das Hausdossier als ein PDF (AK14).** Teil 1 ist der eigene Befund: Eckdaten, die drei größten Verkaufshindernisse, alle 8 Bereiche, das Marktband in € je m², die Kapitalbindung als Untergrenze, die Fragen der Kaufinteressenten, die Annahmenliste und die Grenzen. Teil 2 ist unverändert das PriceHubble-PDF. `pdf-lib` führt beide zusammen. Auf dem Deckblatt steht „Marktwertschätzung, kein Verkehrswertgutachten“. (Stand P4. Seit 0.10.0 gilt der Aufbau aus ADR 0011: Deckblatt, Teil 1 Marktwert mit Wert-Seite und Marktanalyse im eigenen Rahmen, Teil 2 Befund, Teil 3 Foto-Leitfaden, ohne Nennung von PriceHubble.)

Der Befund entsteht ohne weiteren KI-Aufruf aus dem, was schon gespeichert ist (`src/dossier/befund.ts`). Die Kapitalbindung rechnet mit 4 % pro Jahr auf den Angebotspreis (`konfig/dossier.json`).

### Freigabe (AK15)

Kein Dossier geht ohne Freigabe raus. Die Seiten unter `/pruefer` liegen hinter der Anmeldung.

1. Der Prüfer öffnet `GET /pruefer/<Vorgang>`: Eingabe mit Herkunft je Feld, Annahmenliste, alle Läufe mit Screenshots, das PriceHubble-PDF.
2. `GET /pruefer/<Vorgang>/hausdossier.pdf` zeigt die Vorschau. Sie trägt den Vermerk „Entwurf zur Prüfung“.
3. `POST /pruefer/<Vorgang>/freigeben` baut das fertige PDF, legt es ab, speichert die Entscheidung in `dossier_pruefung` und setzt `freigegeben`. Die Freigabe gilt nur für den Stand, den der Prüfer gesehen hat. Danach geht die Mail an den Verkäufer raus (`gesendet`).
4. `POST /pruefer/<Vorgang>/zurueckweisen` verlangt einen Grund mit 5 bis 500 Zeichen und setzt `mensch_uebernimmt`.
5. Scheitert nur der Versand, bleibt der Vorgang auf `freigegeben`. `POST /pruefer/<Vorgang>/senden` schickt die Mail noch einmal, bei zwei gleichzeitigen Klicks nur eine.

Der Verkäufer bekommt vor der Freigabe weder Seite noch PDF noch Mail. Danach lädt er sein Dossier unter `GET /v/<Vorgang>/hausdossier.pdf`. Das fertige Dossier trägt „Geprüft und freigegeben am …“ und nirgends das Wort „Entwurf“.

### S7 Kontakt an den Makler (AK16 bis AK18)

- **Einwilligung (AK16):** Auf der Seite des Reports und des Hausdossiers steht eine eigene Karte. Die Checkbox ist nicht vorangekreuzt, der Makler ist mit Namen genannt, Name und Telefon des Verkäufers sind freiwillig. `POST /v/<Vorgang>/weitergabe` speichert Wortlaut, Fassung und Zeitpunkt in `einwilligung` und legt den Lead an. Der Verkäufer bekommt eine Bestätigung per Mail mit dem Link zum Widerruf. Ohne Makler-Kennung am Vorgang gibt es die Karte nicht. Report und Dossier hängen nicht davon ab.
- **Dashboard (AK17):** Der Makler meldet sich an und sieht unter `GET /makler` seine Kontakte: Objekt, Score, Stufe, Kontakt, Zeitpunkt und Wortlaut der Einwilligung, Status und Notiz. `POST /makler/lead/<Kennung>` ändert Status und Notiz. Die Kennung des Maklers kommt immer aus der Sitzung, nie aus der Anfrage. Ein Makler sieht nie fremde Kontakte und nichts von Vorgängen ohne Einwilligung.
- **Widerruf (AK18):** auf der Seite des Verkäufers (`POST /v/<Vorgang>/weitergabe-widerrufen`) oder über den Link aus der Mail (`/weitergabe-widerrufen/<Vorgang>/<Signatur>`). Der Kontakt verschwindet aus dem Dashboard, Kontaktdaten und Notiz beim Lead werden gelöscht, der Nachweis der Einwilligung bleibt. Eine neue Einwilligung ist danach möglich.

Die zwei Einwilligungen sind getrennt. Wer nur die Mails widerruft, bleibt als Kontakt beim Makler. Ob das so bleiben soll, steht als offener Punkt 15 in der Spezifikation.

## Routen-Übersicht

Stand Commit `e07001f`. `<Vorgang>` ist die ID aus 22 Zeichen. Wer sie kennt, sieht den Vorgang: Für Verkäufer gibt es keine Anmeldung, die ID ist der Schlüssel.

### Verkäufer: Check und Report

| Aufruf | Zweck | Ab Zustand |
|---|---|---|
| `GET /` | Startseite, mit `?m=<Kennung>` samt Makler | - |
| `POST /pruefen` | Eingabe prüfen, Check starten | - |
| `GET /v/<Vorgang>` | Ergebnis des Gratis-Checks | `geprueft` oder `kein_ergebnis` |
| `POST /v/<Vorgang>/email` | Report anfordern, Bestätigungsmail | `geprueft` |
| `GET /bestaetigen/<Token>` | Adresse bestätigen, weiter zum Report | `mail_offen` |
| `GET /v/<Vorgang>/report` | Report als Seite | `report_fertig` |
| `GET /v/<Vorgang>/report.pdf` | Report als PDF | `report_fertig` |
| `GET` und `POST /abmelden/<Vorgang>/<Signatur>` | Widerruf der Einwilligung für Mails | jeder |
| `POST /v/<Vorgang>/weitergabe` | Einwilligung zur Weitergabe an den Makler | `report_fertig` |
| `POST /v/<Vorgang>/weitergabe-widerrufen` | Widerruf auf der eigenen Seite | `report_fertig` |
| `GET` und `POST /weitergabe-widerrufen/<Vorgang>/<Signatur>` | Widerruf über den Link aus der Mail | jeder |

### Verkäufer: Kauf-Stufen

| Aufruf | Zweck | Ab Zustand |
|---|---|---|
| `GET /v/<Vorgang>/angebot` | Angebot für 15 € | `report_fertig` |
| `POST /v/<Vorgang>/anzeige-kaufen` | Kauf simulieren, Anzeige erzeugen | `report_fertig` |
| `POST /v/<Vorgang>/anzeige-erzeugen` | neuer Versuch nach einem Fehler | `anzeige_bezahlt` |
| `GET /v/<Vorgang>/anzeige` | die neue Anzeige | `anzeige_fertig` |
| `GET /v/<Vorgang>/expose` | Musterexposé | `report_fertig` |
| `POST /v/<Vorgang>/expose-kaufen` | Musterexposé kaufen, nur mit Preis über 0 | `report_fertig` |
| `GET /v/<Vorgang>/dossier-angebot` | Angebot für 300 € mit Annahmen | `anzeige_fertig` |
| `POST /v/<Vorgang>/dossier-kaufen` | Kauf simulieren, Lauf starten | `anzeige_fertig` |
| `GET /v/<Vorgang>/dossier` | Stand des Hausdossiers | `dossier_bezahlt` |
| `GET /v/<Vorgang>/hausdossier.pdf` | das fertige Hausdossier | `freigegeben` |
| `GET /v/<Vorgang>/bild/<Nummer>` | Bild der Anzeige, kleine Fassung | - |

### Prüfer (nur mit Anmeldung)

| Aufruf | Zweck |
|---|---|
| `GET /pruefer` | Liste aller Vorgänge mit bezahltem Hausdossier |
| `GET /pruefer/<Vorgang>` | Eingabe mit Herkunft, Läufe, Schritte, Screenshots, Entscheidungen |
| `GET /pruefer/<Vorgang>/lauf/<Nr>/<Datei>` | ein Screenshot aus dem Protokoll |
| `GET /pruefer/<Vorgang>/pricehubble.pdf` | das PriceHubble-PDF zum Vorgang |
| `GET /pruefer/<Vorgang>/hausdossier.pdf` | Vorschau des Hausdossiers, vor der Freigabe als Entwurf |
| `POST /pruefer/<Vorgang>/freigeben` | freigeben und senden |
| `POST /pruefer/<Vorgang>/zurueckweisen` | mit Grund zurückweisen |
| `POST /pruefer/<Vorgang>/senden` | Mail noch einmal senden |
| `POST /pruefer/<Vorgang>/hand-upload` | von Hand exportiertes PDF hochladen, höchstens 30 MB |
| `POST /pruefer/<Vorgang>/neu-starten` | Lauf noch einmal starten |

### Makler und Anmeldung

| Aufruf | Zweck | Zugang |
|---|---|---|
| `GET /?m=<Kennung>` | Empfehlungs-Link, merkt sich den Makler für den Vorgang | offen |
| `GET /makler` | Dashboard mit den eigenen Kontakten | nur Makler |
| `POST /makler/lead/<Kennung>` | Status und Notiz eines Kontakts ändern | nur Makler |
| `GET /anmelden` | Anmeldeseite für Makler und Prüfer | offen |
| `POST /anmelden` | anmelden, weiter zum eigenen Bereich | offen |
| `POST /anmelden/ende` | abmelden | angemeldet |

### Demo und Hilfsrouten

| Aufruf | Zweck |
|---|---|
| `GET /postfach`, `GET /postfach/<Nr>` | zeigt jede Mail, die verschickt worden wäre |
| `GET /static/<Datei>` | `stil.css`, `app.js`, das Seitenzeichen, die drei Schriften unter `fonts/` und die zwei Fotos der Startseite unter `img/`. Nur diese Dateien |
| `GET /version` | Versionen und Änderungen aus `CHANGELOG.md`, neueste oben. Der Vermerk im Seitenfuß führt hierher |
| `GET /bildnachweise` | Herkunft und Lizenz der Fotos und Schriften aus `docs/bildnachweise.md` |
| `GET /muster/bild/<Datei>` | Bilder des Musterexposés |
| `/ph-nachbau/…` | nachgebaute PriceHubble-Seite: Anmeldung, Formular `/dossier/create`, Dossier-Seite, Vorschau, Export. Nur vorhanden, solange das Ziel `nachbau` ist |

> **Das Postfach ist offen:** Die Seite `/postfach` zeigt Adressen und Links ohne Anmeldung, auch Links zu Vorgängen. Das ist nur vertretbar, weil der Server allein auf 127.0.0.1 hört. Mit einem echten Versender muss das Postfach weg (ADR 0004). Auch `/ph-nachbau` listet seine Dossiers ohne Anmeldung.

## Schalter und Umgebungsvariablen

Die Datei `.env.example` wird nach `.env` kopiert. Die `.env` kommt nie ins Repo. Der Server liest sie beim Start, eine Änderung wirkt erst nach einem Neustart.

| Variable | Standard im Code | Wirkung |
|---|---|---|
| `ANTHROPIC_API_KEY` | leer | Mit Schlüssel bewertet die Claude-API. Ohne Schlüssel gibt es feste Antworten, und nur die Beispiel-Anzeige wird geprüft |
| `IMMOBOOST_MODELL` | `claude-opus-5-5` | Modell für Bewertung und neue Anzeige |
| `IMMOBOOST_PORT` | `8810` | Port des Servers. Die Links in den Mails richten sich danach |
| `CHECKS_PRO_STUNDE` | `5` | Höchstzahl Checks je Absender und Stunde. `.env.example` setzt für die Demo 50 |
| `ABRUFE_PRO_STUNDE` | `10` | Höchstzahl abgerufener Anzeigen-Links je Stunde, über alle Nutzer |
| `EXPOSE_PREIS_EUR` | `0` | Preis des Musterexposés. 0 heißt gratis |
| `PH_ZIEL` | `nachbau` | Ziel des Laufs. `echt` wirkt nur zusammen mit dem nächsten Schalter |
| `PH_VERTRAG_GEPRUEFT` | `nein` | Erklärung des Konto-Inhabers, dass sein Vertrag automatischen Zugriff nicht verbietet |
| `PH_SICHTBAR` | `nein` | Browser beim Lauf sichtbar machen. Am echten Dash ist er immer sichtbar |
| `PH_TROCKEN` | `nein` | Probelauf: Formular ausfüllen, vor „Dossier anlegen“ anhalten |
| `PH_LAEUFE_PRO_TAG` | `5` | Höchstzahl der Zugriffe auf das echte Dash in 24 Stunden, mindestens 1, höchstens 20 |
| `DEMO_MAKLER_LOGIN` | leer | Login des Demo-Maklers. Ohne Login und Passwort gibt es kein Konto |
| `DEMO_MAKLER_PASSWORT` | leer | Passwort des Demo-Maklers, mindestens 10 Zeichen |
| `DEMO_PRUEFER_LOGIN` | leer | Login des Demo-Prüfers, muss sich vom Makler-Login unterscheiden |
| `DEMO_PRUEFER_PASSWORT` | leer | Passwort des Demo-Prüfers, mindestens 10 Zeichen |

### Die zwei Schalter für das echte Dash

Das echte PriceHubble-Dash ist nur dann das Ziel, wenn **beide** Zeilen stehen: `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja`. Fehlt eine, geht jeder Lauf an die nachgebaute Seite, und die Startmeldung sagt das. Mit beiden Schaltern verschwindet die Route `/ph-nachbau`, und die Angebotsseite warnt vor dem Kauf.

> **Nur der Konto-Inhaber, nie dauerhaft:** Die beiden Schalter setzt nur der Konto-Inhaber und nur für die eine Sitzung, nie dauerhaft in der `.env`. Solange sie stehen, legt jeder Klick auf „Für 300 € kaufen“ ein Dossier im echten Dash an.

### Die Demo-Zugänge

Makler und Prüfer entstehen nur über die vier Zeilen `DEMO_…` in der `.env`. Beim Start schreibt der Server den scrypt-Hash in die Datenbank und nimmt die Klartext-Passwörter aus dem Umfeld des Prozesses. Fehlt ein Zugang, sagt es die Startmeldung und die Seite `/anmelden`. Im Repo steht kein Passwort.

### Feste Werte im Code

| Wert | Wo | Größe |
|---|---|---|
| Gültigkeit des Bestätigungslinks | `src/vorgang/kontakt.ts` | 24 Stunden |
| Bestätigungsmails je Vorgang | `src/vorgang/kontakt.ts` | höchstens 3 |
| Löschfrist ohne Bestätigung | `src/vorgang/loeschen.ts` | 24 Stunden, Aufräumen beim Start und stündlich |
| Bilder je Anzeige, Größe je Bild | `src/anzeige/bilder.ts` | 20 Bilder, 10 MB |
| Titel der neuen Anzeige | `src/domain/neue-anzeige.ts` | höchstens 65 Zeichen |
| Preise | `src/vorgang/kontakt.ts`, `src/vorgang/dossier.ts` | 15 € und 300 € |
| Wartezeit auf die Anmeldung bei PriceHubble, auf den Export | `src/config.ts` | 5 Minuten, 2 Minuten |
| Dauer einer Anmeldung | `src/konto/anmeldung.ts` | 8 Stunden |
| Fehlversuche je Login | `src/server.ts` | höchstens 5 in 15 Minuten |
| Kapitalbindung im Befund | `konfig/dossier.json` | 4 % pro Jahr |

## Das PriceHubble-Skript und seine Schutzregeln

Das Skript ist ein Playwright-Treiber (`src/ph/treiber.ts`). Alle Kennungen und Texte des Formulars stehen in einer Datei (`src/ph/selektoren.ts`). Die Bauart des echten Formulars ist am 03.12.2026 vermessen (`docs/pricehubble-formular.md`). Die Regeln stehen in ADR 0002.

### Schutzregeln

| Regel | Umsetzung |
|---|---|
| Kein Lauf ans echte Dash ohne zwei Schalter | `ladePhKonfig` in `src/config.ts` |
| Das Skript tippt nie ein Passwort | Ist niemand angemeldet, wartet es bis zu 5 Minuten auf den Menschen. Eigenes Browser-Profil `.pw-profile/`, nicht im Repo |
| Nur eigene Dossiers | Der Titel muss mit `ImmoBoost-Demo` beginnen. Vor dem Export prüft das Skript Adresse und Überschrift der Seite |
| Nie die Dossier-Liste | Geöffnet werden nur das Formular und die Seite des eigenen Dossiers |
| Keine Bilder von Anmeldeseiten | Screenshots gibt es erst, wenn das Formular sicher erkannt ist, und nie von der Export-Vorschau: Dort steht der Kontaktblock des Konto-Inhabers |
| Keine Umgehung | Bei Antwortcode 403 oder 429, einer Sicherheitsabfrage oder einer Sperre hält das Skript an |
| Kein Massenbetrieb | Ein Lauf zur selben Zeit (`phSperre`). Am echten Dash höchstens 5 Zugriffe in 24 Stunden, Läufe und Vermessungen zusammen |
| Der Zähler übersteht das Zurücksetzen | Datei `immoboost-laeufe.json` im Profil-Ordner, nicht in der Datenbank. Eine kaputte Datei zählt als voll |
| Kein Duplikat | Nach dem Schritt `anlegen_klick` startet am echten Dash kein zweiter Lauf. Weiter geht es über den Hand-Upload oder über den Export eines vorhandenen Dossiers |
| Nichts auf Verdacht | Adressvorschlag wird gelesen und nur gewählt, wenn er passt. Jedes gefüllte Feld wird zurückgelesen |
| Nie die höchste Stufe | Qualität (4 Stufen) und Zustand (3 Stufen) setzt das Skript von unten, in der Demo auf Stufe 2 als Annahme |
| Kein Lauf hängt ewig | Höchstdauer je Handgriff und für den ganzen Lauf. Läufe eines beendeten Servers gehen beim Start an einen Menschen |

### Schritte eines Laufs

| Schritt im Protokoll | Was passiert |
|---|---|
| `anmeldung` | nur wenn nötig: Das Skript wartet, bis sich der Mensch im Fenster angemeldet hat |
| `formular_offen` | das Formular „Neues Dossier“ ist erkannt |
| `adresse` | Titel, Objektart und Adresse sind gesetzt, der gewählte Vorschlag steht im Protokoll |
| `angaben` | Zahlenfelder, Auswahllisten und Beschreibung sind eingetragen |
| `sterne` | Qualität und Zustand je Raum sind gesetzt |
| `fotos` | die Fotos sind hochgeladen |
| `anlegen_klick` | direkt vor dem Klick auf „Dossier anlegen“ |
| `angelegt` | die Seite zeigt das eigene Dossier |
| `export` | Teilen, „Als PDF teilen“, Vorlage, Vorschau, Herunterladen. Das PDF ist gespeichert |
| `trockenlauf` oder `abbruch` | Ende ohne Dossier, mit Grund |

Mögliche Gründe für „Mensch übernimmt“ (`PhGrund`): `angaben_fehlen`, `tageslimit`, `browser`, `anmeldung`, `sperre`, `formular`, `adresse`, `trockenlauf`, `anlegen`, `fremdes_dossier`, `export`, `abgebrochen`, `zeit`, `doppelt`, `fehler`.

### Stand am echten Dash

Der Konto-Inhaber hat am 03.12.2026 erklärt, dass sein Vertrag den automatischen Zugriff erlaubt, und sich im Fenster des Skripts selbst angemeldet. Laut ADR 0002 hat das Skript an diesem Tag ein Dossier angelegt (Lauf 7) und in einem späteren Lauf das PDF exportiert (Lauf 9, 20 Seiten). Ein Lauf, der beides in einem Zug schafft, steht noch aus.

> **Vor dem ersten echten Dossier an einen Kunden:** Das Hausdossier gibt den Export unverändert weiter. Der Export aus dem echten Dash trägt die Kontaktangaben des Konto-Inhabers. Ob der Vertrag die Weitergabe und die gewerbliche Nutzung erlaubt, ist offen (Spezifikation, offener Punkt 11).

## Was simuliert ist

| Teil | In der Demo | Für einen echten Betrieb nötig |
|---|---|---|
| Zahlung | ein Knopf, eine Zeile in `zahlung` mit `simuliert = 1` | Zahlungsanbieter, eigene ADR |
| E-Mail | Tabelle `mail`, Seite `/postfach`, vier Arten von Mails | Versender hinter der Schnittstelle `Mailer`. Das Postfach muss dann weg |
| Ziel des PriceHubble-Laufs | nachgebaute Seite, PDF als Platzhalter ohne Marktwertschätzung | Lizenz oder API-Vertrag, der die Weitergabe von Dossiers erlaubt |
| KI ohne Schlüssel | feste, von Hand geschriebene Antworten für die Beispiel-Anzeige | `ANTHROPIC_API_KEY`. Der Lauf mit echtem Schlüssel ist noch nicht getestet |
| Konten | zwei Demo-Konten aus der `.env` | Verwaltung für Makler und Prüfer (ADR 0007) |
| Beispiel-Anzeige | erfunden: „Herr K. aus Erfurt“, zwei erzeugte Beispielbilder, als solche gekennzeichnet | - |
| Marktband | eine Zeile für Erfurt, von Hand gepflegt | Datenquelle mit Stand und Herkunft |
| Näherungsadresse | ein Eintrag für das Postleitzahlgebiet 99089 | Straße als Pflichtangabe oder Geokodierung |
| Musterexposé | ein festes Muster für alle | Entscheidung, ob gratis oder gegen Gebühr |

Jede Seite, die mit festen Antworten oder gegen den Nachbau arbeitet, sagt das in einem gelben Hinweis. Echt gerechnet werden in jedem Fall: Score, Reihenfolge der Hebel, Belegprüfung, Preisvergleich, Zahlenprüfung der neuen Anzeige, die Annahmen und der Befund im Hausdossier.

## Sicherheit und Datenschutz

| Thema | Umsetzung |
|---|---|
| Erreichbarkeit | Der Server bindet an `127.0.0.1`, nie an `0.0.0.0` |
| Header | Content-Security-Policy nur mit eigenen Quellen, keine Einbettung in fremde Seiten |
| Formulare | Token aus Geheimnis und Sitzung (HMAC), geprüft bei jedem `POST` |
| Cookies | `ib_s` (Sitzung), `ib_m` (Makler-Kennung), `ib_a` (Anmeldung), alle `HttpOnly` und `SameSite=Lax` |
| Anmeldung | Passwörter nur als scrypt-Hash, signierter Cookie für 8 Stunden, höchstens 5 Fehlversuche je Login in 15 Minuten, eine einzige Fehlermeldung |
| Rollen | `/pruefer` nur für Prüfer, `/makler` nur für Makler. Der Schutz hängt als Middleware vor allen Routen dieser Bereiche |
| Makler sieht nur Eigenes | Kennung aus der Sitzung, Leads nur mit geltender Einwilligung, nie die Vorgangs-ID |
| Bestätigungslink | 32 Zufallsbytes, in der Datenbank nur als Hash, 24 Stunden gültig |
| Einwilligung | zwei getrennte Arten, je mit Fassung, Wortlaut und Zeitpunkt, einzeln widerrufbar |
| Löschen | ohne bestätigte E-Mail nach 24 Stunden, mit Bildern, PDFs und Mails |
| Uploads | Prüfung am Inhalt, nicht am Dateinamen. Ablage unter Zufallsnamen außerhalb des Web-Ordners |
| Anzeigentext | gilt als Daten, nie als Anweisung an die KI. Ausgabe überall maskiert |
| PDF | Die Druckseite läuft im Browser ohne JavaScript und ohne Netz |
| Abruf | nur einzelne Anzeigen bei kleinanzeigen.de, geprüft vor jeder Anfrage |
| Log | keine E-Mail-Adressen. Die Seite zeigt Adressen nur verkürzt |
| Geheimnisse | nur in `.env`. Im Code und im Repo steht kein Schlüssel und kein Passwort |

Eine unabhängige Prüfung am 03.12.2026 hat fünf Schwächen in P4 gefunden, alle sind mit Test behoben: die Vorgangs-ID im Dashboard, die Anmelde-Bremse, die Bindung der Freigabe an den gesehenen Stand, doppeltes Senden und Klartext-Passwörter im Umfeld des Prozesses. Bekannt und dokumentiert bleibt: Abmelden beendet keine kopierte Sitzung (ADR 0007).

## Starten und testen

Voraussetzung ist Node.js ab Version 22.13. Entwickelt wird auf Node 24.

### Starten

| Weg | Befehl |
|---|---|
| Windows | im Ordner `immoboost` doppelt auf `start.cmd` klicken |
| andere Systeme | `npm install`, einmal `npm run einrichten`, dann `npm start` |

`start.cmd` gleicht die Pakete ab, lädt beim ersten Mal den Browser in den Ordner `.pw-browsers/` (rund 300 MB) und startet den Server. Danach im Browser `http://127.0.0.1:8810` öffnen. Für Freigabe und Dashboard braucht es vorher die vier Zeilen `DEMO_…` in der `.env`.

### Befehle

| Befehl | Wirkung |
|---|---|
| `npm start` | Server starten (`tsx src/server.ts`) |
| `npm run dev` | Server mit Neustart bei jeder Änderung am Code |
| `npm test` | alle Tests, ohne KI-Schlüssel und ohne Internet |
| `npm run typecheck` | Typen prüfen |
| `npm run einrichten` | Chromium für PDF und Lauf in den Projektordner laden |
| `npm run demo:reset` | Datenbank, Uploads, PDFs, Dossiers und Protokolle löschen. Server vorher beenden |
| `npm run demo:bilder` | Fotos der Demo als verkleinerte Kopien aus `HomePage-Mockups/assets/img` übernehmen |
| `npm run ph:vermessen` | Bauart des Formulars lesen, trägt nichts ein. Am echten Dash nur der Konto-Inhaber |
| `npm run ph:lauf` | Vorgang mit der Beispiel-Anzeige anlegen und Lauf starten, ohne Klicken. Mit `-- <Vorgang> --dossier <Link>` nur ein vorhandenes eigenes Dossier exportieren. Der Server darf dabei nicht laufen |

### Demo-Durchlauf in Kürze

1. Startseite öffnen mit `/?m=demo-makler`, damit der Makler am Vorgang hängt.
2. „Beispiel-Anzeige einsetzen“, dann „Kostenlos prüfen“: Score 48, drei Hebel.
3. E-Mail eintragen (eine erfundene genügt), im Demo-Postfach den Bestätigungslink anklicken: der Report.
4. Auf der Seite des Reports die Karte zur Weitergabe an den Makler ankreuzen und absenden.
5. „Angebot ansehen“, „Für 15 € kaufen“: Vorher 48, Nachher 63.
6. „Musterexposé ansehen“, dann „Hausdossier für 300 € ansehen“ und kaufen. Nach rund 10 Sekunden liegt es zur Prüfung bereit.
7. Unter `/anmelden` als Prüfer anmelden, Vorschau ansehen, „Freigeben und senden“.
8. Im Demo-Postfach die Mail zum Hausdossier öffnen und das PDF laden.
9. Abmelden, als Makler anmelden: Der Kontakt steht im Dashboard.

Die ausführliche Fassung und weitere Fallen stehen in der `README.md` und in der `CLAUDE.md`.

### Tests

| Art | Was sie prüfen | Dateien |
|---|---|---|
| Regeln | Score, Hebel, Belege, Zustände, Kosten, Zahlenprüfung, Feldabbildung | `score`, `hebel`, `belege`, `zustand`, `kosten`, `neue-anzeige`, `felder` |
| Abläufe | jede Route gegen eine Datenbank im Arbeitsspeicher | `app`, `treppe`, `dossier`, `report`, `abruf`, `kleinanzeigen` |
| P4 | Befund und Zusammenführen, Freigabe, Anmeldung und Rollen, Weitergabe, Dashboard, Widerruf | `hausdossier`, `konto`, `makler` |
| Echter Browser | PDFs mit Chromium (Report, Hausdossier), das Skript gegen die nachgebaute Seite | `pdf`, `hausdossier`, `ph-treiber` |

Die Browser-Tests werden übersprungen, wenn der Browser fehlt. Kein Test berührt das echte PriceHubble-Dash, die Claude-API oder Kleinanzeigen.

### Fallen

- **Port 8810 belegt:** in `.env` einen anderen `IMMOBOOST_PORT` setzen.
- **„Es ist noch kein Zugang eingerichtet“:** In der `.env` fehlen die Zeilen `DEMO_…`, oder ein Passwort hat weniger als 10 Zeichen.
- **„Das PDF ist gerade nicht verfügbar“:** Der Browser fehlt. Einmal `npm run einrichten`.
- **Hausdossier bleibt bei „wird erstellt“:** Der Browser fehlt oder ein anderer Lauf ist aktiv. Der Grund steht in der Ansicht des Prüfers.

## Was noch kommt: P5

| Was | Inhalt | Stand am 03.12.2026 |
|---|---|---|
| Demo-Durchlauf | ein E2E-Test der ganzen Treppe mit aufgezeichneten KI-Antworten und der nachgebauten Seite | offen (P5) |
| Neuer Look | die Seiten der ganzen Treppe im Look „Warm und persönlich“, Version 0.5.0 | gebaut am 03.12.2026 |
| Drehbuch und Video | Demo-Video von höchstens 5 Minuten | offen (P5) |
| Echter KI-Lauf | ein Durchlauf mit `ANTHROPIC_API_KEY`, Kosten aus `ki_lauf` ablesen | offen, braucht den Schlüssel |
| Echter PriceHubble-Lauf | Anlegen und Export in einem Zug, mit Protokoll | offen, nur mit dem Konto-Inhaber |
| Abnahme und Pull Request | AK1 bis AK21 im Durchlauf gezeigt, Pull Request offen | offen (P5) |

Die Abgabe ist am Sonntag, 13.12.2026, um 20 Uhr: ein Demo-Video von höchstens 5 Minuten und der Link zum Repo. Das sind von heute an noch 10 Tage.

### Beim Schreiben dieser Doku aufgefallen, vor dem Video zu klären

| Nr. | Fund | Vorschlag |
|---|---|---|
| A | `README.md` sagt im Abschnitt zum ersten Lauf gegen das echte Dash noch, das Skript sei dort nie gelaufen. `docs/spec.md`, `CHANGELOG.md` und ADR 0002 beschreiben die Läufe vom 03.12.2026 | den Satz in der README nachziehen |
| B | `README.md` nennt zwölf Browser-Tests, `CHANGELOG.md` nennt 14 | eine Zahl messen und in beiden Dateien angleichen |
| C | Das Platzhalter-PDF der nachgebauten Seite zeigt Umlaute und das Euro-Zeichen als Fragezeichen | vor dem Video beheben, sonst steht es im gezeigten Hausdossier |
| D | Der Lauf mit echtem `ANTHROPIC_API_KEY` und die Kostenmessung stehen aus | vor dem Video einmal fahren |
| E | `/postfach` und `/ph-nachbau` sind ohne Anmeldung offen | lokal vertretbar, vor jedem Hosting schließen |

## Offene Punkte

Die Punkte stammen aus `docs/spec.md`, Kapitel 16. Sie brauchen eine Entscheidung im Team, keinen Code. Die Punkte 11 bis 16 sind mit P4 dazugekommen.

| Nr. | Offener Punkt |
|---|---|
| 1 | Musterexposé gratis oder gegen Gebühr. Der Schalter ist da |
| 2 | Gewichte der 8 Bereiche. Bis dahin zählen alle gleich |
| 3 | Gegenleistung des Maklers für die Gratis-Leads |
| 4 | PriceHubble-Lizenz für einen echten Betrieb |
| 5 | Link-Abruf vor einem echten Betrieb mit einem Anwalt oder mit Kleinanzeigen klären |
| 6 | Aufbewahrung nach der Bestätigung: Wie lange bleiben Report, Adresse und Bilder |
| 7 | Titel-Länge bei Kleinanzeigen: Der Code prüft auf 65 Zeichen, am Portal nachmessen |
| 8 | Demo-Fotos: erledigt mit Version 0.5.0. Die Beispiel-Anzeige hat zwei erzeugte Beispielbilder, beide von außen. Sollen für das Video Innenräume dazukommen? |
| 9 | Adresse beim Hausdossier: Soll die Straße Pflicht werden |
| 10 | Qualität und Zustand: Setzt der Prüfer die Stufen, oder schätzt die KI sie aus den Fotos |
| 11 | Weitergabe des PriceHubble-PDF: Der Export trägt die Kontaktangaben des Konto-Inhabers, die Erlaubnis zur Weitergabe ist offen |
| 12 | Kapitalbindung: Der Befund rechnet mit 4 % pro Jahr. Bestätigen oder ändern |
| 13 | Kontaktdaten für den Makler: Reicht die E-Mail, oder soll das Telefon Pflicht sein |
| 14 | Aufbewahrung der Leads: Wie lange bleibt ein Kontakt ohne Widerruf sichtbar |
| 15 | Widerruf für Mails und Lead: Soll der Widerruf der Mails den Kontakt beim Makler mit löschen |
| 16 | Konten: Für mehr als die zwei Demo-Konten braucht es eine Verwaltung |
