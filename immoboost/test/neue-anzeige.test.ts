import { describe, expect, it } from "vitest";
import { filtereBereiche } from "../src/domain/belege.js";
import {
  alsPrueftext,
  findeFremdeZahlen,
  MAX_TITEL,
  ohneLuecken,
  ordneBilder,
  pruefeNeueAnzeige,
  zahlenIn,
} from "../src/domain/neue-anzeige.js";
import { pruefeForm } from "../src/ki/schema.js";
import { werteAus } from "../src/vorgang/auswertung.js";
import { demo, demoAntwort, demoNachher, demoNeueAnzeige, gleicheGewichte } from "./hilfe.js";

describe("Zahlen im neuen Text", () => {
  it("liest Zahlen mit Tausenderpunkt und Kommazahlen", () => {
    expect(zahlenIn("485.000 € VB, ca. 140 m², Baujahr 1978. 5 Zimmer, 2,5 Bäder")).toEqual(["485000", "140", "1978", "5", "2,5"]);
    expect(zahlenIn("1.250.000 €")).toEqual(["1250000"]);
    expect(zahlenIn("12.2026")).toEqual(["12", "2026"]);
  });

  it("findet Zahlen, die im Original nicht stehen", () => {
    const original = "Haus, 485.000 € VB, 140 m², Baujahr 1978, 5 Zimmer";
    expect(findeFremdeZahlen("Einfamilienhaus, 140 m², 5 Zimmer, Baujahr 1978, 485.000 €", original)).toEqual([]);
    expect(findeFremdeZahlen("In 10 Minuten am Bahnhof, Baujahr 1987", original)).toEqual(["10", "1987"]);
    expect(findeFremdeZahlen("Preis je m²: 3.464 €", original)).toEqual(["3464"]);
  });

  it("erkennt den Preis auch, wenn das Original ihn mit Leerzeichen schreibt", () => {
    expect(findeFremdeZahlen("Preis 485.000 €", "Kaufpreis 485 000 Euro")).toEqual([]);
  });

  it("zählt nichts, was in einer Lücke steht", () => {
    expect(ohneLuecken("Gas. [Bitte ergänzen: Einbaujahr, z. B. 2015] Fertig.")).toBe("Gas.   Fertig.");
    expect(findeFremdeZahlen("Geheizt wird mit Gas. [Bitte ergänzen: Jahr, zum Beispiel 2015]", "Gasheizung")).toEqual([]);
  });
});

describe("Prüfung der neuen Anzeige", () => {
  const kontext = { original: demo.text, bildAnzahl: demo.bilder.length };

  it("lässt die feste Demo-Fassung durch", () => {
    expect(pruefeNeueAnzeige(demoNeueAnzeige, kontext)).toEqual([]);
    expect(demoNeueAnzeige.titel.length).toBeLessThanOrEqual(MAX_TITEL);
    // Jede Lücke im Text steht auch in der Liste zum Abhaken.
    const luecken = demoNeueAnzeige.absaetze.flatMap((a) => a.text.match(/\[[^\]]*\]/g) ?? []);
    expect(luecken).toHaveLength(demoNeueAnzeige.offene_angaben.length);
  });

  it("verwirft einen zu langen Titel, zu wenige Absätze und erfundene Zahlen", () => {
    const a = structuredClone(demoNeueAnzeige);
    a.titel = "Wunderschönes freistehendes Einfamilienhaus in Erfurt mit Garten und Garage";
    a.absaetze = a.absaetze.slice(0, 2);
    a.absaetze[0]!.text += " Nur 300 m bis zur Schule.";
    const fehler = pruefeNeueAnzeige(a, kontext);
    expect(fehler).toContain(`Titel länger als ${MAX_TITEL} Zeichen (${a.titel.length})`);
    expect(fehler).toContain("Anzahl der Absätze außerhalb 3-8: 2");
    expect(fehler).toContain("Zahlen, die im Original nicht stehen: 300");
  });

  it("verwirft eine Bildreihenfolge, wenn es keine Bilder gibt", () => {
    expect(pruefeNeueAnzeige(demoNeueAnzeige, { original: demo.text, bildAnzahl: 0 })).toContain("Bildreihenfolge ohne Bilder");
  });
});

