# ADR 0003: Kein automatischer Abruf von Kleinanzeigen

**Stand:** 02.12.2026 · **Status:** ersetzt durch [ADR 0005](0005-einzelabruf-der-eigenen-anzeige.md). Der Text unten bleibt als Verlauf stehen.

## Kontext

Der Bauauftrag sah vor: Der Verkäufer fügt den Link seiner Anzeige ein, ImmoBoost ruft genau diese eine Seite ab. Vor dem Bau waren die Nutzungsbedingungen von Kleinanzeigen zu prüfen.

## Prüfung (02.12.2026)

`themen.kleinanzeigen.de/nutzungsbedingungen`, § 5 „Besondere Pflichten des Nutzers“. Der Nutzer ist verpflichtet, es zu unterlassen,

- „ohne die ausdrückliche schriftliche Zustimmung von Kleinanzeigen Crawler, Spider, Scraper oder andere automatisierte Mechanismen zu nutzen, um auf die Kleinanzeigen-Dienste zuzugreifen und Inhalte zu sammeln“,
- Anzeigen oder Inhalte Dritter ohne deren Einwilligung zu vervielfältigen oder öffentlich zugänglich zu machen,
- Maßnahmen zu umgehen, die den Zugriff einschränken.

Die `robots.txt` sperrt einzelne Anzeigenseiten nicht für alle Programme. Die Nutzungsbedingungen gehen vor. Dazu kommt die Technik: Kleinanzeigen wehrt automatische Abrufe ab, ein einfacher Abruf scheitert oft.

## Optionen

| Option | Bewertung |
|---|---|
| A: kein automatischer Abruf. Text einfügen, Bilder hochladen. Der Link der Beispiel-Anzeige lädt Demo-Daten aus dem Repo. | hält die Bedingungen ein, ein Schritt mehr für den Verkäufer |
| B: Einzelabruf des eingefügten Links | fällt unter den Wortlaut von § 5, technisch unzuverlässig |
| C: Abruf erst nach schriftlicher Zustimmung von Kleinanzeigen | sauber, dauert länger als die Challenge |

## Entscheidung

Option A. Option B wird nicht gebaut. Option C steht als offener Punkt in der Spezifikation.

Der Verkäufer ist Urheber seiner Anzeige und darf Text und Fotos selbst einfügen. Die Seite sagt bei einem fremden Link in einem Satz, warum sie ihn nicht abruft, und zeigt das Eingabeformular.

## Folgen

- Im Video fügt der Verkäufer den Link der Beispiel-Anzeige ein. Die README und das Drehbuch sagen offen, dass dieser Link Demo-Daten lädt.
- Die Beispiel-Anzeige ist erfunden. Es kommen keine Texte oder Fotos aus echten Anzeigen ins Repo oder ins Video.
- Für einen Betrieb mit Link-Abruf braucht es die Zustimmung von Kleinanzeigen oder einen anderen Weg, den der Verkäufer selbst auslöst.
