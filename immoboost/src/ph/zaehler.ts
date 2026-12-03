import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Zählt Zugriffe auf das echte Dash (ADR 0002, Regel 4). Die Liste liegt im Ordner des
// Browser-Profils und nicht in der Datenbank: "npm run demo:reset" löscht sie deshalb nicht.

const DATEI = "immoboost-laeufe.json";
const TAG_MS = 24 * 60 * 60 * 1000;

function lies(profilOrdner: string): string[] {
  const datei = path.join(profilOrdner, DATEI);
  if (!existsSync(datei)) return [];
  try {
    const roh: unknown = JSON.parse(readFileSync(datei, "utf8"));
    return Array.isArray(roh) ? roh.filter((x): x is string => typeof x === "string") : [];
  } catch {
    // Eine kaputte Liste zählt als voll: lieber kein Lauf als einer zu viel.
    return Array.from({ length: 99 }, () => new Date().toISOString());
  }
}

const frisch = (zeiten: string[], jetztMs: number): string[] =>
  zeiten.filter((z) => {
    const t = Date.parse(z);
    return Number.isFinite(t) && jetztMs - t < TAG_MS;
  });

/** Zugriffe auf das echte Dash in den letzten 24 Stunden: Läufe und Vermessungen. */
export function echteZugriffe24h(profilOrdner: string, jetztMs: number = Date.now()): number {
  return frisch(lies(profilOrdner), jetztMs).length;
}

/** Merkt einen Zugriff. Aufrufen, bevor der Browser startet. */
export function merkeEchtenZugriff(profilOrdner: string, jetztMs: number = Date.now()): void {
  mkdirSync(profilOrdner, { recursive: true });
  const zeiten = [...frisch(lies(profilOrdner), jetztMs), new Date(jetztMs).toISOString()];
  writeFileSync(path.join(profilOrdner, DATEI), JSON.stringify(zeiten, null, 2));
}
