# Echter Durchlauf: fremde Anzeige bis zum Hausdossier mit echtem PriceHubble

**Stand:** 03.12.2026, Version 0.6.0 · **Für:** den Konto-Inhaber des PriceHubble-Kontos · **Zweck:** ein Durchlauf nur für ihn und die Gruppe, nicht für Kunden

> **Kurz:** Server mit KI-Schlüssel und den zwei PriceHubble-Schaltern starten, Anzeige prüfen lassen, bis zum Hausdossier durchklicken, im PriceHubble-Fenster selbst anmelden, als Prüfer drei Zahlen aus dem PDF eintragen, freigeben. Scheitert das Skript, hilft immer derselbe Ausweg: Dossier im Dash von Hand als PDF exportieren und als Prüfer hochladen.

In dieser Datei stehen keine Zugangsdaten. Sie stehen nur in der `.env` und in Ihrem Kopf.

## Was dieser Durchlauf darf und was nicht

- Abgerufen wird genau ein Link, genau einmal. Antwortet Kleinanzeigen mit einer Sperre oder Sicherheitsabfrage, wird nichts umgangen: Dann Text und Fotos von Hand einfügen (Schritt 3).
- Text, Fotos und Adresse der fremden Anzeige liegen danach unter `data/`. Der Ordner kommt nie ins Repo. Nichts davon gehört in einen Commit, in den Chat, ins Video oder in einen Screenshot für andere.
- Das Hausdossier aus diesem Lauf bleibt bei Ihnen und der Gruppe. Das PriceHubble-PDF trägt den Kontaktblock des Konto-Inhabers.
- Die zwei PriceHubble-Schalter stehen nie in der `.env` und in keinem Startskript. Sie gelten nur für das eine Fenster, in dem Sie sie setzen.

## Vorher: fünf Dinge prüfen

| Was | Woran Sie es erkennen | Wenn es fehlt |
|---|---|---|
| KI-Schlüssel | In `.env` ist die Zeile `ANTHROPIC_API_KEY=` ausgefüllt, und `IMMOBOOST_KI` ist leer oder `echt`. Die Startmeldung zeigt `"ki":"claude"` und die Zeile `Achtung: Echte KI.` | Schlüssel eintragen, Server neu starten. Ohne Schlüssel oder mit `IMMOBOOST_KI=attrappe` kennt die Demo nur die Beispiel-Anzeige und meldet bei jeder anderen „kein Ergebnis“. |
| Zugänge Prüfer und Makler | In `.env` sind die vier Zeilen `DEMO_…` ausgefüllt. Die Startmeldung nennt keinen fehlenden Zugang. | Zeilen ausfüllen (README, Abschnitt Zugänge). |
| Browser für PDF und Lauf | Der Ordner `.pw-browsers\` existiert. | `npm run einrichten` |
| Zugriffe auf das Dash | Höchstens 5 in 24 Stunden. Am 03.12.2026 waren es 9 (die Grenze war für den Tag angehoben). | Warten, bis 24 Stunden um sind, oder die Grenze nur für diesen einen Start anheben (Schritt 1). |
| Die Anzeige | Link einer einzelnen Anzeige auf kleinanzeigen.de, dazu als Rückfall der kopierte Text und die Fotos als Dateien. | Vorher bereitlegen. |

**Kosten:** rund 0,33 $ für die ganze Treppe mit dem Standardmodell (Schätzung). Gemessen ist bisher ein Gratis-Check der Beispiel-Anzeige mit zwei Fotos: 0,12 $ (03.12.2026). Die echten Werte stehen danach in der Tabelle `ki_lauf` und im Log `data\log\immoboost.log`. Das Hausdossier selbst kostet keinen KI-Aufruf.

**Achtung, solange der Schlüssel in der `.env` steht:** Jeder Check und jede neue Anzeige geht an die echte KI und kostet Geld, auch mit der Beispiel-Anzeige. Für Proben ohne Kosten siehe „Demo ohne Kosten“ weiter unten.

## Schritt 1: Server für den echten Lauf starten

Rechner cube oder legion, ein **eigenes** PowerShell-Fenster im Ordner `immoboost` (Eingabezeile `PS C:\dev\die-building-challenge\immoboost>`). Läuft der Server schon woanders, dort zuerst beenden.

```powershell
$env:PH_ZIEL = "echt"
```

```powershell
$env:PH_VERTRAG_GEPRUEFT = "ja"
```

```powershell
npm start
```

**Geklappt, wenn** in der Ausgabe steht: `Achtung: Der PriceHubble-Lauf geht an das echte Dash.` und in der Startzeile `"ki":"claude"` und `"pricehubble":"echt"`.

**Gescheitert, wenn** dort `"pricehubble":"nachbau"` steht: Einer der zwei Schalter fehlt oder ist falsch geschrieben. Server beenden (Strg+C), Schalter neu setzen, neu starten.

Nur wenn die Tagesgrenze erreicht ist und Sie als Konto-Inhaber sie für heute anheben wollen, vor `npm start` zusätzlich (höchstens 20):

```powershell
$env:PH_LAEUFE_PRO_TAG = "7"
```

Nach dem Durchlauf den Server mit Strg+C beenden und **dieses Fenster schließen**. Damit sind die Schalter weg. Solange sie stehen, legt jeder Klick auf „Für 300 € kaufen“ ein Dossier im echten Dash an.

## Schritt 2 bis 9: als Verkäufer

Alles im Browser auf `http://127.0.0.1:8810`.

