import type { BereichKey } from "./bereiche.js";

/**
 * Ein Beleg bindet eine Aussage an die Anzeige:
 * - zitat:       wörtliche Stelle aus dem Anzeigentext
 * - bild:        Nummer eines übergebenen Bildes ("3")
 * - fehlt:       ein Suchwort, das im Text stehen müsste und nicht vorkommt
 * - motiv_fehlt: ein Fotomotiv, das fehlt (nur im Bereich Bildwelt; der Code
 *                kann Bildinhalte nicht nachprüfen, nur dass etwas genannt ist)
 */
export type BelegArt = "zitat" | "bild" | "fehlt" | "motiv_fehlt";

export interface Beleg {
  art: BelegArt;
  inhalt: string;
}

export interface BelegKontext {
  text: string;
  bildAnzahl: number;
}

/** Vereinheitlicht Text für den Vergleich: Kleinschreibung, einfache Leerzeichen, gerade Anführungszeichen. */
export function normalisiere(s: string): string {
  return s
    .toLowerCase()
    .replace(/[“”„‟«»"]/g, '"')
    .replace(/[‘’‚‛']/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function entkleide(s: string): string {
  return normalisiere(s)
    .replace(/^["'\s.…]+/, "")
    .replace(/["'\s.…]+$/, "");
}

export function pruefeBeleg(b: Beleg, bereich: BereichKey, k: BelegKontext): boolean {
  const text = normalisiere(k.text);
  switch (b.art) {
    case "zitat": {
      const zitat = entkleide(b.inhalt);
      return zitat.length >= 4 && text.includes(zitat);
    }
    case "bild": {
      if (!/^\d{1,2}$/.test(b.inhalt.trim())) return false;
      const n = Number(b.inhalt.trim());
      return n >= 1 && n <= k.bildAnzahl;
    }
    case "fehlt": {
      const wort = entkleide(b.inhalt);
      return wort.length >= 3 && !text.includes(wort);
    }
    case "motiv_fehlt":
      return bereich === "bildwelt" && k.bildAnzahl > 0 && entkleide(b.inhalt).length >= 3;
  }
}

export interface MitBelegen {
  bereich: BereichKey;
  belege: Beleg[];
}

/**
 * Streicht ungültige Belege. Ein Bereich ohne gültigen Beleg wird verworfen:
 * Seine Aussage erscheint nirgends und zählt nicht in den Score.
 */
export function filtereBereiche<T extends MitBelegen>(
  bereiche: T[],
  k: BelegKontext,
): { gueltig: T[]; verworfen: BereichKey[] } {
  const gueltig: T[] = [];
  const verworfen: BereichKey[] = [];
  for (const b of bereiche) {
    const belege = b.belege.filter((x) => pruefeBeleg(x, b.bereich, k));
    if (belege.length === 0) verworfen.push(b.bereich);
    else gueltig.push({ ...b, belege });
  }
  return { gueltig, verworfen };
}

/** Mehr als so viele nicht bewertete Bereiche: kein Ergebnis statt eines halben Berichts. */
export const MAX_VERWORFEN = 2;

export interface FrageMitBeleg {
  frage: string;
  beleg: Beleg;
}

/** So viele Fragen zeigt der Report höchstens. */
export const MAX_FRAGEN = 6;

/**
 * Behält nur Fragen mit gültigem Beleg. Ein fehlendes Fotomotiv taugt nicht als
 * Beleg für eine Frage, weil der Code es nicht nachprüfen kann.
 */
export function filtereFragen<T extends FrageMitBeleg>(fragen: T[], k: BelegKontext): T[] {
  const gesehen = new Set<string>();
  const gut: T[] = [];
  for (const f of fragen) {
    const schluessel = normalisiere(f.frage);
    if (schluessel.length < 10 || gesehen.has(schluessel)) continue;
    if (f.beleg.art === "motiv_fehlt" || !pruefeBeleg(f.beleg, "hard_facts", k)) continue;
    gesehen.add(schluessel);
    gut.push(f);
    if (gut.length === MAX_FRAGEN) break;
  }
  return gut;
}

/** Behält je Bildnummer den ersten Eintrag mit gültiger Nummer und Motiv, sortiert nach Nummer. */
export function filtereBildliste<T extends { nummer: number; motiv: string }>(bilder: T[], bildAnzahl: number): T[] {
  const nachNummer = new Map<number, T>();
  for (const b of bilder) {
    if (!Number.isInteger(b.nummer) || b.nummer < 1 || b.nummer > bildAnzahl) continue;
    if (b.motiv.trim().length < 2 || nachNummer.has(b.nummer)) continue;
    nachNummer.set(b.nummer, b);
  }
  return [...nachNummer.values()].sort((a, b) => a.nummer - b.nummer);
}
