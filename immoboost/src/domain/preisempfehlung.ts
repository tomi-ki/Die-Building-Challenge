import type { MarktbandTreffer } from "../ki/pruefer.js";

/**
 * Preisempfehlung im Hausdossier (AK22, ADR 0008). Reine Rechnung, keine Schätzung des Codes:
 * Die Grundlage ist der Marktwert, den der Prüfer aus dem PriceHubble-PDF einträgt, oder ohne
 * echtes PDF das Marktband je m² mal Wohnfläche. Fehlt die Grundlage, gibt es keine Zahl,
 * sondern die Liste dessen, was fehlt.
 */

/** Rechenannahmen aus konfig/dossier.json. */
export interface PreisAnnahmen {
  /** Aufschlag auf den erwarteten Verkaufspreis, in Prozent. */
  verhandlungspufferProzent: number;
  /** Empfohlene Preise werden auf volle Beträge dieser Größe gerundet. */
  rundungEur: number;
}

export interface Marktwert {
  wertEur: number;
  untenEur: number;
  obenEur: number;
}

export type PreisQuelle = "pricehubble" | "marktband";
export type PreisFehlt = "marktwert" | "marktband" | "wohnflaeche";

export interface Wohnflaeche {
  m2: number;
  /** Aus der Anzeige oder vom Verkäufer beim Kauf eingetragen. */
  herkunft: "anzeige" | "verkaeufer";
}

export interface PreisRechnung {
  ok: true;
  quelle: PreisQuelle;
  /** Die Werte vor Puffer und Rundung: Marktwert mit Grenzen oder Marktband mal Wohnfläche. */
  grundlage: Marktwert;
  /** Empfohlener Angebotspreis. */
  startpreisEur: number;
  spanneVonEur: number;
  spanneBisEur: number;
  /** Womit nach der Verhandlung zu rechnen ist. */
  abschlussEur: number;
  spielraumEur: number;
  annahmen: PreisAnnahmen;
  /** Preis aus der Anzeige im Vergleich zum Startpreis. null, wenn die Anzeige keinen Preis nennt. */
  anzeige: { preisEur: number; abstandProzent: number; lage: "unter" | "in" | "ueber" } | null;
  /** Nur bei der Rechnung aus dem Marktband. */
  marktband: MarktbandTreffer | null;
  wohnflaeche: Wohnflaeche | null;
}

export type Preisempfehlung = PreisRechnung | { ok: false; quelle: PreisQuelle; fehlt: PreisFehlt[] };

export interface PreisEingabe {
  /** true = Teil 2 ist ein echtes PriceHubble-PDF. Dann zählt nur der Marktwert des Prüfers. */
  echtesPdf: boolean;
  marktwert: Marktwert | null;
  marktband: MarktbandTreffer | null;
  wohnflaeche: Wohnflaeche | null;
  anzeigePreisEur: number | null;
  annahmen: PreisAnnahmen;
}

