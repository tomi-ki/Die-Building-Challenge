# ImmoBoost - 10 Homepage-Mockups

Stand: 2026-12-02 · alle 10 Entwürfe fertig und geprüft, im Repo unter `HomePage-Mockups/`

## Worum es geht

Das Team hat am 01.12.2026 entschieden, ImmoBoost zu bauen: Ein Privatverkäufer fügt den Link seiner Kleinanzeige ein und gibt seine E-Mail-Adresse an. Nach der Bestätigung (Double-Opt-in) bekommt er einen Teil der verbesserten Anzeige gratis per Mail. Die komplette Anzeige kostet 15 €.

Die 10 Mockups zeigen die fertige Homepage in 10 klar unterschiedlichen Stilen. Das Team wählt daraus einen Favoriten. Der gemeinsame Text steht in [immoboost-homepage-text.md](immoboost-homepage-text.md).

## Öffnen

`HomePage-Mockups/index.html` per Doppelklick öffnen. Die Übersicht zeigt alle 10 Entwürfe mit Vorschaubild. Ohne Internet, ohne Installation.

| Datei | Stil | Schriften | Besonderheit |
|---|---|---|---|
| `entwurf-01-klassisch.html` | Marineblau und Gold | Newsreader + Source Sans 3 | Vorher/Nachher-Anzeigen nebeneinander, Score-Balken laufen beim Hineinscrollen |
| `entwurf-02-modern.html` | Warmes Weiß, Schwarz, Grün | Outfit + Work Sans | Vergleichsregler über dem Hausfoto, Kacheln (Bento) |
| `entwurf-03-warm.html` | Terrakotta, persönlich | Fraunces + Nunito Sans + Caveat | Polaroid-Fotos, Sprechblasen „Kennen Sie diese Gedanken?“ |
| `entwurf-04-analyse.html` | Analyse-Werkzeug | Fira Sans + Fira Code | Scan-Animation mit Markierungen, 6 Prüfpunkte, Protokoll |
| `entwurf-05-magazin.html` | Zeitschrift, Rot #A61B1B | Libre Bodoni + Public Sans | Redaktionelles Layout mit großer Überschrift |
| `entwurf-06-minimal.html` | Minimal | Inter | Hero als Suchleiste, Vergleichsregler |
| `entwurf-07-vergleich.html` | Zahlen und Vergleich | Barlow + Barlow Condensed | Große Scores, Balken, Vergleichstabelle, Regler |
| `entwurf-08-geschichte.html` | Erzählung | Lora + Nunito | 4 Kapitel einer Beispielfamilie |
| `entwurf-09-regional.html` | Regional, Weinrot und Rebgrün | Alegreya + Alegreya Sans | Pfalz-Weinberge im Hero, „Alexander Gasser und Team“, Edenkoben |
| `entwurf-10-premium.html` | Schwarz, Elfenbein, Gold | Cinzel + Jost | Haus groß im Hero, Vergleichsregler |
| `entwurf-01-klassisch-original.html` | Erste Fassung von Entwurf 1 | | nur zum Vergleich |
| `entwurf-01-skill-versuch.html` | Versuch mit der taste-skill | | **verworfen**, kann gelöscht werden |

- Das Formular ist eine **Demo**: „Beispiel-Link einsetzen“ klicken, dann absenden. Es öffnet sich ein Beispiel-Postfach mit drei Mails (Bestätigung, Gratis-Ergebnis, vollständige Anzeige). Geprüft, gespeichert oder gesendet wird nichts.
- Fehlerfall zum Zeigen: einen Link von einem anderen Portal eintragen.
- Screenshots: `HomePage-Mockups/screenshots/entwurf-NN-desktop.png` (1440 px breit) und `-handy.png` (390 px).

## Regel: Das „Nachher“ bleibt unscharf

Auf jeder Seite und im Demo-Postfach sind der verbesserte Titel, die Tipps und der neue Anzeigentext **verschwommen** (Klasse `.peek` bzw. `.ib-veil`). Sichtbar bleiben nur die Scores (28 → 86). Grund: Besucher sollen am Beispiel nicht ablesen können, was sie selbst besser machen müssen. Der Inhalt kommt erst mit dem Gratis-Check bzw. für 15 €. Neue Entwürfe halten sich daran.

## Die Vorher/Nachher-Fotos

