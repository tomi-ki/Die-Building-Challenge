# ADR 0002: PriceHubble-Dossier per Browser-Skript

**Stand:** 02.12.2026 · **Status:** vorgeschlagen, erster echter Lauf erst nach der Vertragsprüfung unten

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
