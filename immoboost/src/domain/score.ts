import { BEREICH_KEYS, type BereichKey } from "./bereiche.js";

export interface Gewichte {
  fassung: string;
  gewichte: Record<BereichKey, number>;
}

export interface Punktwert {
  bereich: BereichKey;
  punkte: number;
}

/** Prüft, ob eine Gewichte-Datei alle 8 Bereiche mit Zahlen >= 0 enthält. */
export function pruefeGewichte(roh: unknown): Gewichte {
  const g = roh as Partial<Gewichte> | null;
  if (!g || typeof g.fassung !== "string" || typeof g.gewichte !== "object" || g.gewichte === null) {
    throw new Error("Gewichte-Datei: fassung und gewichte fehlen");
  }
  for (const key of BEREICH_KEYS) {
    const w = (g.gewichte as Record<string, unknown>)[key];
    if (typeof w !== "number" || !Number.isFinite(w) || w < 0) {
      throw new Error(`Gewichte-Datei: Gewicht für "${key}" fehlt oder ist ungültig`);
    }
  }
  return g as Gewichte;
}

/**
 * Gesamtscore 0-100 = rund(100 × Σ(Gewicht × Punkte) / (10 × Σ Gewicht)).
 * Gerechnet wird nur über die übergebenen Bereiche. Verworfene Bereiche fehlen
 * in der Liste, ihr Gewicht zählt dann nicht mit.
 * Ergebnis null, wenn nichts Bewertbares übrig ist.
 */
export function berechneScore(werte: Punktwert[], g: Gewichte): number | null {
  let summe = 0;
  let gewichtSumme = 0;
  for (const w of werte) {
    const gewicht = g.gewichte[w.bereich];
    summe += gewicht * w.punkte;
    gewichtSumme += gewicht;
  }
  if (gewichtSumme <= 0) return null;
  return Math.round((100 * summe) / (10 * gewichtSumme));
}
