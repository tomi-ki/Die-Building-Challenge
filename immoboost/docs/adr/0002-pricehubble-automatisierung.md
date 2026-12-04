# ADR 0002: PriceHubble-Dossier per Browser-Skript

**Stand:** 03.12.2026 · **Status:** gebaut und gegen eine nachgebaute Seite getestet. Vertrag laut Konto-Inhaber geprüft (03.12.2026), der erste echte Lauf steht aus (Nachträge am Ende)

## Kontext

Das Hausdossier (300 €) soll ein PriceHubble-Dossier enthalten. Der Auftrag lautet: ein Browser-Skript legt das Dossier im Dash `dash.pricehubble.com` mit dem Konto eines Teammitglieds an und lädt das PDF herunter. Vor dem Bau waren die Nutzungsbedingungen zu prüfen. Bei einem ausdrücklichen Verbot automatischen Zugriffs wird nicht gebaut.

## Prüfung der Bedingungen (02.12.2026)

| Quelle | Geltung | Befund |
|---|---|---|
| „Nutzungsbedingungen“ auf `pricehubble.com/de/privacy/terms-use` | nur die öffentliche Webseite | Kein Wort zu Skripten, Robotern oder automatischem Zugriff. Nr. 3 verbietet, Inhalte der Webseite ohne schriftliche Genehmigung zu kopieren, weiterzugeben oder gewerblich zu nutzen, und verbietet systematisches Abrufen zum Aufbau einer Sammlung. |
| Anmeldeseite des Dash | - | Kein Link zu eigenen Bedingungen auffindbar. |
| Vertrag zum Dash-Konto | maßgeblich | **Nicht öffentlich, nicht gelesen.** |
| „Terms and Conditions for Online Subscription“ auf `inform2.pricehubble.com` | anderes Produkt (Dataloft, Großbritannien), nur als Anhaltspunkt | Verbietet, den Dienst Dritten zugänglich zu machen, ihn gewerblich zu verwerten und Teile davon zu vervielfältigen oder zu verbreiten. |

**Ergebnis:** In den lesbaren Bedingungen steht kein ausdrückliches Verbot automatischen Zugriffs auf das Dash. Ob der Vertrag des Kontos eines enthält, ist offen.

## Entscheidung

Das Skript wird für die Demo gebaut, mit diesen festen Regeln:

1. **Vertragsprüfung vor dem ersten echten Lauf.** Der Konto-Inhaber liest seinen Vertrag auf drei Punkte: automatischer Zugriff, Weitergabe von Dossiers an Dritte, gewerbliche Nutzung. Verbietet der Vertrag automatischen Zugriff ausdrücklich, läuft das Skript nie gegen das echte Dash. Dann gilt der Ausweg aus Punkt 6.
2. **Anmeldung nur durch den Menschen.** Eigenes Browser-Profil in `immoboost/.pw-profile/` (nicht im Repo). Das Skript tippt, speichert und protokolliert kein Passwort.
3. **Nur eigene Dossiers.** Das Skript fasst nur Dossiers an, die es selbst angelegt hat (Titel beginnt mit `ImmoBoost-Demo`). Es liest, ändert und löscht nichts anderes.
4. **Kein Massenbetrieb.** Ein Lauf zur selben Zeit, höchstens 5 Läufe am Tag.
5. **Keine Umgehung.** Erscheint eine Sicherheitsabfrage oder Sperre, hält das Skript an und meldet `mensch_uebernimmt`.
6. **Ausweg ohne Skript.** Der Prüfer kann ein von Hand exportiertes PriceHubble-PDF auf der Freigabeseite hochladen. Die Demo hängt damit nicht am Skript.
7. **Bekannte Fallen:** Adresse braucht eine Hausnummer (sonst Näherung über die Ortsmitte, als Annahme markiert). Sterne für Qualität und Zustand von unten nach oben setzen. Export erst, wenn der Knopf frei ist (20-40 Sekunden). Fotos aus einem lokalen Arbeitsordner hochladen.
8. **Protokoll:** jeder Schritt mit Screenshot unter `data/ph-protokolle/`.

## Folgen

