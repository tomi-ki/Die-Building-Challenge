import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pruefeGewichte, type Gewichte } from "./domain/score.js";

export const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Wohin der PriceHubble-Lauf geht und wie er sich verhält (ADR 0002). */
export interface PhKonfig {
  /** "nachbau" = die nachgebaute Seite im Repo. "echt" = dash.pricehubble.com, nur mit geprüftem Vertrag. */
  ziel: "nachbau" | "echt";
  basisUrl: string;
  /** Eigenes Browser-Profil. Dort liegt die Anmeldung des Konto-Inhabers, nie ein Passwort im Code. */
  profilOrdner: string;
  sichtbar: boolean;
  /** Probelauf: füllt das Formular aus und hält vor dem Anlegen an. */
  trocken: boolean;
  laeufeProTag: number;
  anmeldeWarteMs: number;
  exportWarteMs: number;
}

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
  ph: PhKonfig;
}

function zahl(roh: string | undefined, standard: number): number {
  if (roh === undefined || roh.trim() === "") return standard;
  const n = Number(roh);
  return Number.isFinite(n) && n >= 0 ? n : standard;
}

export function ladeGewichte(datei = path.join(WURZEL, "konfig", "gewichte.json")): Gewichte {
  return pruefeGewichte(JSON.parse(readFileSync(datei, "utf8")));
}

const ja = (roh: string | undefined): boolean => roh?.trim().toLowerCase() === "ja";

/**
 * Das echte Dash ist nur das Ziel, wenn beide Schalter stehen: PH_ZIEL=echt und
 * PH_VERTRAG_GEPRUEFT=ja. Sonst läuft alles gegen die nachgebaute Seite.
 */
export function ladePhKonfig(env: NodeJS.ProcessEnv, port: number): PhKonfig {
  const echt = env.PH_ZIEL?.trim() === "echt" && ja(env.PH_VERTRAG_GEPRUEFT);
  return {
    ziel: echt ? "echt" : "nachbau",
    basisUrl: echt ? "https://dash.pricehubble.com" : `http://127.0.0.1:${port}/ph-nachbau`,
    profilOrdner: echt ? path.join(WURZEL, ".pw-profile") : path.join(WURZEL, "data", "pw-nachbau"),
    // Am echten Dash meldet sich ein Mensch an und sieht zu: immer mit Fenster.
    sichtbar: echt || ja(env.PH_SICHTBAR),
    trocken: ja(env.PH_TROCKEN),
    // Standard 5 Zugriffe in 24 Stunden. Der Konto-Inhaber kann die Grenze für einen Tag anheben, höchstens auf 20.
    laeufeProTag: Math.min(Math.max(1, Math.round(zahl(env.PH_LAEUFE_PRO_TAG, 5))), 20),
    anmeldeWarteMs: 5 * 60 * 1000,
    exportWarteMs: 2 * 60 * 1000,
  };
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
    ph: ladePhKonfig(env, port),
  };
}
