import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pruefeGewichte, type Gewichte } from "./domain/score.js";

export const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export interface Konfig {
  host: "127.0.0.1";
  port: number;
  /** Adresse, unter der die Links in den Mails erreichbar sind. */
  basisUrl: string;
  datenOrdner: string;
  demoOrdner: string;
  modell: string;
  apiSchluesselDa: boolean;
  checksProStunde: number;
  abrufeProStunde: number;
  exposePreisEur: number;
  gewichte: Gewichte;
}

function zahl(roh: string | undefined, standard: number): number {
  if (roh === undefined || roh.trim() === "") return standard;
  const n = Number(roh);
  return Number.isFinite(n) && n >= 0 ? n : standard;
}

export function ladeGewichte(datei = path.join(WURZEL, "konfig", "gewichte.json")): Gewichte {
  return pruefeGewichte(JSON.parse(readFileSync(datei, "utf8")));
}

export function ladeKonfig(env: NodeJS.ProcessEnv = process.env): Konfig {
  const port = zahl(env.IMMOBOOST_PORT, 8810);
  return {
    host: "127.0.0.1", // nie 0.0.0.0: die Demo ist nur lokal erreichbar
    port,
    basisUrl: `http://127.0.0.1:${port}`,
    datenOrdner: path.join(WURZEL, "data"),
    demoOrdner: path.join(WURZEL, "demo"),
    modell: env.IMMOBOOST_MODELL?.trim() || "claude-opus-5-5",
    apiSchluesselDa: Boolean(env.ANTHROPIC_API_KEY?.trim()),
    checksProStunde: zahl(env.CHECKS_PRO_STUNDE, 5),
    abrufeProStunde: zahl(env.ABRUFE_PRO_STUNDE, 10),
    exposePreisEur: zahl(env.EXPOSE_PREIS_EUR, 0),
    gewichte: ladeGewichte(),
  };
}