- Für einen echten Betrieb reicht das nicht. Nötig ist eine Lizenz oder ein Vertrag über die PriceHubble-API, die den Weiterverkauf des Dossiers erlaubt.
- PriceHubble verkauft selbst ein Werkzeug, das Maklern Kontakte gegen eine Gratisbewertung bringt. ImmoBoost tritt damit gegen den eigenen Lieferanten an. Das gehört in jedes Gespräch über eine Lizenz.
- Das Dossier im Video trägt den Vermerk „Demo“. Die 300 € sind simuliert, es wird kein PriceHubble-Dossier verkauft.
- Das Skript hängt an der Oberfläche des Dash und bricht, wenn PriceHubble sie ändert. Alle Selektoren stehen deshalb in einer Datei.

## Nachtrag 03.12.2026: gebaut bis vor den ersten echten Lauf

- **Stand:** Das Skript ist gebaut und gegen eine nachgebaute Formularseite getestet (12 Tests mit echtem Browser). Gegen das echte Dash ist es noch nie gelaufen.
- **Zwei Schalter statt einem (Regel 1):** Das echte Dash ist nur das Ziel, wenn `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja` gesetzt sind. Der zweite Schalter ist die Erklärung des Konto-Inhabers, dass er seinen Vertrag gelesen hat und dieser automatischen Zugriff nicht verbietet.
- **Was vermessen ist und was nicht:** Die Beschriftungen des Formulars stammen aus der Lesung vom 02.12.2026. Nicht vermessen sind die Bauart der Felder, die Auswahllisten (Subtyp, Heizungsart), die Sternreihen und der Export-Dialog. Das Skript sucht deshalb über die sichtbare Beschriftung, nicht über technische Namen. Der erste Schritt am echten Dash ist `npm run ph:vermessen`: Es liest die Bauart, trägt nichts ein und legt nichts an. Der zweite ist ein Probelauf mit `PH_TROCKEN=ja`, der vor „Dossier anlegen“ anhält.
- **Screenshots (Regel 8):** Das Skript fotografiert nur das Formular „Neues Dossier“ und das eigene Dossier. Eine Seite mit Passwortfeld und die Dossier-Liste fotografiert es nie.
- **Sperre (Regel 5):** Geprüft werden Antwortcode (403, 429), Seitentitel und bekannte Bausteine von Sicherheitsabfragen. Der Inhalt fremder Seiten wird dafür nicht gelesen.
- **Eigenes Dossier (Regel 3):** Das Skript öffnet nur das Formular zum Anlegen. Nach dem Anlegen prüft es, dass die Seite den eigenen Titel zeigt, bevor es exportiert. Die Dossier-Liste ruft es nie auf. Ein Test prüft das an der nachgebauten Seite, in der ein fremdes Dossier liegt.
- **Kein Massenbetrieb (Regel 4):** Der Server lässt nur einen Lauf zur selben Zeit zu. Gegen das echte Dash starten höchstens 5 Läufe in 24 Stunden, danach übernimmt ein Mensch.
- **Annahmen:** Pflichtangaben werden nie geraten. Die Adresse ohne Hausnummer kommt aus einer von Hand gepflegten Liste von Näherungen (`demo/naeherung-adressen.json`) und steht als Annahme im Dossier. Der Verkäufer kann seine Straße beim Kauf freiwillig angeben. Sanierungsjahre und Energie-Label bleiben leer, statt erfunden zu werden.
- **Kein Duplikat:** Vor dem Klick auf „Dossier anlegen“ schreibt das Skript einen eigenen Schritt ins Protokoll. Scheitert der Lauf danach, startet gegen das echte Dash kein zweiter: Dort liegt dann wahrscheinlich schon ein Dossier. Der Prüfer exportiert es von Hand und lädt das PDF hoch.
- **Zähler:** Die Zugriffe auf das echte Dash (Läufe und Vermessungen) stehen in einer Datei im Ordner des Browser-Profils. `npm run demo:reset` löscht sie nicht.
- **Nichts auf Verdacht:** Der Adressvorschlag wird gelesen und nur gewählt, wenn Straße, Hausnummer und Postleitzahl passen. Sterne setzt das Skript nur in einer eindeutig erkannten Reihe aus Auswahlknöpfen und liest die Stufe zurück. Jedes gefüllte Feld wird zurückgelesen. Stimmt etwas nicht, bricht der Lauf ab oder lässt das Feld leer.
- **Anmeldung:** Als Anmeldeseite gilt auch eine Seite, die nur nach E-Mail oder Einmal-Code fragt. Das Formular ruft das Skript erst wieder auf, wenn die Navigation des Dash zu sehen ist, und insgesamt höchstens viermal. Ein Lauf endet spätestens nach einer festen Höchstdauer.
- **Unabhängige Prüfung am 03.12.2026:** Ein zweiter Durchgang hat 10 Schwachstellen in diesen Regeln und in der Feldabbildung gefunden. Sie sind behoben und mit Tests belegt. Bekannte Grenze: Das Skript findet ein Feld über seine Beschriftung und das nächste Eingabefeld dahinter. Ob das im echten Formular immer das richtige Feld ist, zeigt erst die Vermessung.
- **Offen:** Die Ansicht des Prüfers hat noch keine Anmeldung (folgt mit P4). Der Server hört nur auf `127.0.0.1`.

