import { describe, expect, it } from "vitest";
import { filtereBereiche, pruefeBeleg, type BelegKontext } from "../src/domain/belege.js";

const k: BelegKontext = {
  text: "Freistehendes Einfamilienhaus mit Blick auf die Stadt.\nWohnfläche ca. 140 m²,   Grundstück 620 m². Die Küche bleibt drin.",
  bildAnzahl: 8,
};

describe("pruefeBeleg", () => {
  it("nimmt ein wörtliches Zitat an, auch mit anderer Großschreibung und Leerzeichen", () => {
    expect(pruefeBeleg({ art: "zitat", inhalt: "wohnfläche ca. 140 m², Grundstück 620 m²" }, "hard_facts", k)).toBe(true);
    expect(pruefeBeleg({ art: "zitat", inhalt: "„Blick auf die Stadt“" }, "titel", k)).toBe(true);
  });

  it("verwirft ein erfundenes Zitat", () => {
    expect(pruefeBeleg({ art: "zitat", inhalt: "frisch saniert 2021" }, "hard_facts", k)).toBe(false);
  });

  it("verwirft ein zu kurzes Zitat", () => {
    expect(pruefeBeleg({ art: "zitat", inhalt: "m²" }, "hard_facts", k)).toBe(false);
  });

  it("prüft Bildnummern gegen die Zahl der Bilder", () => {
    expect(pruefeBeleg({ art: "bild", inhalt: "5" }, "bildwelt", k)).toBe(true);
    expect(pruefeBeleg({ art: "bild", inhalt: "9" }, "bildwelt", k)).toBe(false);
    expect(pruefeBeleg({ art: "bild", inhalt: "0" }, "bildwelt", k)).toBe(false);
    expect(pruefeBeleg({ art: "bild", inhalt: "Bild 3" }, "bildwelt", k)).toBe(false);
  });

  it("nimmt 'fehlt' nur an, wenn das Suchwort wirklich nicht im Text steht", () => {
    expect(pruefeBeleg({ art: "fehlt", inhalt: "Energieausweis" }, "vertrauen", k)).toBe(true);
    expect(pruefeBeleg({ art: "fehlt", inhalt: "Küche" }, "hard_facts", k)).toBe(false);
  });

  it("erlaubt 'motiv_fehlt' nur in der Bildwelt und nur mit Bildern", () => {
    expect(pruefeBeleg({ art: "motiv_fehlt", inhalt: "Küche" }, "bildwelt", k)).toBe(true);
    expect(pruefeBeleg({ art: "motiv_fehlt", inhalt: "Küche" }, "unterlagen", k)).toBe(false);
    expect(pruefeBeleg({ art: "motiv_fehlt", inhalt: "Küche" }, "bildwelt", { ...k, bildAnzahl: 0 })).toBe(false);
  });
});

describe("filtereBereiche", () => {
  it("streicht ungültige Belege und verwirft Bereiche ohne gültigen Beleg", () => {
    const r = filtereBereiche(
      [
        { bereich: "titel" as const, belege: [{ art: "zitat" as const, inhalt: "Blick auf die Stadt" }, { art: "zitat" as const, inhalt: "erfunden" }] },
        { bereich: "story" as const, belege: [{ art: "zitat" as const, inhalt: "nicht im Text" }] },
        { bereich: "kanal" as const, belege: [] },
      ],
      k,
    );
    expect(r.gueltig.map((b) => b.bereich)).toEqual(["titel"]);
    expect(r.gueltig[0]!.belege).toHaveLength(1);
    expect(r.verworfen).toEqual(["story", "kanal"]);
  });
});
