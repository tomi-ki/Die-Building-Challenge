# ADR 0001: Stack für ImmoBoost

**Stand:** 02.12.2026 · **Status:** vorgeschlagen

## Kontext

Bis zum 13.12.2026 muss eine lokale Demo der ganzen Treppe laufen. Fünf Leute mit unterschiedlicher Erfahrung sollen sie mit einem Befehl starten können. Die Demo braucht einen Server, eine kleine Datenbank, PDF-Erzeugung und ein Browser-Skript für PriceHubble.

## Optionen

| Option | Dafür | Dagegen |
|---|---|---|
| A: Node.js + TypeScript, Hono, serverseitiges HTML, `node:sqlite` | ein Prozess, kein Build-Schritt, Playwright und `pdf-lib` in derselben Sprache | Oberfläche weniger dynamisch |
| B: wie A, dazu React + Vite | reichere Oberfläche | zweiter Prozess, Build-Schritt, mehr Fehlerquellen beim Start |
| C: Python + FastAPI | gute PDF- und Bildbibliotheken | zweite Sprache neben Playwright-Skripten, venv-Pflege im Team |

## Entscheidung

Option A.

- **Laufzeit:** Node.js ab 22.13 (entwickelt auf 24.20), gestartet über `tsx`, ohne Build-Schritt.
- **Server:** Hono mit `hono/jsx` für serverseitiges HTML, eine CSS-Datei, wenig eigenes JavaScript im Browser.
- **Datenbank:** SQLite über das eingebaute `node:sqlite`. Kein natives Zusatzpaket, das auf einem Team-Rechner beim Installieren scheitern kann. Probe auf Node 24.20 am 02.12.2026 bestanden.
- **PDF:** Playwright `page.pdf()` aus denselben HTML-Vorlagen, Zusammenführen mit `pdf-lib`.
- **Bilder:** `sharp` zum Verkleinern vor dem Senden an die KI.
- **KI:** offizielles Paket `@anthropic-ai/sdk`, Modell `claude-opus-5-5` als Standard, strukturierte Ausgabe mit Schema. Die genaue Aufrufform (strukturierte Ausgabe, Cache, Rückfall bei Ablehnung) wird in P1 gegen die aktuelle SDK-Doku geprüft.
- **Tests:** Vitest für Unit und Integration, Playwright für den E2E-Durchlauf.
- **Port:** `127.0.0.1:8810`.

## Folgen

- Wer Node unter 22.13 hat, muss aktualisieren. Die README sagt das im ersten Absatz.
- Die Oberfläche bleibt schlicht. Für das Video reicht das.
- Ein späterer Umzug auf einen öffentlichen Server ist möglich, braucht aber eine eigene ADR (Anmeldung, Datenbank, E-Mail).