## Vertragsprüfung 03.12.2026

Der Konto-Inhaber hat am 03.12.2026 erklärt: Er hat seinen Vertrag geprüft, und der automatische Zugriff auf das Dash ist erlaubt. Damit ist Regel 1 für die Demo erfüllt.

- Grundlage ist allein seine Aussage. Der Vertragstext liegt dem Projekt nicht vor.
- Die Aussage betrifft den automatischen Zugriff. Für einen echten Betrieb bleiben die Weitergabe von Dossiers an Dritte und die gewerbliche Nutzung zu klären (siehe „Folgen“).
- Die Schalter `PH_ZIEL=echt` und `PH_VERTRAG_GEPRUEFT=ja` stehen nicht dauerhaft in der `.env`. Sie werden nur für die Vermessung und den Lauf gesetzt, bei denen der Konto-Inhaber dabei ist. Sonst ginge jeder Klick auf „Für 300 € kaufen“ in der Demo an das echte Dash.

## Vermessung des Formulars 03.12.2026

Der Konto-Inhaber hat die Vermessung in seinem eigenen, angemeldeten Browser machen lassen (nicht im Fenster des Skripts). Gelesen wurde nur das Formular „Neues Dossier“. Zum Lesen der Vorschlagsliste und der Auswahllisten wurden eine Adresse getippt, die Objektart Haus gewählt und Listen geöffnet. Abgeschickt und angelegt wurde nichts. Das Ergebnis steht in `docs/pricehubble-formular.md`.

- **Feste Kennungen:** Jedes Feld hat eine Kennung (`buildingYear`, `livingArea`, …). Das Skript sucht jetzt über diese Kennungen statt über Beschriftungen. Alle stehen in `src/ph/selektoren.ts`.
- **Zustand hat 3 Stufen, Qualität 4.** Vorher war für beide 4 angenommen. Stufe 2 heißt jetzt „normal“ (Qualität) und „gepflegt“ (Zustand).
- **Heizungsart** fragt nur zentral oder dezentral, nicht den Energieträger. Das Skript setzt sie nur, wenn die Anzeige es ausdrücklich sagt.
- **Haus:** Die Grundstücksfläche ist Pflicht. Ein Feld für den Garten gibt es nur bei der Wohnung. Die frühere Annahme „Garten = 60 % des Grundstücks“ entfällt.
- **Subtyp:** Einfamilienhaus, Doppelhaushälfte, Reiheneckhaus, Reihenmittelhaus. „Reihenhaus“ allein reicht nicht.
- **Adresse:** Vorschläge erscheinen nur nach echten Tastendrücken. Der erste Vorschlag zur Näherungsadresse passt zur Prüfung des Skripts.
- **Nachgebaute Seite:** Sie hat jetzt dieselbe Bauart (Kennungen, Auswahllisten, Sterne, Texteditor).
- **Weiter unvermessen:** die Seite eines angelegten Dossiers und der Export als PDF. Scheitert dort der erste echte Lauf, exportiert der Konto-Inhaber von Hand und lädt das PDF hoch. Ein zweiter Lauf startet dann nicht (kein Duplikat).
- **Browser im Projektordner:** Die Browser des Skripts liegen in `.pw-browsers/` (nicht im Repo). Aus einer verpackten Windows-App heraus startet der sichtbare Chromium aus dem Benutzerordner nicht (Side-by-Side-Fehler, gemessen).
- **Zugriffe:** Zwei Zugriffe auf das echte Dash am 03.12.2026 (ein Fenster des Skripts ohne Anmeldung, die Vermessung). Beide stehen im Zähler.

## Erste Läufe am echten Dash 03.12.2026

Der Konto-Inhaber hat sich im Fenster des Skripts selbst angemeldet. Danach liefen zwei Probeläufe (ohne Anlegen) und ein echter Lauf. **Ein Dossier ist dabei nicht entstanden.**

