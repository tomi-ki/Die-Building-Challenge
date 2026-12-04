import type { DatabaseSync } from "node:sqlite";
import {
  neueSchritte,
  pausenPlan,
  PLAN,
  prozent,
  restText,
  restzeit,
  SCHRITT_TEXT,
  teilZeile,
  KI_SCHRITTE,
  type Schritt,
  type SchrittStatus,
} from "../domain/fortschritt.js";
import type { LaufStatus } from "../domain/zustand.js";
import type { PhSchritt } from "../ph/treiber.js";
import { ladeVorgang, type Abhaengigkeiten } from "./dienst.js";
import { istAbbrechbar, ladeLaeufe, SCHRITT_ANLEGEN, type DossierTeile, type LaufAnsicht } from "./dossier.js";
import { ladeLauf } from "./lauf.js";

// Der Stand eines Laufs, wie ihn die Seite zeigt (AK25 bis AK28). Hier steht nur, was der Nutzer vor
// dem Ergebnis sehen darf: Schritte, Zähler, neutrale Fakten, Restzeit. Keine Punkte, kein Urteil.

export interface SchrittAnsicht {
  key: string;
  name: string;
  status: SchrittStatus;
  /** Was gerade geschieht. Nur beim laufenden Schritt. */
  zeile: string | null;
  fakten: string[];
  /** Grund, wenn der Schritt gescheitert ist. */
  fehler: string | null;
}

export interface LaufStand {
  status: LaufStatus;
  prozent: number;
  /** Restzeit in Worten. null, wenn der Lauf nicht mehr läuft. */
  rest: string | null;
  /** Derselbe Stand als ein Satz für Vorleseprogramme. Ändert sich nur, wenn sich der Schritt ändert. */
  live: string;
  schritte: SchrittAnsicht[];
  /** Die Schritte laufen als Schaulauf der Demo mit kurzen Pausen. Die Seite sagt das. */
  schaulauf: boolean;
}

const ZWECK: Record<string, string> = { bewerten: "gratis_check", schreiben: "neue_anzeige", nachher: "nachher_check" };