export function empfehlePreis(p: PreisEingabe): Preisempfehlung {
  const faktor = 1 + p.annahmen.verhandlungspufferProzent / 100;
  const runde = (eur: number): number => Math.round(eur / p.annahmen.rundungEur) * p.annahmen.rundungEur;

  let teil: Pick<PreisRechnung, "quelle" | "grundlage" | "startpreisEur" | "spanneVonEur" | "spanneBisEur" | "abschlussEur" | "marktband" | "wohnflaeche">;
  if (p.echtesPdf) {
    // Mit echter Schätzung gibt es kein Ausweichen auf das Marktband: Sonst stünden zwei Zahlen im Dossier.
    if (!p.marktwert) return { ok: false, quelle: "pricehubble", fehlt: ["marktwert"] };
    const m = p.marktwert;
    teil = {
      quelle: "pricehubble",
      grundlage: { wertEur: m.wertEur, untenEur: m.untenEur, obenEur: m.obenEur },
      startpreisEur: runde(m.wertEur * faktor),
      spanneVonEur: runde(m.untenEur * faktor),
      spanneBisEur: runde(m.obenEur * faktor),
      abschlussEur: m.wertEur,
      marktband: null,
      wohnflaeche: null,
    };
  } else {
    const fehlt: PreisFehlt[] = [];
    if (!p.marktband) fehlt.push("marktband");
    if (!p.wohnflaeche || !(p.wohnflaeche.m2 > 0)) fehlt.push("wohnflaeche");
    if (!p.marktband || !p.wohnflaeche || fehlt.length > 0) return { ok: false, quelle: "marktband", fehlt };
    const m2 = p.wohnflaeche.m2;
    const grundlage = {
      wertEur: Math.round(p.marktband.eur_m2_median * m2),
      untenEur: Math.round(p.marktband.eur_m2_p25 * m2),
      obenEur: Math.round(p.marktband.eur_m2_p75 * m2),
    };
    // Das Marktband besteht aus Angebotspreisen. Der Puffer steckt schon darin: kein Aufschlag obendrauf.
    const start = runde(grundlage.wertEur);
    teil = {
      quelle: "marktband",
      grundlage,
      startpreisEur: start,
      spanneVonEur: runde(grundlage.untenEur),
      spanneBisEur: runde(grundlage.obenEur),
      abschlussEur: runde(start / faktor),
      marktband: p.marktband,
      wohnflaeche: p.wohnflaeche,
    };
  }

  const preis = p.anzeigePreisEur;
  const anzeige =
    preis != null && Number.isFinite(preis) && preis > 0 && teil.startpreisEur > 0
      ? {
          preisEur: preis,
          abstandProzent: Math.round(((preis - teil.startpreisEur) / teil.startpreisEur) * 100),
          lage: preis < teil.spanneVonEur ? ("unter" as const) : preis > teil.spanneBisEur ? ("ueber" as const) : ("in" as const),
        }
      : null;
  return { ok: true, ...teil, spielraumEur: teil.startpreisEur - teil.abschlussEur, annahmen: p.annahmen, anzeige };
}

export const MARKTWERT_MIN_EUR = 10_000;
export const MARKTWERT_MAX_EUR = 50_000_000;

/** "512.000", "512000" oder "512.000 €". Kommastellen und alles andere gelten nicht als Betrag. */
function liesEuro(roh: string): number | null {
  const s = roh.replace(/[\s  ]/g, "").replace(/€$/, "");
  if (!/^\d{1,3}(\.\d{3})+$|^\d+$/.test(s)) return null;
  const n = Number(s.replace(/\./g, ""));
  return Number.isSafeInteger(n) ? n : null;
}

export type MarktwertPruefung = { ok: true; marktwert: Marktwert } | { ok: false; grund: "zahl" | "bereich" | "reihenfolge" };

/** Prüft, was der Prüfer aus dem PriceHubble-PDF abtippt: ganze Euro, plausible Größe, unten ≤ Wert ≤ oben. */
export function pruefeMarktwert(roh: { wert: string; unten: string; oben: string }): MarktwertPruefung {
  const wertEur = liesEuro(roh.wert);
  const untenEur = liesEuro(roh.unten);
  const obenEur = liesEuro(roh.oben);
  if (wertEur === null || untenEur === null || obenEur === null) return { ok: false, grund: "zahl" };
  if ([wertEur, untenEur, obenEur].some((n) => n < MARKTWERT_MIN_EUR || n > MARKTWERT_MAX_EUR)) return { ok: false, grund: "bereich" };
  if (untenEur > wertEur || wertEur > obenEur) return { ok: false, grund: "reihenfolge" };
  return { ok: true, marktwert: { wertEur, untenEur, obenEur } };
}

/** Ab diesem Abstand zum Preis der Anzeige warnt die Seite des Prüfers vor einem Tippfehler. */
export const TIPPFEHLER_AB_PROZENT = 50;

export function weichtStarkAb(marktwertEur: number, anzeigePreisEur: number | null | undefined): boolean {
  if (anzeigePreisEur == null || !(anzeigePreisEur > 0)) return false;
  return (Math.abs(marktwertEur - anzeigePreisEur) / anzeigePreisEur) * 100 > TIPPFEHLER_AB_PROZENT;
}
