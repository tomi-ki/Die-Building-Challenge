import { describe, expect, it } from "vitest";
import { BEREICH_KEYS } from "../src/domain/bereiche.js";
import { berechneScore, pruefeGewichte } from "../src/domain/score.js";
import { gleicheGewichte } from "./hilfe.js";

const punkte = (liste: number[]) => liste.map((p, i) => ({ bereich: BEREICH_KEYS[i]!, punkte: p }));

describe("berechneScore", () => {
  it("rechnet mit gleichen Gewichten den Mittelwert mal 10", () => {
    expect(berechneScore(punkte([3, 4, 5, 6, 8, 4, 3, 5]), gleicheGewichte())).toBe(48);
  });

  it("gibt 0 und 100 an den Rändern", () => {
    expect(berechneScore(punkte([0, 0, 0, 0, 0, 0, 0, 0]), gleicheGewichte())).toBe(0);
    expect(berechneScore(punkte([10, 10, 10, 10, 10, 10, 10, 10]), gleicheGewichte())).toBe(100);
  });

  it("beachtet Gewichte", () => {
    const g = gleicheGewichte();
    g.gewichte.titel = 3;
    // (3*10 + 1*0) / (10 * 4) = 75
    expect(berechneScore([{ bereich: "titel", punkte: 10 }, { bereich: "preis", punkte: 0 }], g)).toBe(75);
  });

  it("lässt verworfene Bereiche aus der Rechnung", () => {
    // nur zwei Bereiche übrig: (8 + 4) / 20 = 60
    expect(
      berechneScore([{ bereich: "preis", punkte: 8 }, { bereich: "titel", punkte: 4 }], gleicheGewichte()),
    ).toBe(60);
  });

  it("gibt null zurück, wenn nichts Bewertbares übrig ist", () => {
    expect(berechneScore([], gleicheGewichte())).toBeNull();
  });
});

describe("pruefeGewichte", () => {
  it("lehnt fehlende Bereiche ab", () => {
    expect(() => pruefeGewichte({ fassung: "x", gewichte: { titel: 1 } })).toThrow(/bildwelt/);
  });
  it("lehnt negative Gewichte ab", () => {
    const g = gleicheGewichte();
    (g.gewichte as Record<string, number>).preis = -1;
    expect(() => pruefeGewichte(g)).toThrow(/preis/);
  });
});
