# ADR 0005: Einzelabruf der eigenen Anzeige per Link

**Stand:** 02.12.2026 · **Status:** entschieden von Christian (Produktverantwortlicher) · **Ersetzt:** ADR 0003

## Kontext

ADR 0003 hatte den Abruf per Link gestrichen, weil § 5 der Nutzungsbedingungen von Kleinanzeigen automatisierte Mechanismen ohne schriftliche Zustimmung untersagt. Einwand des Produktverantwortlichen: Anzeigen sind öffentlich. Die Prüfung dieses Einwands ergab mehr, als ADR 0003 berücksichtigt hatte.

## Was dafür spricht

| Punkt | Befund |
|---|---|
| Technik (gemessen 02.12.2026) | Ein einzelner Abruf mit ehrlicher Kennung, ohne Cookies und ohne Browser-Nachbau, liefert Status 200 mit Titel, Preis, Beschreibung, Merkmalen und Bild-Adressen. Es wird keine Sperre umgangen. |
| `robots.txt` von Kleinanzeigen | Einzelne Anzeigenseiten (`/s-anzeige/…`) sind nicht gesperrt. Für Abrufe, die ein Nutzer über einen KI-Assistenten auslöst (`ChatGPT-User`), steht dort ausdrücklich `Allow: /`. |
| Rechtsprechung | BGH, Urteil vom 30.04.2014, I ZR 224/12 („Flugvermittlung im Internet“): Das automatische Auslesen öffentlich zugänglicher Seiten ist nicht unlauter, solange keine technische Schutzmaßnahme überwunden wird. Der bloße Widerspruch in den Geschäftsbedingungen reicht dafür nicht. |
| Umfang | Eine einzelne Anzeige ist kein wesentlicher Teil der Datenbank. |
| Wessen Inhalt | Der Verkäufer ruft seine eigene Anzeige ab. Text und Fotos gehören ihm. |

## Was bleibt

- § 5 gilt für registrierte Nutzer weiter. Kleinanzeigen kann den Abruf jederzeit technisch sperren oder einem Nutzer vorhalten. Das Urteil betrifft nur das Wettbewerbsrecht, nicht Urheberrecht und Datenschutz.
- Fremde Anzeigen bleiben tabu: Ihre Texte und Fotos gehören anderen, und sie enthalten Angaben über andere Personen.
- Das ist keine Rechtsberatung. Vor einem echten Betrieb gehört die Frage zu einem Anwalt oder zu Kleinanzeigen selbst.

## Entscheidung

ImmoBoost ruft den Link einer Anzeige ab, wenn der Verkäufer es will. Feste Leitplanken, alle mit Test:

1. **Nur die eigene Anzeige.** Ohne das Häkchen „Das ist meine eigene Anzeige“ wird nichts abgerufen.
2. **Nur eine Anzeige.** Zugelassen sind allein Links der Form `https://www.kleinanzeigen.de/s-anzeige/…`. Suchseiten, andere Hosts und Tricks im Link werden abgelehnt, bevor eine Anfrage rausgeht.
3. **Ein Abruf je Vorgang.** Eine Anfrage für die Seite, danach höchstens 20 Bilder nacheinander. Keine Wiederholung bei Fehlern.
4. **Ehrliche Kennung.** Die Anfrage nennt sich `ImmoBoost-Demo/0.1 (Einzelabruf auf Wunsch des Anzeigen-Inhabers)`. Keine Cookies, kein vorgetäuschter Browser.
5. **Keine Umgehung.** Antwortet Kleinanzeigen mit einer Sperre, einer Sicherheitsabfrage oder etwas anderem als der Anzeige, bricht der Abruf ab und die Seite bittet um Text und Fotos. Ein Abruf über einen ferngesteuerten Browser wird nicht gebaut.
6. **Kein Massenabruf.** Höchstens 10 Abrufe je Stunde über alle Nutzer zusammen (`ABRUFE_PRO_STUNDE`).
7. **Text einfügen bleibt.** Wer Text und Fotos selbst einfügt, löst keinen Abruf aus.

## Folgen

- Der Kundenweg aus dem Team-Video stimmt wieder: Link einfügen, Scan startet.
- Die Demo im Video nutzt weiter die erfundene Beispiel-Anzeige. Eine echte fremde Anzeige wird nicht öffentlich gezeigt. Wer den echten Abruf zeigen will, braucht eine eigene Anzeige oder die Einwilligung des Inhabers.
- Der Leser hängt am Aufbau der Kleinanzeigen-Seite (`#viewad-title`, `#viewad-price`, `#viewad-description-text`, Bilder aus der Galerie `#viewad-product .galleryimage-element`). Ändert Kleinanzeigen den Aufbau, meldet der Abruf „nicht lesbar“ und die Texteingabe greift. Ändert sich nur die Galerie, findet der Leser keine Fotos und sagt das, statt Bilder vom Rest der Seite zu nehmen: Dort stehen Bilder fremder Anzeigen (Fund vom 03.12.2026).
- Die Tests nutzen eine nachgebaute Seite mit erfundenem Inhalt. Im Repo steht keine echte Anzeige.
