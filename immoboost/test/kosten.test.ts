import { describe, expect, it } from "vitest";
import { berechneKosten } from "../src/ki/kosten.js";

describe("berechneKosten", () => {
  it("rechnet Eingabe und Ausgabe für claude-opus-5-5", () => {
    // 25.000 * 4 $ + 4.000 * 20 $ je Million = 0,10 + 0,08
    expect(
      berechneKosten("claude-opus-5-5", { eingabeTokens: 25_000, ausgabeTokens: 4_000, cacheLeseTokens: 0, cacheSchreibTokens: 0 }),
    ).toBeCloseTo(0.18, 6);
  });

  it("rechnet Cache-Lesen günstig und Cache-Schreiben mit Aufschlag", () => {
    expect(
      berechneKosten("claude-opus-5-5", { eingabeTokens: 0, ausgabeTokens: 0, cacheLeseTokens: 1_000_000, cacheSchreibTokens: 0 }),
    ).toBeCloseTo(0.2, 6);
    expect(
      berechneKosten("claude-opus-5-5", { eingabeTokens: 0, ausgabeTokens: 0, cacheLeseTokens: 0, cacheSchreibTokens: 1_000_000 }),
    ).toBeCloseTo(5, 6);
  });

  it("gibt null für ein Modell ohne hinterlegten Preis", () => {
    expect(berechneKosten("unbekannt", { eingabeTokens: 1, ausgabeTokens: 1, cacheLeseTokens: 0, cacheSchreibTokens: 0 })).toBeNull();
  });
});
