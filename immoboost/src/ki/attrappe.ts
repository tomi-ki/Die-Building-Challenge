import { readFileSync } from "node:fs";
import type { z } from "zod";
import { warte } from "../warte.js";
import type {
  AnzeigenPruefer,
  AnzeigenSchreiber,
  KiFehler,
  KiLauf,
  KiOptionen,
  PruefEingabe,
  PruefErgebnis,
  PruefZweck,
  SchreibEingabe,
  SchreibErgebnis,
} from "./pruefer.js";
import { BewertungSchema, NeueAnzeigeSchema } from "./schema.js";
import { leseAnzeigeTeil, leseBewertungTeil } from "./teilstand.js";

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

const ABGEBROCHEN: KiFehler = {
  ok: false,
  grund: "abgebrochen",
  detail: "Der Aufruf wurde abgebrochen.",
  lauf: { ...KEIN_LAUF, stopReason: "abgebrochen" },
};

function lies<T>(datei: string, schema: z.ZodType<T>): { ok: true; daten: T } | KiFehler {
  const geprueft = schema.safeParse(JSON.parse(readFileSync(datei, "utf8")) as unknown);
  if (!geprueft.success) {
    return { ok: false, grund: "ungueltig", detail: `Demo-Antwort passt nicht zum Schema: ${geprueft.error.message}` };
  }
  return { ok: true, daten: geprueft.data };
}

/** Die Stellen im Text, an denen ein neues Stück beginnt: nach jedem Vorkommen des Schlüssels, am Ende der ganze Text. */
function stuecke(text: string, schluessel: string): string[] {
  const teile: string[] = [];
  for (let stelle = text.indexOf(schluessel); stelle >= 0; stelle = text.indexOf(schluessel, stelle + 1)) {
    // Bis zum Ende des Werts hinter dem Schlüssel, damit der Teilstand ihn lesen kann.
    const ende = text.indexOf(",", stelle);
    teile.push(text.slice(0, ende > 0 ? ende : stelle + schluessel.length));
  }
  teile.push(text);
  return teile;
}

/**
 * Spielt die feste Antwort so ab, wie die echte KI sie schreibt: Stück für Stück. Der Teilstand kommt
 * aus demselben Leser wie beim echten Stream. Die Pause verteilt sich auf die Stücke, bei 0 wartet nichts.
 * false = abgebrochen.
 */
async function spieleAb(teile: string[], pauseMs: number, o: KiOptionen, beiStueck: (text: string) => void): Promise<boolean> {
  const jePause = pauseMs / teile.length;
  for (const teil of teile) {
    if (o.signal?.aborted) return false;
    beiStueck(teil);
    await warte(jePause, o.signal);
  }
  return !o.signal?.aborted;
}

export interface AttrappenOptionen {
  /** Schaulauf der Demo: So lange (ms) hält die feste Antwort insgesamt an, je Zweck. Standard 0. */
  pauseMs?: (zweck: PruefZweck) => number;
}

/**
 * Feste Beispielantworten für die Beispiel-Anzeige. Sie sind von Hand geschrieben,
 * keine KI-Prüfung. Die Oberfläche zeigt das an. Für jede andere Anzeige meldet
 * die Attrappe "nicht eingerichtet".
 */
export function erstelleAttrappe(dateien: { check: string; nachher: string }, optionen: AttrappenOptionen = {}): AnzeigenPruefer {
  return {
    name: "attrappe",
    async pruefe(eingabe: PruefEingabe, o: KiOptionen = {}): Promise<PruefErgebnis> {
      if (!eingabe.istDemo) return NICHT_EINGERICHTET;
      const r = lies(eingabe.zweck === "nachher_check" ? dateien.nachher : dateien.check, BewertungSchema);
      if (!r.ok) return r;
      const melde = o.melde;
      const fertig = await spieleAb(stuecke(JSON.stringify(r.daten), '"bereich":'), optionen.pauseMs?.(eingabe.zweck) ?? 0, o, (text) =>
        melde?.({ art: "bewertung", ...leseBewertungTeil(text) }),
      );
      return fertig ? { ok: true, bewertung: r.daten, lauf: KEIN_LAUF } : ABGEBROCHEN;
    },
  };
}

/** Der feste, von Hand geschriebene neue Text für die Beispiel-Anzeige. */
export function erstelleSchreibAttrappe(datei: string, optionen: { pauseMs?: number } = {}): AnzeigenSchreiber {
  return {
    name: "attrappe",
    async schreibe(eingabe: SchreibEingabe, o: KiOptionen = {}): Promise<SchreibErgebnis> {
      if (!eingabe.istDemo) return NICHT_EINGERICHTET;
      const r = lies(datei, NeueAnzeigeSchema);
      if (!r.ok) return r;
      const melde = o.melde;
      const fertig = await spieleAb(stuecke(JSON.stringify(r.daten), '"ueberschrift":'), optionen.pauseMs ?? 0, o, (text) =>
        melde?.({ art: "anzeige", ...leseAnzeigeTeil(text) }),
      );
      return fertig ? { ok: true, anzeige: r.daten, lauf: KEIN_LAUF } : ABGEBROCHEN;
    },
  };
}
