import { describe, expect, it } from "vitest";
import { waehleHebel, type HebelKandidat } from "../src/domain/hebel.js";
import { gleicheGewichte } from "./hilfe.js";

const k = (bereich: HebelKandidat["bereich"], punkte: number, aufwand: HebelKandidat["aufwand"]): HebelKandidat => ({
  bereich,
  punkte,
  aufwand,
});

describe("waehleHebel", () => {
  it("nimmt die drei Bereiche mit den wenigsten Punkten", () => {
    const r = waehleHebel(
      [k("titel", 3, "gering"), k("bildwelt", 4, "mittel"), k("story", 5, "gering"), k("preis", 8, "gering"), k("unterlagen", 2, "mittel")],
      gleicheGewichte(),
    );
    expect(r.map((x) => x.bereich)).toEqual(["unterlagen", "titel", "bildwelt"]);
  });

  it("zieht bei Gleichstand den geringeren Aufwand vor", () => {
    const r = waehleHebel([k("unterlagen", 3, "mittel"), k("titel", 3, "gering"), k("kanal", 3, "hoch")], gleicheGewichte());
    expect(r.map((x) => x.bereich)).toEqual(["titel", "unterlagen", "kanal"]);
  });

  it("zieht bei gleichem Aufwand das höhere Gewicht vor, sonst die feste Reihenfolge", () => {
    const g = gleicheGewichte();
    g.gewichte.vertrauen = 2;
    const r = waehleHebel([k("bildwelt", 4, "mittel"), k("vertrauen", 4, "mittel"), k("unterlagen", 4, "mittel")], g);
    expect(r.map((x) => x.bereich)).toEqual(["vertrauen", "bildwelt", "unterlagen"]);
  });

  it("lässt den dritten Hebel weg, wenn der Bereich schon 8 Punkte hat", () => {
    const r = waehleHebel([k("titel", 5, "gering"), k("story", 6, "gering"), k("preis", 8, "gering"), k("kanal", 9, "gering")], gleicheGewichte());
    expect(r.map((x) => x.bereich)).toEqual(["titel", "story"]);
  });

  it("liefert auch bei einer sehr guten Anzeige zwei Hebel", () => {
    const r = waehleHebel([k("titel", 9, "gering"), k("story", 9, "mittel"), k("preis", 10, "gering")], gleicheGewichte());
    expect(r).toHaveLength(2);
  });
});
