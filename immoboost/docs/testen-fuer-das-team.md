# ImmoBoost selbst testen (für das Team)

ImmoBoost läuft auf deinem eigenen Rechner. Eine gemeinsame Adresse im Netz gibt es nicht: Der Server ist nur unter `127.0.0.1` erreichbar. Ohne KI-Schlüssel kostet kein Klick etwas, Zahlungen und E-Mails sind simuliert.

Zeitbedarf beim ersten Start: etwa 5 bis 10 Minuten, je nach Leitung (Pakete und ein Browser für die PDFs werden geladen).

## 1. Voraussetzungen

- Node.js ab Version 22.13. Prüfen mit `node -v` im Terminal. Download: https://nodejs.org (LTS-Version).
- Git und Zugriff auf das Repo `tomi-ki/Die-Building-Challenge`.

## 2. Holen

Neu klonen:

```
git clone https://github.com/tomi-ki/Die-Building-Challenge.git
```

Schon geklont: im Repo-Ordner `git checkout main`, dann `git pull`.

## 3. Zugänge anlegen (einmal)

Prüfer- und Makler-Ansicht brauchen eine Anmeldung. Die Zugänge legst du selbst fest:

1. Im Ordner `immoboost` die Datei `.env.example` kopieren und die Kopie `.env` nennen.
2. In `.env` diese vier Zeilen ausfüllen, mit eigenen Werten:
   - `DEMO_MAKLER_LOGIN=` zum Beispiel `makler`
   - `DEMO_MAKLER_PASSWORT=` mindestens 10 Zeichen
   - `DEMO_PRUEFER_LOGIN=` zum Beispiel `pruefer` (muss anders sein als der Makler-Login)
   - `DEMO_PRUEFER_PASSWORT=` mindestens 10 Zeichen
3. `ANTHROPIC_API_KEY=` leer lassen. Mit Schlüssel kostet jeder Check echtes Geld.

Die `.env` kommt nie ins Repo und wird nicht geteilt.

## 4. Starten

- **Windows:** im Ordner `immoboost` doppelt auf `start.cmd` klicken. Das Fenster offen lassen.
- **Mac und Linux:** im Ordner `immoboost` nacheinander `npm install`, `npm run einrichten`, `npm start`.

Dann im Browser öffnen:

```
http://127.0.0.1:8810/?m=demo-makler
```

Im Seitenfuß steht die Version, zum Beispiel `v0.10.5`. Beenden: Strg+C im Fenster oder Fenster schließen.

## 5. Einmal durchklicken (rund 10 Minuten)

1. „Beispiel-Anzeige einsetzen“, dann „Anzeige kostenlos prüfen“. Der Check läuft etwa 5 Sekunden.
2. Ergebnis ansehen: Score und die wichtigsten Hebel.
3. Eine erfundene E-Mail-Adresse eintragen, „Report kostenlos per E-Mail“. Im „Demo-Postfach“ die Mail öffnen und den Link bestätigen.
4. Report ansehen, auch „Report als PDF“.
5. „Angebot ansehen“, „Für 15 € kaufen“ (simuliert). Neue Anzeige mit Vorher und Nachher ansehen.
6. „Musterexposé ansehen“.
7. „Hausdossier für 300 € ansehen“, dann „Für 300 € kaufen“ (simuliert).
8. Unten „Ansicht des Prüfers (Demo)“, mit dem Prüfer-Zugang anmelden. „Zur Bildwerkstatt“, „Beispiel-Bilder der Demo laden“, Bilder annehmen, „Bilder freigeben und Lauf starten“. Der Lauf geht gegen eine nachgebaute Formularseite, nicht an PriceHubble.
9. „Vorschau des Hausdossiers öffnen“, dann „Freigeben und senden“.
10. Im Demo-Postfach die Mail „Ihr ImmoBoost-Hausdossier ist fertig“ öffnen.
11. Auf der Seite des Verkäufers der Weitergabe an den Makler zustimmen. Abmelden, als Makler anmelden, unter `/makler` den Kontakt ansehen.

Was echt gebaut ist und was simuliert, steht in der README unter „Was echt ist und was nicht“. Die ausführliche Fassung dieser Schritte steht dort unter „Demo-Durchlauf“.

**Gut zu wissen:** Die Marktanalyse im Hausdossier ist in deinem Test ein Platzhalter. Das echte Dossier entsteht nur mit dem PriceHubble-Konto von Christian und ist im Demo-Video zu sehen.

## 6. Wenn etwas hakt

| Meldung | Lösung |
|---|---|
| „Es ist noch kein Zugang eingerichtet“ | In `.env` fehlt eine der vier `DEMO_…`-Zeilen oder ein Passwort hat unter 10 Zeichen. Server neu starten. |
| Port 8810 belegt | In `.env` `IMMOBOOST_PORT=8812` setzen und die Adresse entsprechend ändern. |
| Seite lädt endlos (Windows) | Ins schwarze Fenster geklickt? Esc drücken. |
| „Zu viele Versuche“ beim Anmelden | 15 Minuten warten oder Server neu starten. |
| Alles zurücksetzen | Server beenden, dann im Ordner `immoboost` `npm run demo:reset`. |

## 7. Rückmeldung

Fehler und Ideen bitte mit Version aus dem Seitenfuß, Seite (Adresse) und einem Screenshot an Christian.
