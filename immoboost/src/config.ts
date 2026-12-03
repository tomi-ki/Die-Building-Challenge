import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DemoZugaenge, Zugang } from "./db.js";
import type { PreisAnnahmen } from "./domain/preisempfehlung.js";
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
  /**
   * true = Fotos einzeln und nacheinander übergeben, damit das Titelbild sicher zuerst ankommt (AK37).
   * false = alle in einem Stück, wie bis 0.7.0. Schalter: PH_FOTOS=zusammen.
   */
  fotosEinzeln: boolean;
}

/** Deckel und Preise der Bildwerkstatt (AK34, ADR 0010). */
export interface BilderKonfig {
  /** Höchstens so viele Higgsfield-Credits am Tag (BILDER_CREDITS_PRO_TAG). */
  creditsProTag: number;
  /** Höchstens so viele KI-Bilder je Dossier. Jede Erzeugung zählt, auch eine verworfene. */
  maxJeDossier: number;
  /** Modelle mit Name und Credits je Erzeugung (konfig/bilder.json). */
  modelle: Record<string, { name: string; credits: number }>;
}

export interface Konfig {
  host: "127.0.0.1";
  port: number;
  /** Adresse, unter der die Links in den Mails erreichbar sind. */
  basisUrl: string;
  /** Datenbank, Uploads, PDFs, Protokolle. Standard: data im Projekt, sonst der Ordner aus IMMOBOOST_DATEN. */
  datenOrdner: string;
  demoOrdner: string;
  /**
   * Schaulauf der Demo: Mit festen Antworten dauert ein Check unter einer Sekunde. Damit man die
   * Schritte sieht, hält der Lauf nach jedem echten Schritt kurz an, zusammen so lange (ms). 0 = aus.
   */
  demoPauseMs: number;
  modell: string;
  apiSchluesselDa: boolean;
  /** Wer bewertet und schreibt: die Claude-API oder die festen Demo-Antworten (Schalter IMMOBOOST_KI). */
  ki: "claude" | "attrappe";
  checksProStunde: number;
  abrufeProStunde: number;
  exposePreisEur: number;
  gewichte: Gewichte;
  /** Zinssatz pro Jahr für die Kapitalbindung im Hausdossier (konfig/dossier.json). */
  kapitalbindungProzentPa: number;
  /** Verhandlungspuffer und Rundung der Preisempfehlung im Hausdossier (konfig/dossier.json). */
  preisempfehlung: PreisAnnahmen;
  bilder: BilderKonfig;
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

/** Rechenannahmen der Preisempfehlung im Hausdossier (AK22). Nichts davon steht im Code. */
export function ladePreisAnnahmen(datei = path.join(WURZEL, "konfig", "dossier.json")): PreisAnnahmen {
  const roh = JSON.parse(readFileSync(datei, "utf8")) as { preisempfehlung?: { verhandlungspuffer_prozent?: unknown; rundung_eur?: unknown } };
  const puffer = roh.preisempfehlung?.verhandlungspuffer_prozent;
  const rundung = roh.preisempfehlung?.rundung_eur;
  if (typeof puffer !== "number" || !Number.isFinite(puffer) || puffer < 0 || puffer > 20) {
    throw new Error("konfig/dossier.json: preisempfehlung.verhandlungspuffer_prozent muss eine Zahl von 0 bis 20 sein.");
  }
  if (typeof rundung !== "number" || !Number.isInteger(rundung) || rundung < 1 || rundung > 10_000) {
    throw new Error("konfig/dossier.json: preisempfehlung.rundung_eur muss eine ganze Zahl von 1 bis 10000 sein.");
  }
  return { verhandlungspufferProzent: puffer, rundungEur: rundung };
}

/**
 * Echte KI oder feste Demo-Antworten? Ohne Schalter gilt: echt, sobald ein Schlüssel da ist.
 * IMMOBOOST_KI=attrappe erzwingt die festen Antworten auch mit Schlüssel, damit Demo-Läufe und das
 * Demo-Video nichts kosten und immer dieselben Werte zeigen. Ein unbekannter Wert bricht den Start ab:
 * Ein Tippfehler darf nicht still zu bezahlten Aufrufen führen. Die Meldung nennt nie den Schlüssel.
 */
export function waehleKi(env: NodeJS.ProcessEnv): "claude" | "attrappe" {
  const schalter = env.IMMOBOOST_KI?.trim().toLowerCase() ?? "";
  if (schalter !== "" && schalter !== "echt" && schalter !== "attrappe") {
    throw new Error("IMMOBOOST_KI kennt nur die Werte „echt“ und „attrappe“. Bitte berichtigen oder die Zeile leer lassen.");
  }
  if (schalter === "attrappe") return "attrappe";
  return env.ANTHROPIC_API_KEY?.trim() ? "claude" : "attrappe";
}

/** Deckel und Preise der Bildwerkstatt. Der Tagesdeckel kommt aus der Umgebung, der Rest aus konfig/bilder.json. */
export function ladeBilderKonfig(env: NodeJS.ProcessEnv = process.env, datei = path.join(WURZEL, "konfig", "bilder.json")): BilderKonfig {
  const roh = JSON.parse(readFileSync(datei, "utf8")) as { max_je_dossier?: unknown; modelle?: Record<string, { name?: unknown; credits?: unknown }> };
  const max = roh.max_je_dossier;
  if (typeof max !== "number" || !Number.isInteger(max) || max < 1 || max > 50) {
    throw new Error("konfig/bilder.json: max_je_dossier muss eine ganze Zahl von 1 bis 50 sein.");
  }
  const modelle: BilderKonfig["modelle"] = {};
  for (const [kennung, m] of Object.entries(roh.modelle ?? {})) {
    if (!/^[a-z0-9_]{2,40}$/.test(kennung) || typeof m.name !== "string" || typeof m.credits !== "number" || !(m.credits > 0) || m.credits > 50) {
      throw new Error(`konfig/bilder.json: Das Modell ${kennung} braucht einen Namen und Credits über 0.`);
    }
    modelle[kennung] = { name: m.name, credits: m.credits };
  }
  if (Object.keys(modelle).length === 0) throw new Error("konfig/bilder.json: Es ist kein Modell eingetragen.");
  // Ein Tippfehler darf den Deckel nicht aufheben: Unlesbares fällt auf den Standard, mehr als 1000 gibt es nicht.
  return { creditsProTag: Math.min(zahl(env.BILDER_CREDITS_PRO_TAG, 100), 1000), maxJeDossier: max, modelle };
}

const ja = (roh: string | undefined): boolean => roh?.trim().toLowerCase() === "ja";

/**
 * Das echte Dash ist nur das Ziel, wenn beide Schalter stehen: PH_ZIEL=echt und
 * PH_VERTRAG_GEPRUEFT=ja. Sonst läuft alles gegen die nachgebaute Seite.
 */
/**
 * Wo die Daten liegen. Ohne Schalter im Ordner data des Projekts. Mit IMMOBOOST_DATEN in einem eigenen
 * Ordner: So laufen zwei Server nebeneinander (zum Beispiel Probe und Demo), ohne sich Datenbank,
 * Uploads oder Browser-Profil zu teilen. Ein Pfad ohne Laufwerk gilt vom Projektordner aus.
 */
export function liesDatenOrdner(env: NodeJS.ProcessEnv): string {
  const roh = env.IMMOBOOST_DATEN?.trim() ?? "";
  return roh === "" ? path.join(WURZEL, "data") : path.resolve(WURZEL, roh);
}

export function ladePhKonfig(env: NodeJS.ProcessEnv, port: number, datenOrdner: string = liesDatenOrdner(env)): PhKonfig {
  const echt = env.PH_ZIEL?.trim() === "echt" && ja(env.PH_VERTRAG_GEPRUEFT);
  return {
    ziel: echt ? "echt" : "nachbau",
    basisUrl: echt ? "https://dash.pricehubble.com" : `http://127.0.0.1:${port}/ph-nachbau`,
    // Das Profil für das echte Dash bleibt, wo es ist: Dort liegt die Anmeldung des Konto-Inhabers.
    profilOrdner: echt ? path.join(WURZEL, ".pw-profile") : path.join(datenOrdner, "pw-nachbau"),
    // Am echten Dash meldet sich ein Mensch an und sieht zu: immer mit Fenster.
    sichtbar: echt || ja(env.PH_SICHTBAR),
    trocken: ja(env.PH_TROCKEN),
    // Standard 5 Zugriffe in 24 Stunden. Der Konto-Inhaber kann die Grenze für einen Tag anheben, höchstens auf 20.
    laeufeProTag: Math.min(Math.max(1, Math.round(zahl(env.PH_LAEUFE_PRO_TAG, 5))), 20),
    anmeldeWarteMs: 5 * 60 * 1000,
    exportWarteMs: 2 * 60 * 1000,
    fotosEinzeln: env.PH_FOTOS?.trim().toLowerCase() !== "zusammen",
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
  const datenOrdner = liesDatenOrdner(env);
  return {
    host: "127.0.0.1", // nie 0.0.0.0: die Demo ist nur lokal erreichbar
    port,
    basisUrl: `http://127.0.0.1:${port}`,
    datenOrdner,
    demoOrdner: path.join(WURZEL, "demo"),
    demoPauseMs: Math.min(Math.round(zahl(env.IMMOBOOST_DEMO_PAUSE_MS, 5000)), 60_000),
    modell: env.IMMOBOOST_MODELL?.trim() || "claude-opus-5-5",
    apiSchluesselDa: Boolean(env.ANTHROPIC_API_KEY?.trim()),
    ki: waehleKi(env),
    checksProStunde: zahl(env.CHECKS_PRO_STUNDE, 5),
    abrufeProStunde: zahl(env.ABRUFE_PRO_STUNDE, 10),
    exposePreisEur: zahl(env.EXPOSE_PREIS_EUR, 0),
    gewichte: ladeGewichte(),
    kapitalbindungProzentPa: ladeKapitalbindung(),
    preisempfehlung: ladePreisAnnahmen(),
    bilder: ladeBilderKonfig(env),
    ph: ladePhKonfig(env, port, datenOrdner),
  };
}