| Nr. | Sie klicken | Geklappt, wenn | Gescheitert, wenn … dann |
|---|---|---|---|
| 2 | `http://127.0.0.1:8810/?m=demo-makler` öffnen. Mit `?m=` gibt es später die Frage nach dem Makler. | Auf der Startseite steht der Makler, der ImmoBoost empfiehlt. | Kein Makler genannt: Adresse ohne `?m=demo-makler` geöffnet. Neu öffnen. |
| 3 | Link der Anzeige einfügen, Häkchen „Das ist meine eigene Anzeige“ setzen, „Anzeige kostenlos prüfen“. Die nächste Seite zeigt den Fortschritt: Link prüfen, Anzeige lesen, Fotos laden, Fotos aufbereiten, 8 Bereiche bewerten, Belege prüfen, Punktzahl rechnen. Der Check dauert rund 40 Sekunden bis gut eine Minute. „Abbrechen“ stoppt ihn und löscht, was dazu abgerufen wurde. | Ergebnisseite mit Score und zwei bis drei Hebeln. | Fehler am Schritt „Anzeige lesen“ („Kleinanzeigen hat den Abruf abgelehnt“ oder „nicht lesen“): nichts umgehen. „Text und Fotos selbst einfügen“ klicken, der Link steht noch im Formular. Text der Anzeige ins Textfeld kopieren, Fotos hochladen (höchstens 20), noch einmal prüfen. · Fehler an einem anderen Schritt: Grund steht dort. Meist fehlt der KI-Schlüssel oder weniger als 6 von 8 Bereichen hatten einen Beleg. |
| 4 | Unten eine E-Mail-Adresse eintragen (erfunden genügt, es wird nichts verschickt), „Report kostenlos per E-Mail“. | Hinweis „Fast geschafft“. | - |
| 5 | „Demo-Postfach“ öffnen, die Mail öffnen, Bestätigungslink klicken. | Der Report öffnet sich. | Link abgelaufen (24 Stunden): E-Mail noch einmal anfordern. |
| 6 | Unten „Angebot ansehen“, dann „Für 15 € kaufen“ (simuliert). Die nächste Seite zeigt, wie die Anzeige entsteht (schreiben, gegen das Original prüfen, neu bewerten, Punktzahl rechnen). Dauert rund eine bis zwei Minuten. | Seite „Ihre neue Anzeige“ mit Vorher und Nachher. | Fehler am Schritt „Gegen Ihr Original prüfen“ („Wir haben den neuen Text verworfen“, zum Beispiel wegen einer erfundenen Zahl) oder am Schritt „Anzeige neu schreiben“: „Anzeige noch einmal schreiben“ klicken. Bezahlt ist nur einmal. |
| 7 | „Musterexposé ansehen“, dort „Hausdossier für 300 € ansehen“. | Angebotsseite. In der Karte mit dem Kaufknopf steht in Rot **„Achtung, echter Lauf“**. | Der rote Hinweis fehlt: Der Server läuft ohne die Schalter. Nicht kaufen, zurück zu Schritt 1. |
| 8 | Die Karte unten ausfüllen (siehe „Was die Angebotsseite fragt“). | Alle Felder ohne rote Meldung. | Rote Meldung am Feld: Wert berichtigen. Gekauft ist dann noch nichts. |
| 9 | „Für 300 € kaufen“ (simuliert). Der Vorgang wartet jetzt auf die Bildwerkstatt. Das Skript startet noch nicht. | Die Seite „Wir bereiten Ihre Fotos auf“ zeigt die Schritte ohne Balken und ohne Zeitangabe. | Sofort eine Meldung zur Adresse: Straße und Hausnummer eintragen. Gekauft ist dann noch nichts. |

