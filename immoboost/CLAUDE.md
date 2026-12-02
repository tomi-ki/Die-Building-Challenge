# ImmoBoost: Hinweise für Claude Code

Ergänzt die `CLAUDE.md` im Repo-Wurzelordner. Hier steht nur, was für den Ordner `immoboost/` gilt.

## Befehle (im Ordner `immoboost`)

- `npm test` alle Tests · `npm run typecheck` Typen · beide müssen vor jeder Übergabe grün sein
- `npm start` Server auf `http://127.0.0.1:8810` · `npm run dev` mit Neustart bei Änderungen
- `npm run einrichten` Browser für die PDF-Erzeugung · `npm run demo:reset` Daten löschen (Server vorher beenden)

## Wo was liegt

- Was gebaut wird: `docs/spec.md` (Abnahmekriterien AK1-AK21). Warum es so gebaut ist: `docs/adr/`.
- Regeln ohne Datenbank in `src/domain/`, Abläufe in `src/vorgang/`, Seiten in `src/views/`, Aufrufe in `src/app.tsx` und `src/routen/`.
- Der Zustand eines Vorgangs ändert sich nur über `setzeZustand` in `src/vorgang/dienst.ts`.

## Regeln

- Keine Texte, Bilder oder Namen aus echten Anzeigen ins Repo. Die Beispiel-Anzeige ist erfunden.
- Sperren und Sicherheitsabfragen fremder Seiten nie umgehen. Abgerufen wird nur der eine Link der eigenen Anzeige (ADR 0005).
- Keine echte Zahlung, kein echter Mailversand, keine Zugangsdaten im Repo. Schlüssel nur in `.env`.
- Die KI liefert Text, der Code prüft: Belege, Zahlen, Score und Reihenfolgen rechnet der Code. Neue KI-Ausgaben brauchen eine Prüfung im Code und einen Test.
- E-Mail-Adressen nie ins Log schreiben.
- Der Server hört nur auf `127.0.0.1`.

## Fallen

- Nach Änderungen an `stil.css` oder `app.js` die Zahl `STAND` in `src/views/layout.tsx` hochzählen.
- Die Seiten erlauben keine Inline-Stile und keine Inline-Skripte (Content-Security-Policy). Breiten und Farben über Klassen.
- Feste Demo-Antworten in `demo/attrappe-*.json` hängen zusammen: Zitate müssen wörtlich im jeweiligen Text stehen, sonst verwirft die Belegprüfung den Bereich. Die Tests prüfen das.
- Windows: Dateien mit Rückstrichen im Inhalt nicht über Shell-Heredocs schreiben.