describe("Bildreihenfolge", () => {
  it("streicht ungültige und doppelte Nummern und hängt fehlende Bilder an", () => {
    const fertig = ordneBilder(
      [
        { nummer: 3, grund: "beste Außenansicht" },
        { nummer: 9, grund: "gibt es nicht" },
        { nummer: 3, grund: "doppelt" },
        { nummer: 1.5, grund: "keine ganze Zahl" },
        { nummer: 1, grund: " Garten " },
      ],
      4,
    );
    expect(fertig).toEqual([
      { nummer: 3, grund: "beste Außenansicht" },
      { nummer: 1, grund: "Garten" },
      { nummer: 2, grund: "" },
      { nummer: 4, grund: "" },
    ]);
    expect(ordneBilder([], 0)).toEqual([]);
  });

  it("enthält in der Demo-Fassung jedes Bild der Beispiel-Anzeige genau einmal", () => {
    const nummern = ordneBilder(demoNeueAnzeige.bildreihenfolge, demo.bilder.length).map((b) => b.nummer);
    expect([...nummern].sort()).toEqual(demo.bilder.map((_, i) => i + 1));
    // Die Demo-Fassung nennt jedes Bild selbst, mit Grund. Nichts wird nur aufgefüllt.
    expect(demoNeueAnzeige.bildreihenfolge).toHaveLength(demo.bilder.length);
    expect(demoNeueAnzeige.bildreihenfolge.every((b) => b.grund.length > 10)).toBe(true);
    expect(nummern.at(-1)).toBe(2); // die fast gleiche zweite Aufnahme ans Ende
  });
});

describe("Nachher-Prüfung der Demo-Fassung", () => {
  const prueftext = alsPrueftext(demoNeueAnzeige, demoAntwort.eckdaten);

  it("setzt Preis und Ort als eigene Zeilen vor die Absätze", () => {
    expect(prueftext.startsWith("Einfamilienhaus in Erfurt, 140 m², 5 Zimmer, Garten und Garage\n\nPreis: 485.000 €\n99089 Erfurt\n\n")).toBe(true);
  });

  it("belegt alle 7 Textbereiche am neuen Text", () => {
    expect(pruefeForm(demoNachher)).toEqual([]);
    const ohneBildwelt = demoNachher.bereiche.filter((b) => b.bereich !== "bildwelt");
    const r = filtereBereiche(ohneBildwelt, { text: prueftext, bildAnzahl: 0 });
    expect(r.verworfen).toEqual([]);
    for (const b of r.gueltig) {
      expect(b.belege).toHaveLength(ohneBildwelt.find((x) => x.bereich === b.bereich)!.belege.length);
    }
  });

  it("übernimmt die Bildwelt von vorher und kommt auf 63 Punkte", () => {
    const bildwelt = demoAntwort.bereiche.find((b) => b.bereich === "bildwelt")!;
    const r = werteAus(demoNachher, { text: prueftext, bildAnzahl: 0, gewichte: gleicheGewichte(), bildweltVonVorher: bildwelt });
    expect(r.ok && r.a.score).toBe(63);
    expect(r.ok && r.a.nichtBewertet).toEqual([]);
    expect(r.ok && r.a.bereiche.find((b) => b.bereich === "bildwelt")).toEqual(bildwelt);
  });

  it("lässt die Bildwelt weg, wenn es vorher keine Bewertung dafür gab", () => {
    const r = werteAus(demoNachher, { text: prueftext, bildAnzahl: 0, gewichte: gleicheGewichte() });
    expect(r.ok && r.a.nichtBewertet).toEqual(["bildwelt"]);
    // 7 Bereiche: (9+8+6+8+5+4+6) / 70 = 65,7
    expect(r.ok && r.a.score).toBe(66);
  });
});
