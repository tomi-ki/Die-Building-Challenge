import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DemoZugaenge, Zugang } from "./db.js";
import { pruefeGewichte, type Gewichte } from "./domain/score.js";
import { LOGIN_FORM, MAX_PASSWORT, MIN_PASSWORT } from "./konto/anmeldung.js";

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
  /** Zinssatz pro Jahr für die Kapitalbindung im Hausdossier (konfig/dossier.json). */
  kapitalbindungProzentPa: number;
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

/** Rechenannahmen für den Befund im Hausdossier. */
export function ladeKapitalbindung(datei = path.join(WURZEL, "konfig", "dossier.json")): number {
  const roh = JSON.parse(readFileSync(datei, "utf8")) as { kapitalbindung_prozent_pa?: unknown };
  const n = roh.kapitalbindung_prozent_pa;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > 20) {
    throw new Error("konfig/dossier.json: kapitalbindung_prozent_pa muss eine Zahl über 0 und höchstens 20 sein.");
  }
  return n;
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

function liesZugang(env: NodeJS.ProcessEnv, name: "MAKLER" | "PRUEFER", hinweise: string[]): Zugang | null {
  const login = env[`DEMO_${name}_LOGIN`]?.trim().toLowerCase() ?? "";
  const passwort = env[`DEMO_${name}_PASSWORT`] ?? "";
  if (!login && !passwort) return null;
  if (!LOGIN_FORM.test(login)) hinweise.push(`DEMO_${name}_LOGIN fehlt oder ist ungültig (3 bis 40 Zeichen: a-z, 0-9, Punkt, Strich).`);
  else if (!passwort) hinweise.push(`DEMO_${name}_PASSWORT fehlt.`);
  else if (passwort.length < MIN_PASSWORT) hinweise.push(`DEMO_${name}_PASSWORT ist zu kurz (mindestens ${MIN_PASSWORT} Zeichen).`);
  else if (passwort.length > MAX_PASSWORT) hinweise.push(`DEMO_${name}_PASSWORT ist zu lang (höchstens ${MAX_PASSWORT} Zeichen).`);
  else return { login, passwort };
  return null;
}

/**
 * Zugänge für Makler und Prüfer aus der Umgebung. Die Hinweise nennen nur, welche Angabe fehlt,
 * nie einen Wert. Ohne gültige Angaben gibt es kein Konto und damit keine Anmeldung.
 */
export function ladeDemoZugaenge(env: NodeJS.ProcessEnv = process.env): DemoZugaenge & { hinweise: string[] } {
  const hinweise: string[] = [];
  const makler = liesZugang(env, "MAKLER", hinweise);
  let pruefer = liesZugang(env, "PRUEFER", hinweise);
  if (makler && pruefer && makler.login === pruefer.login) {
    hinweise.push("DEMO_MAKLER_LOGIN und DEMO_PRUEFER_LOGIN müssen verschieden sein. Der Prüfer bekommt keinen Zugang.");
    pruefer = null;
  }
  return { makler, pruefer, hinweise };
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
    kapitalbindungProzentPa: ladeKapitalbindung(),
    ph: ladePhKonfig(env, port),
  };
}