- **Probelauf 1:** Abbruch an der Adresse. Ein Umfrage-Fenster von PriceHubble nahm dem Feld mitten im Tippen den Fokus, das Formular wählte selbst einen falschen Vorschlag. Behoben: Nur das letzte Zeichen wird getippt, der Wert im Feld wird zurückgelesen.
- **Probelauf 2:** Titel, Objektart, Adresse und Zahlenfelder richtig. Abbruch an der Auswahlliste Subtyp, weil ein Symbol über der Liste liegt. Behoben: Auswahllisten brechen den Lauf nicht mehr ab.
- **Echter Lauf:** Angaben, Sterne und 8 Fotos richtig gesetzt. Der Klick auf „Dossier anlegen“ kam nicht durch (Wartezeit abgelaufen), die Seite blieb auf dem Formular. Die Ursache ist nicht gemessen: Entweder war der Knopf während des Foto-Uploads gesperrt, oder das Umfrage-Fenster lag darüber. Behoben für beide Fälle: Das Skript wartet bis zu 90 Sekunden, bis der Knopf bedienbar ist, und schreibt den Schritt „anlegen_klick“ erst danach ins Protokoll. Der Grund eines gescheiterten Klicks steht künftig im Protokoll.
- **Zähler:** Damit sind 5 von 5 Zugriffen in 24 Stunden verbraucht. Der nächste ist am 04.12.2026 ab 09:45 Uhr frei.
- **Weiter unvermessen:** die Seite eines angelegten Dossiers und der Export.
- **Grenze für den 03.12.2026 angehoben:** Der Konto-Inhaber hat nach dem fünften Zugriff entschieden, die Grenze für diesen Tag auf 7 zu setzen (`PH_LAEUFE_PRO_TAG=7`, nur für den einen Befehl). Der Standard bleibt 5, mehr als 10 lässt der Code nicht zu.
- **Erstes echtes Dossier (Lauf 7):** Das Skript hat am 03.12.2026 das Dossier „ImmoBoost-Demo Fr_VEa59“ angelegt. PriceHubble hat dazu einen Marktwert gerechnet. Das Skript erkannte die Folgeseite nicht (`/dossier/<Kennung>/overview` statt `/dossier/<Kennung>`) und hielt an, ohne zu exportieren.
- **Export vermessen:** am eigenen Dossier, im Browser des Konto-Inhabers, ohne Download (`docs/pricehubble-formular.md`). Skript und nachgebaute Seite folgen jetzt diesem Ablauf: Teilen, Fenster mit vorgewähltem „Als PDF teilen“, Fenster mit vorgewählter Vorlage, Vorschau-Seite, Herunterladen. Von der Vorschau macht das Skript kein Bild, dort steht der Kontaktblock des Konto-Inhabers.
- **Nur exportieren:** `npm run ph:lauf -- <Vorgang> --dossier <Link>` öffnet ein vorhandenes eigenes Dossier, prüft den Titel und exportiert. So entsteht nach einem Abbruch kein zweites Dossier. Ein fremdes Dossier oder die Liste fasst dieser Weg nicht an (Test).
- **Noch nie gelaufen:** der Klick auf „Herunterladen“ am echten Dash.
- **Grenze für den 03.12.2026 auf 20:** Der Konto-Inhaber hat die Grenze für diesen Tag ein zweites Mal angehoben, auf 20, um den Export fertigzustellen. Die Obergrenze im Code steht deshalb jetzt bei 20. Der Standard bleibt 5.
- **Erster Export (Lauf 9):** Das Skript hat das vorhandene Dossier geöffnet und das PDF gespeichert: 20 Seiten, 3,2 MB. Davor scheiterte Lauf 8, weil ein Umfrage-Fenster ("appcues") einen unsichtbaren Rahmen über die Seite legt und Klicks abfängt. Das war auch die Ursache der früheren Abbrüche an Auswahlliste und Anlegen-Knopf. Verdeckte Klicks gehen jetzt direkt an das Element, die Umfrage selbst fasst das Skript nicht an.
- **Stand AK12 am echten Dash:** Anlegen (Lauf 7) und Export (Lauf 9) sind je einmal gelungen, aber in zwei Läufen. Ein Lauf, der beides in einem Zug schafft, steht noch aus. 9 Zugriffe am 03.12.2026.
