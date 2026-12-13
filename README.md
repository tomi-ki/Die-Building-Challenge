# ImmoBoost - Gruppe 3, Building Challenge #5

**Wer sein Haus privat verkauft, schreibt die Anzeige meistens an einem Abend - und wundert sich dann, warum keiner anruft.** ImmoBoost prüft die Kleinanzeige: Link rein, nach rund einer Minute steht eine Punktzahl von 0 bis 100 da, dazu die zwei bis drei Stellen, an denen die Anzeige am meisten verschenkt.

![ImmoBoost auf einem Blatt: Kundentreppe und Technik-Schichten, Stand 13.12.2026 (v0.10.5)](immoboost/docs/infografik-aufbau.png)

## Die Treppe

| Stufe | Was der Verkäufer bekommt | Preis |
|---|---|---|
| 1. Gratis-Check | Punktzahl 0-100 und die wichtigsten Hebel mit Beleg aus der Anzeige | kostenlos |
| 2. Report | alle 8 Bereiche, Preis im Vergleich, Fragen der Kaufinteressenten, als Seite und PDF | gegen bestätigte E-Mail |
| 3. Neue Anzeige | neu geschriebener Titel und Text, Bildreihenfolge, Pflichtangaben, Vorher/Nachher-Punktzahl | 15 € |
| 4. Musterexposé | zeigt, wie das Dossier aussieht | kostenlos |
| 5. Hausdossier | Marktwert und Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan, Foto-Leitfaden, bis 39 Seiten | 300 € |
| 6. Prüfer-Freigabe | ein Mensch prüft Bilder und Dossier, bevor es rausgeht | inklusive |
| 7. Makler-Kontakt | nur wenn der Verkäufer ausdrücklich einwilligt, jederzeit widerrufbar | - |

Der Makler, der den Check an seine Kontakte weitergibt, bekommt nur die Leads, die das wollen.

## Drei Zahlen

- **3 echte Durchläufe** mit echten Anzeigen bis zum freigegebenen Hausdossier
- **464 automatische Tests**, alle grün (Stand v0.10.5)
- **rund 1 Minute** vom Link bis zur Punktzahl

## Ansehen ohne Installation

- 📄 **Musterexposé zum Durchklicken:** https://schneegecko.github.io/immoboost-entwurf/musterexpose/
- 🗺️ **Infografik:** [PNG](immoboost/docs/infografik-aufbau.png) · [SVG](immoboost/docs/infografik-aufbau.svg)
- 🎬 **Demo-Video (4:31, echter Durchlauf):** [immoboost/docs/immoboost-demo-video.mp4](immoboost/docs/immoboost-demo-video.mp4)

## Selbst starten

Voraussetzung: Node.js ab 22.13. Ohne KI-Schlüssel kostet kein Klick etwas, Zahlungen und E-Mails sind simuliert.

1. Repo klonen, in den Ordner `immoboost` wechseln
2. Windows: doppelt auf `start.cmd` klicken. Andere Systeme: `npm install`, `npm run einrichten`, `npm start`
3. Im Browser `http://127.0.0.1:8810/?m=demo-makler` öffnen und „Beispiel-Anzeige einsetzen“ klicken

Schritt für Schritt fürs Team: [immoboost/docs/testen-fuer-das-team.md](immoboost/docs/testen-fuer-das-team.md) · der ganze Demo-Durchlauf in 18 Schritten: [immoboost/README.md](immoboost/README.md#demo-durchlauf)

## Wo was steht

| Datei | Inhalt |
|---|---|
| [immoboost/README.md](immoboost/README.md) | Starten, Zugänge, Demo-Durchlauf, was echt ist und was nicht |
| [immoboost/docs/spec.md](immoboost/docs/spec.md) | Was genau gebaut wird |
| [immoboost/docs/aufbau-und-ablauf.md](immoboost/docs/aufbau-und-ablauf.md) | Aufbau, Datenfluss, Befehle |
| [immoboost/docs/echter-durchlauf.md](immoboost/docs/echter-durchlauf.md) | Protokoll der echten Läufe |
| [immoboost/docs/adr/](immoboost/docs/adr/) | Entscheidungen mit Begründung |
| [immoboost/CHANGELOG.md](immoboost/CHANGELOG.md) | Was sich wann geändert hat |
| [HomePage-Mockups/](HomePage-Mockups/) | 10 Entwürfe der Startseite, „Warm und persönlich“ hat gewonnen |
| [archiv/website-roentgen/](archiv/website-roentgen/) | Die erste Idee der Gruppe: Website-Röntgen, Akquise-System mit Webseiten-Check |

## Was echt ist und was nicht

Die Beispiel-Anzeige der Demo ist erfunden, kein echtes Objekt, keine echte Person. Bilder sind gekennzeichnet, Herkunft in [immoboost/docs/bildnachweise.md](immoboost/docs/bildnachweise.md). Kundenstimmen gibt es nicht. Ausnahme: Das Demo-Video zeigt einen der echten Durchläufe mit einer echten Anzeige.

## Team

Rainer, Alex, Sascha, Marlies & Christian - mit Claude Code als sechstem Teammitglied.
