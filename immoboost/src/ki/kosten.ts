// Preise in US-Dollar je 1 Million Tokens. Quelle: Anthropic-Preisliste, Stand 03.11.2026.
// Cache-Schreiben ist mit dem 1,25-Fachen des Eingabepreises angesetzt (Laufzeit 5 Minuten).
export interface Preis {
  eingabe: number;
  ausgabe: number;
  cacheLesen: number;
}

export const PREISE: Record<string, Preis> = {
  "claude-opus-5-5": { eingabe: 4, ausgabe: 20, cacheLesen: 0.2 },
  "claude-sonnet-5-5": { eingabe: 2, ausgabe: 10, cacheLesen: 0.1 },
  "claude-haiku-5-5": { eingabe: 0.1, ausgabe: 0.5, cacheLesen: 0.01 },
  "claude-fable-5-2": { eingabe: 8, ausgabe: 40, cacheLesen: 0.2 },
};

export interface Verbrauch {
  eingabeTokens: number;
  ausgabeTokens: number;
  cacheLeseTokens: number;
  cacheSchreibTokens: number;
}

/** Kosten eines Aufrufs in US-Dollar. null, wenn für das Modell kein Preis hinterlegt ist. */
export function berechneKosten(modell: string, v: Verbrauch): number | null {
  const p = PREISE[modell];
  if (!p) return null;
  const usd =
    (v.eingabeTokens * p.eingabe +
      v.ausgabeTokens * p.ausgabe +
      v.cacheLeseTokens * p.cacheLesen +
      v.cacheSchreibTokens * p.eingabe * 1.25) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