- **Nachher** (`assets/img/haus-profi.jpg`): typisch deutsches Einfamilienhaus mit Klinker, Ziegeldach, Rollläden und Wintergarten. Pixabay 794364.
- **Vorher** (`assets/img/haus-amateur.jpg`): dasselbe Foto, mit Gemini `gemini-nano-banana-2.1` direkt über die Google-API so umgerechnet, wie Laien fotografieren: grauer Himmel, Rollläden halb unten, Mülltonne im Bild. Variante 1 liegt als `haus-amateur-variante1.jpg` daneben.
- Alle 10 Entwürfe nutzen **dieses eine Paar**. Das Gemini-Guthaben ist aufgebraucht (Stand 02.12.2026: 0,39 €), weitere Paare gibt es nur nach Aufladen.
- **Ehrlichkeit:** ImmoBoost schreibt Text und gibt Foto-Tipps. Es bearbeitet keine Fotos. Deshalb steht auf den Seiten: „Foto nach unseren Foto-Tipps neu aufgenommen“.
- Alle Fotos mit Nummer: `HomePage-Mockups/credits.html`.

## Wie die Entwürfe entstanden sind

- **ui-ux-pro-max:** Design-System und Schriftpaar je Entwurf. Cinzel (nur Großbuchstaben) steht bewusst nur im Premium-Entwurf 10 und nur in Überschriften; Fließtext ist überall gut lesbar.
- **emil design-eng:** Knöpfe geben beim Drücken nach, Hover nur bei echter Maus, eigene Ease-out-Kurve, Vergleichsregler per `clip-path`.
- **motion-design:** Typ „Corporate“: kurze Übergänge (160 bis 420 ms), dezentes Einblenden mit Versatz unter 500 ms, alles aus bei „Bewegung reduzieren“.
- **Nicht verwendet:** taste-skill. Ihre Regel „ein Abschnitt pro Bildschirm“ erzeugt große Lücken, und sie lost Farben aus statt sie passend zu wählen.

## Gemeinsame Bausteine

| Datei | Inhalt |
|---|---|
| `assets/ib-base.css` | Grundgerüst für Entwurf 3 bis 10: Knöpfe, Formular, Unschärfe (`.peek`), Vergleichsregler, FAQ, Fußzeile |
| `assets/demo.js` | Demo-Ablauf für alle Entwürfe (Formular prüfen, Beispiel-Postfach, Unschärfe in Mail 2 und 3) |
| `assets/motion-ib.js` | Einblenden beim Scrollen. Sicherheitsnetz per Zeitgeber, damit auch in Tabs im Hintergrund nichts versteckt bleibt |
| `assets/cmp.js` | Vergleichsregler (Maus, Finger, Pfeiltasten), Score wandert mit |
| `assets/fonts/` | Schriften lokal (Open Font License), nichts lädt von Google: Wer Google Fonts direkt einbindet, schickt die IP-Adresse jedes Besuchers an Google (LG München, 2022) |
| `assets/img/` | Fotos von Pixabay und das Gemini-Vorher-Foto |

**Cache-Bust:** Wer eine gemeinsame Datei ändert, erhöht die `?v=`-Nummer in allen Entwürfen (aktuell `motion-ib.js?v=3`, `demo.js?v=7`, `ib-base.css?v=1`, `cmp.js?v=1`).

## Geprüft (02.12.2026)

Alle 10 Entwürfe bei 1440 px und 390 px: kein waagerechter Überlauf, alle Schriften geladen, kein Element bleibt unsichtbar, keine JavaScript-Fehler, Demo zeigt Fehlerfall und alle 3 Mails.

## Aufräumen (nur nach Absprache)

Altlasten des verworfenen Skill-Versuchs: `assets/system.css`, `assets/system.js`, `assets/ui/`, `assets/motion/`, `assets/backgrounds/`, `assets/effects/`, `assets/layout/`, `assets/moments/`, `assets/icons/`, `.taste-skill/`, `entwurf-01-skill-versuch.html`. Ungenutzt: `assets/img/schluessel.jpg`. `favicon.svg` bleibt.

## Entscheidungen, die man nicht sieht

- **Kein Kleinanzeigen-Logo**, nur der Name als Text und der Satz „ImmoBoost ist ein unabhängiger Dienst und gehört nicht zu Kleinanzeigen.“
- **Keine erfundenen Fakten:** Fehlende Angaben stehen als „[ergänzen]“ in der Beispielanzeige.
- **Kundenstimmen nur als Platzhalter**, sichtbar mit „Beispiel“ markiert.
- **Rechtliches als Platzhalter:** Impressum, Datenschutz, AGB, Widerrufsbelehrung, Preis „inkl. MwSt.“.

## Noch offen im Team

- Welcher Entwurf weiterverfolgt wird
- Lieferzeit, Zahlungsarten, Rechtstexte
- Pilot mit ersten Verkäufern, danach echte Stimmen und Zahlen