function median(werte: number[]): number | null {
  if (werte.length === 0) return null;
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

/**
 * Erwartete Dauer eines KI-Schritts: Median der letzten 10 echten Läufe dieses Zwecks aus ki_lauf.
 * Feste Demo-Antworten und abgebrochene Läufe zählen nicht. null = noch keine Messung.
 */
export function gemesseneDauerMs(db: DatabaseSync, zweck: string): number | null {
  const zeilen = db
    .prepare(
      "SELECT dauer_ms FROM ki_lauf WHERE zweck = ? AND modell <> 'attrappe' AND dauer_ms > 0 AND (stop_reason IS NULL OR stop_reason <> 'abgebrochen') ORDER BY id DESC LIMIT 10",
    )
    .all(zweck) as unknown as { dauer_ms: number }[];
  return median(zeilen.map((z) => z.dauer_ms));
}

/** Erwartete Dauer je Schritt: gemessen, wo es Messungen gibt, sonst der hinterlegte Erfahrungswert. */
function erwartung(d: Pick<Abhaengigkeiten, "db" | "konfig">, schritte: Schritt[], schaulauf: boolean): Record<string, number> {
  const plan = schritte.map((x) => x.key);
  if (schaulauf) return pausenPlan(plan, d.konfig.demoPauseMs);
  const e: Record<string, number> = {};
  for (const x of schritte) {
    const zweck = ZWECK[x.key];
    const gemessen = zweck ? gemesseneDauerMs(d.db, zweck) : null;
    let ms = gemessen ?? SCHRITT_TEXT[x.key]?.erwartetMs ?? 0;
    // Fotos: Die Dauer hängt an der Zahl, sobald sie bekannt ist.
    if (x.key === "fotos_laden" && x.teil) ms = 600 * x.teil.gesamt;
    if (x.key === "fotos_aufbereiten" && x.teil) ms = 150 * x.teil.gesamt;
    e[x.key] = ms;
  }
  return e;
}

/**
 * Der Stand als ein Satz für Vorleseprogramme: „Schritt 5 von 7: 8 Bereiche bewerten. Bereich 3 von 8: Bildwelt.“
 * Gibt es zum laufenden Schritt noch keinen Teilstand, endet der Satz nach dem Namen des Schritts.
 */
export function liveSatz(schritte: Schritt[], status: LaufStatus): string {
  if (status === "fertig") return "Fertig.";
  const nr = schritte.findIndex((x) => x.status === "laeuft" || x.status === "fehler");
  const hier = nr >= 0 ? schritte[nr]! : null;
  if (!hier) return "Einen Moment bitte.";
  const kopf = `Schritt ${nr + 1} von ${schritte.length}: ${SCHRITT_TEXT[hier.key]?.name ?? hier.key}`;
  if (hier.status === "fehler") return `${kopf} ist gescheitert.`;
  // teilZeile liefert null, solange die KI noch liest (0 von 8, noch kein Bereich). Gemessen am 04.12.2026:
  // Der Satz hieß dann „… 8 Bereiche bewerten. null.“ Manche Zeilen bringen ihren Punkt selbst mit.
  const zeile = KI_SCHRITTE.includes(hier.key) && hier.teil && hier.teil.gesamt > 0 ? teilZeile(hier.key, hier.teil) : null;
  return zeile ? `${kopf}. ${zeile}${/[.!?]$/.test(zeile) ? "" : "."}` : `${kopf}.`;
}

function baue(schritte: Schritt[], status: LaufStatus, erwartet: Record<string, number>, schaulauf: boolean, zeilen: Record<string, string> = {}): LaufStand {
  const laeuft = status === "laeuft";
  const ansicht: SchrittAnsicht[] = schritte.map((x) => ({
    key: x.key,
    name: SCHRITT_TEXT[x.key]?.name ?? x.key,
    // Nach dem Ende läuft nichts mehr: Ein Schritt, der noch "läuft" trägt, ist stehen geblieben.
    status: !laeuft && x.status === "laeuft" ? "offen" : x.status,
    zeile: laeuft && x.status === "laeuft" ? (teilZeile(x.key, x.teil) ?? zeilen[x.key] ?? SCHRITT_TEXT[x.key]?.zeile ?? null) : null,
    fakten: x.fakten,
    fehler: x.fehler,
  }));
  return {
    status,
    prozent: prozent(schritte),
    rest: laeuft ? restText(restzeit(schritte, erwartet, Date.now())) : null,
    live: liveSatz(schritte, status),
    schritte: ansicht,
    schaulauf,
  };
}

/** Stand des Gratis-Checks. null, wenn es zum Vorgang keinen Lauf gibt (alte Vorgänge, unbekannte Kennung). */
export function checkStand(d: Pick<Abhaengigkeiten, "db" | "konfig" | "pruefer">, id: string): LaufStand | null {
  const v = ladeVorgang(d.db, id);
  const lauf = v ? ladeLauf(d.db, id, "check") : null;
  if (!v || !lauf) return null;
  // Der Zustand des Vorgangs entscheidet: Steht das Ergebnis, ist der Lauf fertig, auch wenn seine letzte Meldung noch fehlt.
  const status: LaufStatus = v.zustand === "eingegeben" ? lauf.status : v.zustand === "kein_ergebnis" ? "fehler" : "fertig";
  const schaulauf = d.pruefer.name === "attrappe" && v.quelle === "demo" && d.konfig.demoPauseMs > 0;
  return baue(lauf.schritte, status, erwartung(d, lauf.schritte, schaulauf), schaulauf);
}

/** Stand der neuen Anzeige. null, wenn es keinen Lauf gibt. */
export function anzeigeStand(d: Pick<Abhaengigkeiten, "db" | "konfig" | "schreiber">, id: string): LaufStand | null {
  const v = ladeVorgang(d.db, id);
  const lauf = v ? ladeLauf(d.db, id, "anzeige") : null;
  if (!v || !lauf) return null;
  const status: LaufStatus = v.zustand === "anzeige_bezahlt" ? lauf.status : "fertig";
  const schaulauf = d.schreiber.name === "attrappe" && v.quelle === "demo" && d.konfig.demoPauseMs > 0;
  return baue(lauf.schritte, status, erwartung(d, lauf.schritte, schaulauf), schaulauf);
}

// Der Treiber meldet einen Schritt, sobald er getan ist. So heißen seine Meldungen in der Anzeige.
const PH_FERTIG: Record<string, string> = {
  formular_offen: "formular_offen",
  adresse: "adresse",
  angaben: "angaben",
  sterne: "sterne",
  fotos: "fotos",
  angelegt: "anlegen",
  dossier_offen: "anlegen",
  export: "export",
};

export interface DossierStand extends LaufStand {
  /** true, solange bei PriceHubble noch nichts angelegt ist (AK29). */
  abbrechbar: boolean;
  /**
   * true = Noch läuft kein Lauf: Der Vorgang wartet auf die Bildwerkstatt oder auf seinen Start (AK32).
   * Dann zeigt die Seite die Schritte ohne Balken, ohne Prozent und ohne Restzeit.
   */
  wartet: boolean;
}

/** Der Schritt der Bildwerkstatt steht vorn, wenn der Vorgang durch sie gegangen ist oder gerade auf sie wartet. */
const BILDER = "bilder";

function dossierSchritte(lauf: LaufAnsicht, mitFotos: boolean, mitBildern: boolean): Schritt[] {
  const nurExport = lauf.schritte.some((s) => s.name === "dossier_offen");
  const plan: readonly string[] = nurExport ? ["anlegen", "export"] : mitFotos ? PLAN.dossier : PLAN.dossierOhneFotos;
  const schritte = neueSchritte(mitBildern && !nurExport ? [BILDER, ...plan] : plan);
  // Die Bildwerkstatt ist abgeschlossen, sonst gäbe es keinen Lauf.
  const bilder = schritte.find((x) => x.key === BILDER);
  if (bilder) Object.assign(bilder, { status: "fertig", bis: lauf.gestartetAm });
  let zuletzt = lauf.gestartetAm;
  const getan = new Map<string, PhSchritt>();
  for (const s of lauf.schritte) {
    const key = PH_FERTIG[s.name];
    if (key && s.ok) getan.set(key, s);
  }
  for (const x of schritte) {
    const s = getan.get(x.key);
    if (!s) continue;
    Object.assign(x, { status: "fertig", von: zuletzt, bis: s.zeit });
    zuletzt = s.zeit;
  }
  const naechster = schritte.find((x) => x.status === "offen");
  if (naechster && lauf.status === "laeuft") Object.assign(naechster, { status: "laeuft", von: zuletzt });
  // Hat der Verkäufer selbst abgebrochen, ist kein Schritt gescheitert.
  if (naechster && lauf.status === "mensch_uebernimmt" && lauf.grund !== "abgebrochen") Object.assign(naechster, { status: "fehler", von: zuletzt, bis: lauf.beendetAm, fehler: lauf.grund ?? "fehler" });
  return schritte;
}

/** Erwartete Dauer der Schritte des Hausdossier-Laufs: Median der letzten fertigen Läufe gegen dasselbe Ziel, verteilt nach Erfahrung. */
function dossierErwartung(db: DatabaseSync, lauf: LaufAnsicht, schritte: Schritt[]): Record<string, number> {
  const zeilen = db
    .prepare("SELECT gestartet_am, beendet_am FROM ph_lauf WHERE status = 'fertig' AND ziel = ? AND beendet_am IS NOT NULL ORDER BY id DESC LIMIT 10")
    .all(lauf.ziel) as unknown as { gestartet_am: string; beendet_am: string }[];
  const gemessen = median(zeilen.map((z) => Date.parse(z.beendet_am) - Date.parse(z.gestartet_am)).filter((ms) => ms > 0));
  const basis = schritte.reduce((n, x) => n + (SCHRITT_TEXT[x.key]?.erwartetMs ?? 0), 0);
  const faktor = gemessen && basis > 0 ? gemessen / basis : 1;
  return Object.fromEntries(schritte.map((x) => [x.key, Math.round((SCHRITT_TEXT[x.key]?.erwartetMs ?? 0) * faktor)]));
}

/** Stand des Hausdossier-Laufs aus dem Protokoll in ph_lauf. null, wenn noch kein Lauf begonnen hat. */
export function dossierStand(d: Pick<DossierTeile, "db">, id: string): DossierStand | null {
  const v = ladeVorgang(d.db, id);
  const lauf = v ? (ladeLaeufe(d, id)[0] ?? null) : null;
  if (!v) return null;
  const bilderStand = (d.db.prepare("SELECT bilder_stand FROM dossier WHERE vorgang_id = ?").get(id) as { bilder_stand: string } | undefined)?.bilder_stand;
  if (!lauf) {
    // Noch kein Lauf: Der Vorgang wartet auf die Bildwerkstatt oder, mit fertigen Bildern, auf seinen Start.
    if (v.zustand !== "dossier_bezahlt" && v.zustand !== "bilder_fertig") return null;
    const schritte = neueSchritte([BILDER, ...(v.bildAnzahl > 0 ? PLAN.dossier : PLAN.dossierOhneFotos)]);
    Object.assign(schritte[0]!, v.zustand === "dossier_bezahlt" ? { status: "laeuft" } : { status: "fertig" });
    return { ...baue(schritte, "laeuft", {}, false), prozent: 0, rest: null, abbrechbar: false, wartet: true };
  }
  const schritte = dossierSchritte(lauf, v.bildAnzahl > 0, bilderStand === "freigegeben" || bilderStand === "ohne_ki");
  const status: LaufStatus = lauf.status === "laeuft" ? "laeuft" : lauf.status === "fertig" ? "fertig" : lauf.grund === "abgebrochen" ? "abgebrochen" : "fehler";
  // Wartet der Lauf auf die Anmeldung des Konto-Inhabers, sagt die Zeile das.
  const wartetAufAnmeldung = lauf.schritte.at(-1)?.name === "anmeldung";
  const zeilen = {
    ...(wartetAufAnmeldung ? { formular_offen: "Wir warten auf die Anmeldung bei PriceHubble." } : {}),
    ...(lauf.schritte.some((s) => s.name === SCHRITT_ANLEGEN) ? { anlegen: "Das Dossier wird angelegt." } : {}),
  };
  return { ...baue(schritte, status, dossierErwartung(d.db, lauf, schritte), false, zeilen), abbrechbar: istAbbrechbar(lauf), wartet: false };
}