### Was die Angebotsseite fragt

Eine fremde Anzeige nennt oft weder Baujahr noch Flächen noch Straße. Die Seite fragt nur nach dem, was fehlt. Geraten wird nichts.

- **Baujahr, Wohnfläche, Grundstücksfläche, Objektart:** Felder erscheinen nur, wenn die Angabe in der Anzeige fehlt. Was Sie eintragen, steht im Dossier als „Ihre Angaben beim Kauf“. Bleibt ein Feld leer, startet das Skript nicht und ein Mensch übernimmt.
- **Straße und Hausnummer:** Pflicht, sobald für die Postleitzahl keine Näherung hinterlegt ist. Hinterlegt ist nur 99089. Ohne Straße lässt sich das Dossier dann nicht kaufen.
- **Die Straße einer fremden Anzeige kennen Sie meist nicht.** Zwei Wege:
  1. **Näherung hinterlegen (empfohlen):** In `demo\naeherung-adressen.json` unter `orte` einen Eintrag für die Postleitzahl ergänzen, mit einer öffentlichen Adresse im selben Gebiet (Rathaus, Schule) und einem `hinweis`, was das ist. Die Datei wird bei jedem Aufruf neu gelesen, ein Neustart ist nicht nötig. Die Straße bleibt dann freiwillig, und das Dossier weist die Adresse als **Annahme** aus. Den Eintrag danach nicht ungeprüft committen.
  2. **Eine Straße eintragen:** Dann steht sie im Dossier als Angabe des Verkäufers. Für diesen Testlauf stimmt das nicht. Nur nehmen, wenn Sie die echte Adresse kennen.
- Die Schätzung gilt immer nur für die Adresse, die im Formular steht. Die Lage bestimmt den Wert am stärksten.

## Schritt 9a: Bildwerkstatt (als Prüfer)

Neu seit 0.8.0 (ADR 0010). Erst der Abschluss der Bildwerkstatt startet das Skript.

1. Auf der Seite des Verkäufers unten „Ansicht des Prüfers (Demo)“, als Prüfer anmelden, „Zur Bildwerkstatt“.
2. Die Seite zeigt je Foto der Anzeige, ob es sich zum Aufwerten eignet, und die Motive, die fehlen.
3. **Mit KI-Bildern:** In einer Claude-Session mit Higgsfield-Anschluss sagen: „Arbeite die Bildwerkstatt für Vorgang <Kennung> nach `immoboost/docs/bildwerkstatt.md` ab.“ Die Session bucht jede Erzeugung im Buch der App und liest die Ergebnisse ein. Danach die Seite neu laden und jedes Bild annehmen oder verwerfen. **Ohne KI-Bilder:** diesen Punkt überspringen.
4. Unter „Galerie für PriceHubble“ das Titelbild wählen. Doppelte Fotos aus der Galerie nehmen.
5. „Bilder freigeben und Lauf starten“ oder „Ohne KI-Bilder fortfahren“. **Jetzt startet das Skript** und öffnet ein Browser-Fenster.

