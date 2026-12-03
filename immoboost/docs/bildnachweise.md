# Bildnachweise und Schriften

Stand 03.12.2026 (0.8.0: KI-erzeugte Bilder der Bildwerkstatt ergänzt). Diese Datei zeigt die Demo auch als Seite unter `/bildnachweise`.

## Fotos von Pixabay

Diese Fotos stammen von Pixabay und stehen unter der Pixabay-Inhaltslizenz (pixabay.com/de/service/license-summary). Die Nummer ist die Bild-Nummer bei Pixabay. Die Dateien im Projekt sind verkleinerte Kopien.

- **Klinkerhaus mit Wintergarten bei Sonne**, Startseite (`src/public/img/haus-nachher.jpg`): Pixabay 794364
- **Haus mit Solardach und Garten**, Titelbild des Musterexposés (`demo/bilder/muster-haus.jpg`): Pixabay 699978, pixabay.com/de/photos/haus-hausdach-solarzellen-699978
- **Eingang mit Vorgarten**, Musterexposé (`demo/bilder/muster-vorgarten.jpg`): Ausschnitt aus Pixabay 699978
- **Helles Wohnzimmer**, Musterexposé (`demo/bilder/muster-wohnzimmer.jpg`): Pixabay 2155376, pixabay.com/de/photos/wohnzimmer-stuhl-sofa-couch-heimat-2155376

## Erzeugte Beispielbilder

Diese Bilder sind keine echten Fotos. Sie wurden aus Pixabay 794364 mit Google Gemini (`gemini-nano-banana-2.1`) erzeugt: dasselbe Haus, derselbe Winkel, so fotografiert, wie Laien es oft tun. Sie dienen nur als Beispiel.

- **Klinkerhaus bei grauem Himmel, Mülltonne im Vordergrund**: Bild 1 der Beispiel-Anzeige (`demo/bilder/01-aussen.jpg`) und „vorher“ auf der Startseite (`src/public/img/haus-vorher.jpg`)
- **Fast dieselbe Aufnahme noch einmal**: Bild 2 der Beispiel-Anzeige (`demo/bilder/02-aussen-zweite.jpg`). Die Vorlage `haus-amateur-variante1.jpg` steht nicht eigens in den Nachweisen der Homepage-Entwürfe. Nach Dateiname und Inhalt ist sie eine zweite Fassung desselben erzeugten Bildes.

## KI-erzeugte Bilder der Bildwerkstatt

Diese acht Bilder sind **KI-erzeugt**. Sie entstanden am 03.12.2026 über Higgsfield nach `docs/bildwerkstatt.md`, alle mit dem Modell Seedream 5.5 (`seedream_5_5`, Bytedance) in 2K, und liegen verkleinert auf 1.600 px in `demo/bildwerkstatt/`. Die Demo lädt sie in der Bildwerkstatt der Beispiel-Anzeige (`demo/bildwerkstatt/bilder.json`).

- **Foto 1 der Beispiel-Anzeige, aufgewertet** (`foto-1-aufgewertet.jpg`): KI-erzeugt aus `demo/bilder/01-aussen.jpg`, das selbst ein erzeugtes Beispielbild ist. Geändert: Himmel, Licht, Mülltonne entfernt. Die Fassade wirkt wärmer als in der Vorlage. Im Dossier mit dem Vermerk „KI-aufgewertet“.
- **Sieben Beispielbilder für den Foto-Leitfaden**, frei erzeugt, ohne Vorlage: Wohnzimmer, Küche, Bad, Schlafzimmer, Garten, Terrasse, Garage (`vorlage-<motiv>.jpg`). Im Dossier mit dem Vermerk „Beispielbild, kein Foto Ihres Hauses“. Sie gehen nie in die Galerie.

**Vergleich der Modelle am 03.12.2026, an Foto 1:** Seedream 5.5 hielt Dach, Fenster, Wintergarten, Hecke und Pfähle wie in der Vorlage. Nano Banana Pro (`nano_banana_pro`, Google) machte die Hecke höher und dichter, ergänzte einen Pfahl und färbte die Dachfläche fleckig: verworfen, nicht eingelesen. Ein Vergleich an einem Foto ist kein Urteil über die Modelle. Verworfen wurden außerdem zwei erste Fassungen der Beispielbilder (Schlafzimmer mit angeschnittenem Bett, Garten mit Hund).

**Kosten der Runde:** 17 Credits für 11 Erzeugungen (1 × Nano Banana Pro zu 2 Credits, 10 × Seedream 5.5 zu 1,5 Credits). 8 Ergebnisse liegen im Repo, 3 sind verworfen.

Die Beispiel-Anzeige und das Musterexposé sind erfunden. Kein Bild zeigt ein Haus, das zum Verkauf steht.

## Herkunft im Repo

Die Vorlagen liegen unverändert in `HomePage-Mockups/assets/img/`, ihre Nachweise in `HomePage-Mockups/credits.html`. `npm run demo:bilder` erzeugt daraus die Kopien dieses Projekts.

## Schriften

Alle drei Schriften stehen unter der SIL Open Font License, Version 1.1. Sie liegen als `woff2` in `src/public/fonts/` und werden vom eigenen Server geladen, nicht von einem fremden. In den PDFs sind Fraunces und Nunito Sans eingebettet.

- **Fraunces** (Überschriften, Preise): Copyright 2018 The Fraunces Project Authors, github.com/undercasetype/Fraunces
- **Nunito Sans** (Text): Copyright 2016 The Nunito Sans Project Authors, github.com/Fonthausen/NunitoSans
- **Caveat** (Handschrift, nur als Dachzeile und Notiz an Bildern): Copyright 2014 The Caveat Project Authors, github.com/googlefonts/caveat

Die Lizenz erlaubt Nutzung, Einbettung und Weitergabe, auch gewerblich. Die Schriften dürfen nicht einzeln verkauft werden. Lizenztext: openfontlicense.org. Nachgesehen am 03.12.2026 in den Dateien `OFL.txt` der drei Projekte.
