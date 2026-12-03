# ImmoBoost: Hinweise für Claude Code

Ergänzt die `CLAUDE.md` im Repo-Wurzelordner. Hier steht nur, was für den Ordner `immoboost/` gilt.

## Befehle (im Ordner `immoboost`)

- `npm test` alle Tests · `npm run typecheck` Typen · beide müssen vor jeder Übergabe grün sein
- `npm start` Server auf `http://127.0.0.1:8810` · `npm run dev` mit Neustart bei Änderungen
- `npm run einrichten` Browser für PDF und PriceHubble-Lauf · `npm run demo:reset` Daten löschen (Server vorher beenden)
- `npm run ph:vermessen` liest die Bauart des PriceHubble-Formulars. Gegen das echte Dash nur der Konto-Inhaber, nie Claude allein.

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
- PriceHubble (ADR 0002): Der Lauf geht an die nachgebaute Seite, solange nicht beide Schalter `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja` stehen. Diese Schalter setzt nur der Konto-Inhaber. Kein Test und kein Lauf von Claude geht an das echte Dash. Das Skript tippt nie ein Passwort, öffnet nie die Dossier-Liste und fasst nur Dossiers mit dem Titel `ImmoBoost-Demo …` an.
- Im Hausdossier wird nichts ohne Marke ergänzt: Jede Annahme braucht einen Grund, Pflichtangaben werden nie geraten.

## Fallen

- Nach Änderungen an `stil.css` oder `app.js` die Zahl `STAND` in `src/views/layout.tsx` hochzählen.
- Die Seiten erlauben keine Inline-Stile und keine Inline-Skripte (Content-Security-Policy). Breiten und Farben über Klassen.
- Feste Demo-Antworten in `demo/attrappe-*.json` hängen zusammen: Zitate müssen wörtlich im jeweiligen Text stehen, sonst verwirft die Belegprüfung den Bereich. Die Tests prüfen das.
- Windows: Dateien mit Rückstrichen im Inhalt nicht über Shell-Heredocs schreiben.
- Alle Texte und Suchmuster des PriceHubble-Formulars stehen in `src/ph/selektoren.ts`. Ändert sich das Formular, nur dort anpassen und die nachgebaute Seite (`src/ph/nachbau.tsx`) nachziehen.
- Playwright mit `tsx`: an `evaluate` keine Funktion übergeben, sondern einen Text. `tsx` hängt an Funktionen einen Helfer, den es im Browser nicht gibt.
- Die Tests in `test/ph-treiber.test.ts` starten einen echten Browser und dauern rund 30 Sekunden.
- Die Browser von Playwright liegen im Projektordner `.pw-browsers/` (`src/pw-pfad.ts`, muss vor `playwright` geladen sein). Aus der Claude-App heraus ist der Benutzerordner umgeleitet, der sichtbare Chromium startet von dort nicht.
- Die Bauart des echten Formulars steht in `docs/pricehubble-formular.md`. Die nachgebaute Seite muss dieselben Kennungen tragen.