**Geklappt, wenn** die Seite des Prüfers „Lauf läuft“ zeigt und die Seite des Verkäufers auf „Ihr Hausdossier wird erstellt“ mit Balken springt.

**Titelbild, noch nie am echten Dash gelaufen:** Das Skript übergibt die Fotos seit 0.8.0 einzeln, das Titelbild zuerst. Ob das Dash dabei anhängt oder ersetzt, ist nicht gemessen. Bitte nach dem Lauf zwei Dinge ansehen und melden:

- Im Protokoll des Laufs der Schritt `fotos`. Er nennt, was eintrat und woran das Skript es erkannt hat:
  - „einzeln und in der Reihenfolge der Galerie. Das Formular hängt jede Übergabe an (erkannt an: …)“: lief wie geplant. Bitte den Teil in Klammern melden, er sagt, wie das Dash ein Foto zeigt.
  - „in einem Stück. Das Formular ersetzt die Fotos bei jeder Übergabe“: Das Dash hängt nicht an. Die Reihenfolge ist dann nicht gesichert.
  - „in einem Stück. Ob das Formular anhängt oder ersetzt, war nicht zu erkennen“: Das Skript hat keine Vorschau erkannt. Im Protokollordner liegt dann `fotos-bereich.json` mit dem Aufbau des Foto-Bereichs (nur Tags, Klassen und Namen von Attributen, keine Texte). Bitte diese Datei an DEV geben.
- Das Bildschirmfoto des Schritts `fotos`: Zeigt es jetzt den Foto-Bereich mit den Vorschauen?
- Im Dossier im Dash: Ist das erste Foto der Galerie das Titelbild? Ist ein Foto doppelt?

**Stand 04.12.2026, zweiter echter Durchlauf (Lauf 22):** Das Skript erkannte keine Vorschau („0 von 12“), wartete 60 s und übergab in einem Stück. Die Fotos kamen an, die Reihenfolge ab Foto 2 nicht. Seitdem zählt das Skript nicht mehr nur `img`, sondern auch Hintergrundbilder, Zeichenflächen, Dateinamen und wiederkehrende Bausteine, und es wartet auf das Ende der Anfragen statt auf eine feste Frist. **Am echten Dash ist das noch nicht gelaufen.** Ob das Dash anhängt oder ersetzt, ist weiter nicht gemessen.

Hängt der Lauf am Schritt Fotos oder kommen Fotos doppelt an: Server beenden und mit `set PH_FOTOS=zusammen` neu starten. Dann gilt die frühere Übergabe in einem Stück.

## Schritt 10: im PriceHubble-Fenster anmelden

