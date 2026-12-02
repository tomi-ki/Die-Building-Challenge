import { readFileSync } from "node:fs";
import type { z } from "zod";
import type {
  AnzeigenPruefer,
  AnzeigenSchreiber,
  KiFehler,
  KiLauf,
  PruefEingabe,
  PruefErgebnis,
  SchreibEingabe,
  SchreibErgebnis,
} from "./pruefer.js";
import { BewertungSchema, NeueAnzeigeSchema } from "./schema.js";

const NICHT_EINGERICHTET: KiFehler = {
  ok: false,
  grund: "nicht_eingerichtet",
  detail: "Kein ANTHROPIC_API_KEY gesetzt. Ohne Schlüssel arbeitet die Demo nur mit der Beispiel-Anzeige.",
};

const KEIN_LAUF: KiLauf = {
  modell: "attrappe",
  verbrauch: { eingabeTokens: 0, ausgabeTokens: 0, cacheLeseTokens: 0, cacheSchreibTokens: 0 },
  kostenUsd: 0,
  dauerMs: 0,
  stopReason: "end_turn",
};

function lies<T>(datei: string, schema: z.ZodType<T>): { ok: true; daten: T } | KiFehler {
  const geprueft = schema.safeParse(JSON.parse(readFileSync(datei, "utf8")) as unknown);
  if (!geprueft.success) {
    return { ok: false, grund: "ungueltig", detail: `Demo-Antwort passt nicht zum Schema: ${geprueft.error.message}` };
  }
  return { ok: true, daten: geprueft.data };
}

/**
 * Feste Beispielantworten für die Beispiel-Anzeige. Sie sind von Hand geschrieben,
 * keine KI-Prüfung. Die Oberfläche zeigt das an. Für jede andere Anzeige meldet
 * die Attrappe "nicht eingerichtet".
 */
export function erstelleAttrappe(dateien: { check: string; nachher: string }): AnzeigenPruefer {
  return {
    name: "attrappe",
    async pruefe(eingabe: PruefEingabe): Promise<PruefErgebnis> {
      if (!eingabe.istDemo) return NICHT_EINGERICHTET;
      const r = lies(eingabe.zweck === "nachher_check" ? dateien.nachher : dateien.check, BewertungSchema);
      return r.ok ? { ok: true, bewertung: r.daten, lauf: KEIN_LAUF } : r;
    },
  };
}

/** Der feste, von Hand geschriebene neue Text für die Beispiel-Anzeige. */
export function erstelleSchreibAttrappe(datei: string): AnzeigenSchreiber {
  return {
    name: "attrappe",
    async schreibe(eingabe: SchreibEingabe): Promise<SchreibErgebnis> {
      if (!eingabe.istDemo) return NICHT_EINGERICHTET;
      const r = lies(datei, NeueAnzeigeSchema);
      return r.ok ? { ok: true, anzeige: r.daten, lauf: KEIN_LAUF } : r;
    },
  };
}