Das Skript öffnet ein eigenes Browser-Fenster mit eigenem Profil (`.pw-profile\`). Eine Anmeldung in Ihrem normalen Browser gilt dort nicht.

- **Zeigt das Fenster die Anmeldung von PriceHubble:** selbst anmelden. Das Skript wartet bis zu 5 Minuten. Es tippt nie ein Passwort und fotografiert keine Anmeldeseite.
- **Zeigt es gleich das Formular „Neues Dossier“:** nichts tun, zusehen. Die Anmeldung vom letzten Mal gilt noch.
- **Nichts anklicken, solange das Skript arbeitet.** Ein Umfrage-Fenster von PriceHubble darf stehen bleiben.

Das Skript füllt das Formular, lädt die Fotos hoch, klickt „Dossier anlegen“, wartet auf den Export und speichert das PDF. Das dauert zwei bis fünf Minuten. Die Seite des Verkäufers zeigt dabei jeden Schritt mit Balken. „Abbrechen“ gibt es dort nur, solange das Dossier noch nicht angelegt ist: Danach bliebe im Dash ein halbes Dossier zurück. Es legt ein Dossier mit dem Titel `ImmoBoost-Demo <Anfang der Vorgangsnummer>` an und fasst kein anderes an.

**Geklappt, wenn** die Seite des Verkäufers auf „Ihr Hausdossier liegt zur Prüfung bei uns“ springt.

**Gescheitert, wenn** dort „Ein Mensch aus unserem Team übernimmt“ steht. Weiter mit „Wenn das Skript scheitert“.

Stand 03.12.2026: Anlegen und Export sind am echten Dash je einmal gelungen, aber in zwei Läufen. Ein Lauf, der beides in einem Zug schafft, steht noch aus. Rechnen Sie damit, dass der Export beim ersten Mal von Hand nötig ist.

## Schritt 11 bis 14: als Prüfer

| Nr. | Sie klicken | Geklappt, wenn | Gescheitert, wenn … dann |
|---|---|---|---|
| 11 | Auf der Seite des Verkäufers unten „Ansicht des Prüfers (Demo)“, als Prüfer anmelden. | Seite mit der Karte „Freigabe“, darunter Eingabe, Herkunft je Feld und das Protokoll des Laufs mit Bildschirmfotos. | „Zu viele Versuche“: eine Viertelstunde warten oder Server neu starten. |
| 12 | In der Karte „PriceHubble-PDF“ auf „PDF öffnen“. Dort Marktwert, untere und obere Grenze ablesen. | Das PDF zeigt die Schätzung für die Adresse aus dem Formular. | Kein PDF: Das Skript ist gescheitert, siehe unten. · Falsche Adresse oder falsche Fläche im PDF: zurückweisen (Grund angeben), Dossier im Dash berichtigen, von Hand exportieren und hochladen. |
| 13 | In der Karte „Freigabe“ unter „Werte aus dem PriceHubble-PDF“ die drei Zahlen in ganzen Euro eintragen, „Werte speichern“. | Grüner Hinweis „Eingetragen am …“ mit den drei Werten. | Rote Meldung zur Reihenfolge: Es muss gelten untere Grenze ≤ Marktwert ≤ obere Grenze. · Warnung „weicht um mehr als 50 % ab“: Tippfehler prüfen. Die Warnung sperrt nichts. |
| 14 | „Vorschau des Hausdossiers öffnen“ und ganz lesen: Deckblatt, Preisempfehlung (Formel mit Ihren drei Zahlen), Unterlagen-Checkliste, Vermarktungsplan, Annahmen, Teil 2. Dann „Freigeben und senden“. | Die Karte zeigt „Freigegeben am … Gesendet am …“. | Knopf grau: Die drei Werte fehlen noch. · Meldung „hat sich geändert“: Seite neu laden, Vorschau noch einmal prüfen. · In der Preisempfehlung steht „Es fehlt: der Marktwert“: Schritt 13 nachholen. |

**Aufbau seit 0.10.0:** Seite 1 ist unser Deckblatt mit Titelbild und der Karte mit Marktwert und Spanne. Teil 1 beginnt auf Seite 2 mit der Wert-Seite (Marktwert, Preisempfehlung, Marktband), dahinter stehen die Seiten des PriceHubble-Reports ab dessen Seite 2 als Marktanalyse: beschnitten, im Rahmen von ImmoBoost, ohne dessen Fußzeile. Danach unsere Einschätzung (Teil 2) und der Foto-Leitfaden (Teil 3). Im Dossier steht der Name PriceHubble nicht. Beim Durchblättern der Vorschau prüfen: Fehlt auf einer Seite der Marktanalyse Inhalt am Rand, oder steht noch ein Rest der Fußzeile? Dann hat sich der Aufbau des Exports geändert.

**Neu, Pflicht vor der Freigabe: die letzte Seite des PriceHubble-Reports.** Im Export vom 03.12.2026 ist das Seite 20, die Seite „Preisstrategie“ mit Mindest- und Maximalpreis und dem Block „Ihr Ansprechpartner“ (Name, Telefon, E-Mail des Konto-Inhabers). In der Karte „Freigabe“ steht dazu eine Frage:

1. In der Karte „PriceHubble-PDF“ auf „PDF öffnen“ und zur letzten Seite gehen.
2. Steht dort der Ansprechpartner: „Letzte Seite entfernen“ wählen, „Entscheidung speichern“. Damit fällt auch die Preisstrategie von PriceHubble weg, die Preisempfehlung steht in Teil 2.
3. Steht dort kein Ansprechpartner: „Letzte Seite behalten“.
4. Steht ein Ansprechpartner auf einer anderen Seite als der ersten oder der letzten: nicht freigeben, sondern zurückweisen und melden. Der Code erkennt das nicht, er zählt nur Seiten.
5. Danach die Vorschau noch einmal öffnen und Teil 1 bis zur letzten Seite durchblättern.

Ohne diese Entscheidung bleibt „Freigeben und senden“ gesperrt.

Der Verkäufer bekommt das Dossier erst jetzt: im Demo-Postfach die Mail „Ihr ImmoBoost-Hausdossier ist fertig“, auf seiner Seite `/v/<Vorgang>/dossier` der Knopf „Hausdossier als PDF öffnen“.

## Schritt 15 bis 17: Makler

| Nr. | Sie klicken | Geklappt, wenn |
|---|---|---|
| 15 | Als Verkäufer auf `/v/<Vorgang>/dossier` unten die Karte „Kontakt an Maria Beispiel?“: Häkchen setzen, „Einwilligung speichern“. | Im Postfach liegt die Bestätigung mit dem Link zum Widerruf. Fehlt die Karte, wurde in Schritt 2 ohne `?m=demo-makler` begonnen. |
| 16 | Als Prüfer abmelden, als Makler anmelden, `/makler` öffnen. | Der Kontakt steht dort mit Objekt, Score, Stufe und Wortlaut der Einwilligung. |
| 17 | Als Verkäufer „Einwilligung widerrufen“. | Der Kontakt ist im Dashboard weg. |

## Wenn das Skript scheitert

Auf der Seite des Prüfers steht bei jedem Lauf der Grund, mit Bildschirmfotos der Schritte. In jedem Fall gilt: **Der Ausweg ist der Hand-Upload.**

| Grund auf der Seite | Was es heißt | Was Sie tun |
|---|---|---|
| Pflichtangaben fehlen | Baujahr, Fläche oder Objektart fehlten auch nach Ihren Angaben. Der Browser ist nicht gestartet. | Dossier im Dash von Hand anlegen, exportieren, hochladen. |
| Höchstzahl der Läufe für heute | Mehr als 5 Zugriffe in 24 Stunden. | Warten, von Hand exportieren, oder als Konto-Inhaber die Grenze für einen Start anheben (Schritt 1). |
| Niemand hat sich rechtzeitig angemeldet | 5 Minuten ohne Anmeldung im Fenster. | „Lauf noch einmal starten“, dann zügig anmelden. |
| Sicherheitsabfrage oder Sperre | PriceHubble zeigt eine Prüfung. Das Skript umgeht sie nicht. | Nichts erzwingen. Später von Hand im eigenen Browser exportieren. |
| PriceHubble nimmt die Adresse nicht an | Kein Vorschlag passt zu Straße, Hausnummer und Postleitzahl. | Adresse prüfen. Dossier von Hand anlegen. |
| Formular ließ sich nicht ausfüllen, Dossier nicht angelegt | Vor dem Klick auf „Dossier anlegen“ gescheitert. Im Dash liegt nichts. | „Lauf noch einmal starten“ ist erlaubt. |
| Export gescheitert, oder der Knopf „Lauf starten“ meldet „würde ein zweites Dossier anlegen“ | Das Dossier liegt schon im Dash. Ein zweiter Lauf wäre ein Duplikat, das Skript startet ihn nicht. | Auf der Seite des Prüfers „Nur das PDF neu holen“ (seit 0.10.4). Oder von Hand exportieren und hochladen. |
| Browser startet nicht | Chromium fehlt im Projektordner. | `npm run einrichten`, dann neu starten. |
| Seite lädt endlos, keine Seite antwortet mehr (bis Version 0.6.0) | Ins schwarze Fenster geklickt? Windows schaltet dann in den Markier-Modus, im Fenstertitel steht „Auswählen“. Jede Ausgabe ins Fenster blockiert, der Server steht. | Im schwarzen Fenster Esc drücken. Seit 0.7.0 schreibt der Server nach dem Start nichts mehr ins Fenster und bleibt deshalb nicht mehr stehen. Was er tut, steht im Log: `data/log/immoboost.log`. |

### Hand-Upload als Prüfer

1. Im eigenen Browser bei PriceHubble anmelden, das Dossier `ImmoBoost-Demo …` öffnen (oder von Hand anlegen, mit den Werten aus der Tabelle „Eingabe für PriceHubble“ auf der Seite des Prüfers).
2. „Teilen“, „Als PDF teilen“, Vorlage bestätigen, „Herunterladen“.
3. Auf der Seite des Prüfers in der Karte „PriceHubble-PDF“ die Datei wählen, „PDF hochladen“ (höchstens 30 MB).
4. Weiter mit Schritt 12. Die drei Werte müssen nach jedem neuen PDF neu eingetragen werden: Alte Werte verfallen.

### Nur den Export nachholen

Liegt das Dossier schon im Dash und nur der Export fehlt, steht auf der Seite des Prüfers in der Karte „PriceHubble-PDF“ der Knopf **„Nur das PDF neu holen“** (seit 0.10.4). Er öffnet genau das Dossier des früheren Laufs und holt das PDF. Angelegt wird nichts. Der Knopf erscheint nur, wenn der Server gerade an dasselbe Ziel geht wie der frühere Lauf, also mit den zwei Schaltern für das echte Dash. Auch dieser Zugriff zählt zur Grenze je 24 Stunden.

Ohne laufenden Server geht dasselbe mit dem Skript. Server vorher beenden, dieselben zwei Schalter im selben Fenster, dann (Vorgangsnummer und Link stehen auf der Seite des Prüfers):

```powershell
npm run ph:lauf -- <Vorgang> --dossier <Link des Dossiers im Dash>
```

Danach den Server wieder starten und bei Schritt 11 weitermachen.

## Demo ohne Kosten, auch mit Schlüssel in der `.env`

Der Schalter `IMMOBOOST_KI=attrappe` erzwingt die festen Demo-Antworten für die Beispiel-Anzeige. Dann geht kein KI-Aufruf raus, und die Beispiel-Anzeige zeigt immer dieselben Werte (Score 48, nachher 63). Das ist der Weg für Proben und für das Demo-Video. Der Schalter wird nur je Start gesetzt, nicht in der `.env`: eigenes PowerShell-Fenster im Ordner `immoboost`, ohne die zwei PriceHubble-Schalter.

```powershell
$env:IMMOBOOST_KI = "attrappe"
```

```powershell
npm start
```

**Geklappt, wenn** in der Startzeile `"ki":"attrappe"` steht und darunter `Hinweis: IMMOBOOST_KI=attrappe.` Erst dann klicken. Steht dort `"ki":"claude"`, kostet jeder Klick. Ein Tippfehler im Wert bricht den Start mit einer Meldung ab, statt still die echte KI zu nehmen. Fenster danach schließen, dann ist der Schalter weg.

## Danach

- Server mit Strg+C beenden, das PowerShell-Fenster schließen. Damit sind die Schalter weg.
- Kosten ablesen: in `data\log\immoboost.log` die Zeilen `ki_lauf` (Felder `kosten_usd`, Tokens). Bitte die Summe an DEV melden, dann wird aus der Schätzung in der Spezifikation eine Messung.
- Das Dossier im Dash bleibt dort liegen. Löschen entscheidet der Konto-Inhaber, das Skript löscht nie.
- Die Daten des Laufs liegen unter `data\` (Datenbank, Fotos, PDFs, Protokolle). `npm run demo:reset` löscht **alles** dort, auch frühere Läufe. Nur ausführen, wenn nichts davon mehr gebraucht wird, und nur bei beendetem Server.
- Was aufgefallen ist (falsch erkannte Eckdaten, unpassende Zielgruppe, fehlende Unterlage trotz Nennung), bitte mit der Vorgangsnummer notieren. Checkliste und Vermarktungsplan arbeiten mit festen Wortlisten und lassen sich nachschärfen.
