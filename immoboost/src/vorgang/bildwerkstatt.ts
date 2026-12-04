import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { jetzt } from "../db.js";
import { hellerUndKlarer } from "../bild/aufhellen.js";
import { pruefePlatz, runde, tagVon, type DeckelStand } from "../domain/bilddeckel.js";
import {
  aendereWahl,
  AUFHELLEN_MODELL,
  AUFHELLEN_NAME,
  baueGalerie,
  VERMERK,
  type GalerieAktion,
  type GalerieEintrag,
  type GalerieWahl,
  type KiBildArt,
  type KiBildKern,
  type KiBildStatus,
  type OriginalFoto,
  VERMERK_AUFGEHELLT,
} from "../domain/galerie.js";
import { baueBildauftrag, type Bildauftrag } from "../dossier/bildauftrag.js";
import { ANLEITUNGEN, type LeitfadenEinrichtung, type LeitfadenVergleich } from "../dossier/foto-leitfaden.js";
import { baueFotoListe } from "../dossier/vermarktung.js";
import type { DossierEingabe, PhTyp } from "../ph/felder.js";
import { alsDataAdresse, zeichneVermerk } from "../pdf/vermerk.js";
import { istVorgangsId, ladeAnzeigentext, ladeVorgang, leseZustand, setzeZustand, type Abhaengigkeiten } from "./dienst.js";

// Bildwerkstatt (AK32 bis AK39, ADR 0010): der Schritt des Prüfers zwischen Kauf und PriceHubble-Lauf.
// Die App erzeugt kein Bild. Eine Claude-Session bucht hier jede Erzeugung, erzeugt bei Higgsfield und
// liest das Ergebnis ein. Der Prüfer nimmt an oder verwirft, ordnet die Galerie und schließt ab.

export type BildTeile = Pick<Abhaengigkeiten, "db" | "konfig" | "log">;

export type BilderStand = "offen" | "freigegeben" | "ohne_ki";
/** lokal = auf diesem Rechner nur aufgehellt, ohne KI, ohne Buchung (0.9.0). */
export type KiBildHerkunft = "sitzung" | "hand" | "demo" | "lokal";

export interface KiBildAnsicht extends KiBildKern {
  breite: number;
  hoehe: number;
  modell: string;
  credits: number;
  herkunft: KiBildHerkunft;
  entschiedenDurch: string | null;
  entschiedenAm: string | null;
  erstelltAm: string;
}

const MAX_PIXEL = 60_000_000;
/** Eingelesene Bilder liegen als JPEG mit höchstens dieser langen Kante. Das ist die 2K-Ausgabe der Modelle. */
const MAX_KANTE = 2048;
export const MAX_KI_BILD_BYTES = 25 * 1024 * 1024;
const MAX_NOTIZ = 300;

const werkstattOrdner = (datenOrdner: string, id: string): string => path.join(datenOrdner, "bildwerkstatt", id);
const kiOrdner = (datenOrdner: string, id: string): string => path.join(werkstattOrdner(datenOrdner, id), "ki");
const galerieOrdner = (datenOrdner: string, id: string): string => path.join(werkstattOrdner(datenOrdner, id), "galerie");
export const auftragPfad = (datenOrdner: string, id: string): string => path.join(werkstattOrdner(datenOrdner, id), "auftrag.json");

/** In der Bildwerkstatt lässt sich nur arbeiten, solange der Vorgang auf sie wartet. */
const offen = (d: Pick<BildTeile, "db">, id: string): boolean => leseZustand(d.db, id) === "dossier_bezahlt";

// ---------- Deckel und Buch ----------

/** Stand des Deckels: Credits des Tages und Bilder dieses Dossiers. Stornierte Buchungen zählen nicht. */
export function deckelStand(d: Pick<BildTeile, "db" | "konfig">, vorgangId: string | null, zeit: Date = new Date()): DeckelStand {
  const tag = tagVon(zeit);
  const heute = d.db.prepare("SELECT COALESCE(SUM(credits), 0) AS summe FROM bild_buchung WHERE tag = ? AND status <> 'storniert'").get(tag) as { summe: number };
  const dossier = vorgangId
    ? (d.db.prepare("SELECT COUNT(*) AS n FROM bild_buchung WHERE vorgang_id = ? AND status <> 'storniert'").get(vorgangId) as { n: number }).n
    : 0;
  const verbraucht = runde(heute.summe);
  return {
    tag,
    verbrauchtHeute: verbraucht,
    deckelTag: d.konfig.bilder.creditsProTag,
    freiHeute: Math.max(0, runde(d.konfig.bilder.creditsProTag - verbraucht)),
    imDossier: dossier,
    maxJeDossier: d.konfig.bilder.maxJeDossier,
  };
}

export type BuchungErgebnis =
  | { ok: true; buchung: number; credits: number; stand: DeckelStand }
  | { ok: false; grund: "zustand" | "modell" | "credits" | "tagesdeckel" | "dossier_voll"; stand: DeckelStand };

/** Prüft den Platz und schreibt die Buchung in einem Zug, damit zwei gleichzeitige Buchungen den Deckel nicht reißen. */
function buche(d: BildTeile, id: string, modell: string, credits: number, status: "reserviert" | "eingelesen", zeit: Date): BuchungErgebnis {
  d.db.exec("BEGIN IMMEDIATE");
  try {
    const stand = deckelStand(d, id, zeit);
    const platz = pruefePlatz(stand, credits);
    if (!platz.ok) {
      d.db.exec("ROLLBACK");
      return { ok: false, grund: platz.grund, stand };
    }
    const r = d.db
      .prepare("INSERT INTO bild_buchung (vorgang_id, tag, modell, credits, status, erstellt_am) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, stand.tag, modell, credits, status, zeit.toISOString());
    d.db.exec("COMMIT");
    return { ok: true, buchung: Number(r.lastInsertRowid), credits, stand: deckelStand(d, id, zeit) };
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
}

/**
 * Vor jeder Erzeugung: Ist noch Platz? Wenn ja, ist die Erzeugung damit gebucht. Über dem Tagesdeckel oder
 * über der Grenze je Dossier gibt es keine Buchung, und ohne Buchung wird nichts eingelesen (AK34).
 */
export function bucheErzeugung(d: BildTeile, id: string, modell: string, o: { credits?: number; jetzt?: Date } = {}): BuchungErgebnis {
  const zeit = o.jetzt ?? new Date();
  if (!offen(d, id)) return { ok: false, grund: "zustand", stand: deckelStand(d, istVorgangsId(id) ? id : null, zeit) };
  const preis = Object.hasOwn(d.konfig.bilder.modelle, modell) ? d.konfig.bilder.modelle[modell]!.credits : null;
  if (preis === null) return { ok: false, grund: "modell", stand: deckelStand(d, id, zeit) };
  // Die Claude-Session darf den Preis melden, den Higgsfield vor der Erzeugung nennt. Billiger als hinterlegt wird nie gebucht.
  if (o.credits !== undefined && !(Number.isFinite(o.credits) && o.credits > 0 && o.credits <= 50)) return { ok: false, grund: "credits", stand: deckelStand(d, id, zeit) };
  const r = buche(d, id, modell, runde(Math.max(preis, o.credits ?? 0)), "reserviert", zeit);
  d.log(r.ok ? "bild_gebucht" : "bild_abgelehnt", { vorgang: id, modell, ...(r.ok ? { buchung: r.buchung, credits: r.credits } : { grund: r.grund }) });
  return r;
}

export type BuchungAendern = { ok: true } | { ok: false; grund: "unbekannt" | "status" };

function schliesseBuchung(d: BildTeile, buchung: number, status: "storniert" | "verworfen", notiz: string): BuchungAendern {
  if (!Number.isInteger(buchung)) return { ok: false, grund: "unbekannt" };
  const z = d.db.prepare("SELECT status FROM bild_buchung WHERE id = ?").get(buchung) as { status: string } | undefined;
  if (!z) return { ok: false, grund: "unbekannt" };
  const r = d.db
    .prepare("UPDATE bild_buchung SET status = ?, notiz = ? WHERE id = ? AND status = 'reserviert'")
    .run(status, notiz.replace(/\s+/g, " ").trim().slice(0, MAX_NOTIZ), buchung);
  if (Number(r.changes) === 0) return { ok: false, grund: "status" };
  d.log(`bild_${status}`, { buchung });
  return { ok: true };
}

/** Die Erzeugung ist gescheitert, Higgsfield hat nichts abgebucht: Die Buchung gibt ihren Platz wieder frei. */
export const storniere = (d: BildTeile, buchung: number, grund: string): BuchungAendern => schliesseBuchung(d, buchung, "storniert", grund);

/** Die Erzeugung ist bezahlt, das Bild taugt aber nicht (zum Beispiel: Haus verändert). Sie bleibt im Buch und zählt weiter. */
export const verwerfeBuchung = (d: BildTeile, buchung: number, grund: string): BuchungAendern => schliesseBuchung(d, buchung, "verworfen", grund);

// ---------- Einlesen ----------

export type BildZiel = { art: "aufgewertet" | "einrichtung"; bezug: number } | { art: "vorlage"; motiv: string };

const alsZiel = (p: BildZiel): BildZiel => (p.art === "vorlage" ? { art: "vorlage", motiv: p.motiv } : { art: p.art, bezug: p.bezug });
export type EinlesenGrund = "zustand" | "buchung" | "bezug" | "motiv" | "bild";
export type EinlesenErgebnis = { ok: true; kiId: number } | { ok: false; grund: EinlesenGrund };

/** Gibt es das Ziel? Ist- und Soll-Bild brauchen ein Foto der Anzeige, eine Vorlage ein Motiv mit Beispielbild. */
function zielStimmt(d: Pick<BildTeile, "db">, id: string, ziel: BildZiel): "bezug" | "motiv" | null {
  if (ziel.art !== "vorlage") {
    const da = Number.isInteger(ziel.bezug) && d.db.prepare("SELECT 1 AS da FROM bild WHERE vorgang_id = ? AND nummer = ?").get(id, ziel.bezug);
    return da ? null : "bezug";
  }
  return Object.hasOwn(ANLEITUNGEN, ziel.motiv) && ANLEITUNGEN[ziel.motiv]!.beispiel !== null ? null : "motiv";
}

/** Prüft die Datei am Inhalt und bringt sie auf ein einheitliches Format. null = kein lesbares Bild. */
async function bereiteAuf(daten: Buffer): Promise<{ jpeg: Buffer; breite: number; hoehe: number } | null> {
  if (daten.length === 0 || daten.length > MAX_KI_BILD_BYTES) return null;
  try {
    const r = await sharp(daten, { limitInputPixels: MAX_PIXEL })
      .rotate()
      .resize({ width: MAX_KANTE, height: MAX_KANTE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
    return { jpeg: r.data, breite: r.info.width, hoehe: r.info.height };
  } catch {
    return null;
  }
}

function speichere(d: BildTeile, id: string, p: { ziel: BildZiel; jpeg: Buffer; breite: number; hoehe: number; modell: string; credits: number; herkunft: KiBildHerkunft; buchung: number | null }): number {
  const ordner = kiOrdner(d.konfig.datenOrdner, id);
  mkdirSync(ordner, { recursive: true });
  const datei = `${randomBytes(8).toString("hex")}.jpg`;
  writeFileSync(path.join(ordner, datei), p.jpeg);
  const r = d.db
    .prepare(
      `INSERT INTO ki_bild (vorgang_id, art, bezug_bild, motiv, datei, breite, hoehe, modell, credits, herkunft, buchung_id, erstellt_am)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, p.ziel.art, p.ziel.art !== "vorlage" ? p.ziel.bezug : null, p.ziel.art === "vorlage" ? p.ziel.motiv : null, datei, p.breite, p.hoehe, p.modell, p.credits, p.herkunft, p.buchung, jetzt());
  return Number(r.lastInsertRowid);
}

/**
 * Liest ein fertiges Bild der Claude-Session ein. Das geht nur gegen eine freie Buchung desselben Vorgangs.
 * Eine abgelehnte Datei verbraucht die Buchung nicht.
 */
export async function liesBildEin(d: BildTeile, id: string, p: { buchung: number; daten: Buffer } & BildZiel): Promise<EinlesenErgebnis> {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  const buchung = d.db.prepare("SELECT vorgang_id, modell, credits, status FROM bild_buchung WHERE id = ?").get(Number.isInteger(p.buchung) ? p.buchung : -1) as
    | { vorgang_id: string; modell: string; credits: number; status: string }
    | undefined;
  if (!buchung || buchung.vorgang_id !== id || buchung.status !== "reserviert") return { ok: false, grund: "buchung" };
  const ziel = alsZiel(p);
  const falsch = zielStimmt(d, id, ziel);
  if (falsch) return { ok: false, grund: falsch };
  const bild = await bereiteAuf(p.daten);
  if (!bild) return { ok: false, grund: "bild" };
  // Die Aufbereitung dauert. Inzwischen kann der Prüfer abgeschlossen oder ein zweiter Aufruf die Buchung genommen haben.
  d.db.exec("BEGIN IMMEDIATE");
  try {
    const frei = d.db.prepare("UPDATE bild_buchung SET status = 'eingelesen' WHERE id = ? AND status = 'reserviert'").run(p.buchung);
    if (Number(frei.changes) === 0 || !offen(d, id)) {
      d.db.exec("ROLLBACK");
      return { ok: false, grund: Number(frei.changes) === 0 ? "buchung" : "zustand" };
    }
    const kiId = speichere(d, id, { ziel, ...bild, modell: buchung.modell, credits: buchung.credits, herkunft: "sitzung", buchung: p.buchung });
    d.db.exec("COMMIT");
    d.log("bild_eingelesen", { vorgang: id, ki_bild: kiId, art: ziel.art, modell: buchung.modell });
    return { ok: true, kiId };
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
}

export type HandErgebnis = { ok: true; kiId: number } | { ok: false; grund: EinlesenGrund | "credits" | "tagesdeckel" | "dossier_voll" };

/**
 * Ausweg ohne Claude-Session: Der Prüfer hat ein KI-Bild selbst erzeugt und lädt es hoch. Es bucht sich
 * selbst und läuft damit durch denselben Deckel. Auch dieses Bild ist ein KI-Bild und trägt den Vermerk.
 */
export async function nimmHandBild(d: BildTeile, id: string, p: { daten: Buffer; modell: string; credits: number } & BildZiel): Promise<HandErgebnis> {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  if (!(Number.isFinite(p.credits) && p.credits >= 0 && p.credits <= 50)) return { ok: false, grund: "credits" };
  const ziel = alsZiel(p);
  const falsch = zielStimmt(d, id, ziel);
  if (falsch) return { ok: false, grund: falsch };
  const bild = await bereiteAuf(p.daten);
  if (!bild) return { ok: false, grund: "bild" };
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  const modell = p.modell.replace(/\s+/g, " ").trim().slice(0, 60) || "von Hand";
  const b = buche(d, id, modell, runde(p.credits), "eingelesen", new Date());
  if (!b.ok) return { ok: false, grund: b.grund === "tagesdeckel" || b.grund === "dossier_voll" ? b.grund : "zustand" };
  const kiId = speichere(d, id, { ziel, ...bild, modell, credits: b.credits, herkunft: "hand", buchung: b.buchung });
  d.log("bild_von_hand", { vorgang: id, ki_bild: kiId, art: ziel.art });
  return { ok: true, kiId };
}

export type AufhellenErgebnis = { ok: true; anzahl: number } | { ok: false; grund: "zustand" };

/**
 * Ist-Fassung für jedes Foto der Anzeige (0.9.0): dasselbe Foto, nur heller und kontrastreicher. Gerechnet wird
 * auf diesem Rechner, ohne KI, ohne Credits und ohne Buchung: Der Deckel bleibt unberührt. Ein Foto, das schon
 * eine solche Fassung hat, bekommt keine zweite. Über jede Fassung entscheidet der Prüfer wie über jedes Bild.
 */
export async function hellAlleAuf(d: BildTeile, id: string): Promise<AufhellenErgebnis> {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  const schonDa = new Set((d.db.prepare("SELECT bezug_bild FROM ki_bild WHERE vorgang_id = ? AND herkunft = 'lokal'").all(id) as { bezug_bild: number }[]).map((z) => z.bezug_bild));
  let anzahl = 0;
  for (const o of ladeOriginale(d, id)) {
    if (schonDa.has(o.nummer)) continue;
    const pfad = path.join(d.konfig.datenOrdner, "uploads", id, o.datei);
    if (!existsSync(pfad)) continue;
    let bild: Awaited<ReturnType<typeof bereiteAuf>> = null;
    try {
      bild = await bereiteAuf((await hellerUndKlarer(readFileSync(pfad))).daten);
    } catch {
      bild = null;
    }
    // Das Rechnen dauert. Inzwischen kann der Prüfer abgeschlossen haben.
    if (!bild || !offen(d, id)) continue;
    speichere(d, id, { ziel: { art: "aufgewertet", bezug: o.nummer }, ...bild, modell: AUFHELLEN_MODELL, credits: 0, herkunft: "lokal", buchung: null });
    anzahl++;
  }
  d.log("bilder_aufgehellt", { vorgang: id, anzahl });
  return { ok: true, anzahl };
}

interface DemoManifest {
  bilder?: { datei?: unknown; art?: unknown; bezug?: unknown; motiv?: unknown; modell?: unknown }[];
}

export const demoBilderOrdner = (demoOrdner: string): string => path.join(demoOrdner, "bildwerkstatt");

export type DemoErgebnis = { ok: true; anzahl: number } | { ok: false; grund: "zustand" | "keine_demo" | "schon_da" | "dossier_voll" };

/**
 * Lädt den festen Satz erzeugter Bilder der Beispiel-Anzeige aus dem Repo (AK39). Dabei wird nichts erzeugt:
 * Jedes Bild bucht 0 Credits. Die Bilder zählen aber als KI-Bilder des Dossiers und warten auf die
 * Entscheidung des Prüfers wie jedes andere.
 */
export async function ladeDemoBilder(d: BildTeile, id: string): Promise<DemoErgebnis> {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  const ordner = demoBilderOrdner(d.konfig.demoOrdner);
  const manifest = path.join(ordner, "bilder.json");
  if (ladeVorgang(d.db, id)?.quelle !== "demo" || !existsSync(manifest)) return { ok: false, grund: "keine_demo" };
  if (d.db.prepare("SELECT 1 AS da FROM ki_bild WHERE vorgang_id = ? AND herkunft = 'demo' LIMIT 1").get(id)) return { ok: false, grund: "schon_da" };
  const eintraege = (JSON.parse(readFileSync(manifest, "utf8")) as DemoManifest).bilder ?? [];
  const stand = deckelStand(d, id);
  if (stand.imDossier + eintraege.length > stand.maxJeDossier) return { ok: false, grund: "dossier_voll" };
  let anzahl = 0;
  for (const e of eintraege) {
    if (typeof e.datei !== "string" || !/^[a-z0-9-]+\.jpg$/.test(e.datei) || typeof e.modell !== "string") continue;
    const ziel: BildZiel | null =
      e.art === "aufgewertet" && typeof e.bezug === "number" ? { art: "aufgewertet", bezug: e.bezug } : e.art === "vorlage" && typeof e.motiv === "string" ? { art: "vorlage", motiv: e.motiv } : null;
    if (!ziel || zielStimmt(d, id, ziel)) continue;
    const bild = await bereiteAuf(readFileSync(path.join(ordner, e.datei)));
    if (!bild) continue;
    const b = buche(d, id, e.modell, 0, "eingelesen", new Date());
    if (!b.ok) break;
    speichere(d, id, { ziel, ...bild, modell: e.modell, credits: 0, herkunft: "demo", buchung: b.buchung });
    anzahl += 1;
  }
  d.log("bild_demo_geladen", { vorgang: id, anzahl });
  return { ok: true, anzahl };
}

// ---------- Ansicht und Entscheidungen des Prüfers ----------

interface KiZeile {
  id: number;
  art: KiBildArt;
  bezug_bild: number | null;
  motiv: string | null;
  datei: string;
  breite: number;
  hoehe: number;
  modell: string;
  credits: number;
  herkunft: KiBildHerkunft;
  status: KiBildStatus;
  entschieden_durch: string | null;
  entschieden_am: string | null;
  erstellt_am: string;
}

/** Alle KI-Bilder eines Vorgangs in der Reihenfolge, in der sie kamen. */
export function ladeKiBilder(d: Pick<BildTeile, "db">, id: string): KiBildAnsicht[] {
  if (!istVorgangsId(id)) return [];
  const zeilen = d.db.prepare("SELECT * FROM ki_bild WHERE vorgang_id = ? ORDER BY id").all(id) as unknown as KiZeile[];
  return zeilen.map((z) => ({
    id: z.id,
    art: z.art,
    bezugBild: z.bezug_bild,
    motiv: z.motiv,
    datei: z.datei,
    breite: z.breite,
    hoehe: z.hoehe,
    modell: z.modell,
    credits: z.credits,
    herkunft: z.herkunft,
    status: z.status,
    entschiedenDurch: z.entschieden_durch,
    entschiedenAm: z.entschieden_am,
    erstelltAm: z.erstellt_am,
  }));
}

/** Der Pfad eines eingelesenen KI-Bildes. Das Bild muss zum Vorgang gehören. */
export function kiBildPfad(d: Pick<BildTeile, "db" | "konfig">, id: string, kiId: number): string | null {
  if (!istVorgangsId(id) || !Number.isInteger(kiId)) return null;
  const z = d.db.prepare("SELECT datei FROM ki_bild WHERE id = ? AND vorgang_id = ?").get(kiId, id) as { datei: string } | undefined;
  if (!z) return null;
  const pfad = path.join(kiOrdner(d.konfig.datenOrdner, id), z.datei);
  return existsSync(pfad) ? pfad : null;
}

export type Entscheidung = { ok: true } | { ok: false; grund: "zustand" | "unbekannt" };

/**
 * Der Prüfer nimmt ein KI-Bild an oder verwirft es. Je Originalfoto und je Motiv gilt höchstens ein
 * angenommenes Bild: Wer ein zweites annimmt, verwirft damit das erste.
 */
export function entscheide(d: BildTeile, id: string, kiId: number, durch: string, entscheidung: "angenommen" | "verworfen"): Entscheidung {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  const z = d.db.prepare("SELECT art, bezug_bild, motiv FROM ki_bild WHERE id = ? AND vorgang_id = ?").get(Number.isInteger(kiId) ? kiId : -1, id) as
    | { art: KiBildArt; bezug_bild: number | null; motiv: string | null }
    | undefined;
  if (!z) return { ok: false, grund: "unbekannt" };
  const zeit = jetzt();
  d.db.exec("BEGIN");
  try {
    if (entscheidung === "angenommen") {
      d.db
        .prepare(
          "UPDATE ki_bild SET status = 'verworfen', entschieden_durch = ?, entschieden_am = ? WHERE vorgang_id = ? AND id <> ? AND status = 'angenommen' AND art = ? AND bezug_bild IS ? AND motiv IS ?",
        )
        .run(durch, zeit, id, kiId, z.art, z.bezug_bild, z.motiv);
    }
    d.db.prepare("UPDATE ki_bild SET status = ?, entschieden_durch = ?, entschieden_am = ? WHERE id = ?").run(entscheidung, durch, zeit, kiId);
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("bild_entschieden", { vorgang: id, ki_bild: kiId, entscheidung });
  return { ok: true };
}

interface BilderZeile {
  bilder_stand: BilderStand;
  galerie_json: string | null;
}

const ladeOriginale = (d: Pick<BildTeile, "db">, id: string): (OriginalFoto & { breite: number; hoehe: number })[] =>
  d.db.prepare("SELECT nummer, datei, breite, hoehe FROM bild WHERE vorgang_id = ? ORDER BY nummer").all(id) as unknown as (OriginalFoto & { breite: number; hoehe: number })[];

function leseWahl(roh: string | null): GalerieWahl | null {
  if (!roh) return null;
  try {
    const w = JSON.parse(roh) as Partial<GalerieWahl>;
    const zahlen = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n): n is number => Number.isInteger(n)) : []);
    return { reihenfolge: zahlen(w.reihenfolge), ohne: zahlen(w.ohne) };
  } catch {
    return null;
  }
}

/**
 * streng = true gilt für alles, was das Haus verlässt (Upload, Dossier): KI-Bilder nur, wenn der Prüfer
 * die Bilder freigegeben hat. Ohne streng zeigt die Galerie dem Prüfer vor dem Abschluss, was er freigäbe.
 */
function galerie(d: Pick<BildTeile, "db">, id: string, streng: boolean): GalerieEintrag[] {
  const z = d.db.prepare("SELECT bilder_stand, galerie_json FROM dossier WHERE vorgang_id = ?").get(id) as BilderZeile | undefined;
  const stand = z?.bilder_stand ?? "offen";
  const mitKi = stand === "freigegeben" || (!streng && stand === "offen" && offen(d, id));
  return baueGalerie({ originale: ladeOriginale(d, id), kiBilder: ladeKiBilder(d, id), wahl: leseWahl(z?.galerie_json ?? null), mitKi });
}

/** Die Galerie, wie sie nach heutigem Stand hochgeladen würde, das Titelbild zuerst (AK36). */
export const ladeGalerie = (d: Pick<BildTeile, "db">, id: string): GalerieEintrag[] => galerie(d, id, false);

/** Die Galerie, wie sie das Haus verlässt. Vor dem Abschluss der Bildwerkstatt enthält sie nur Originale. */
export const ladeFreigegebeneGalerie = (d: Pick<BildTeile, "db">, id: string): GalerieEintrag[] => galerie(d, id, true);

/** Die Nummern der Fotos, die der Prüfer aus der Galerie genommen hat. */
export function ladeHerausgenommene(d: Pick<BildTeile, "db">, id: string): number[] {
  const z = d.db.prepare("SELECT galerie_json FROM dossier WHERE vorgang_id = ?").get(id) as { galerie_json: string | null } | undefined;
  return leseWahl(z?.galerie_json ?? null)?.ohne ?? [];
}

export type GalerieAendern = { ok: true } | { ok: false; grund: "zustand" };

/** Ein Handgriff des Prüfers an der Reihenfolge der Galerie. */
export function aendereGalerie(d: BildTeile, id: string, nummer: number, aktion: GalerieAktion): GalerieAendern {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  const z = d.db.prepare("SELECT galerie_json FROM dossier WHERE vorgang_id = ?").get(id) as { galerie_json: string | null } | undefined;
  if (!z) return { ok: false, grund: "zustand" };
  const neu = aendereWahl(leseWahl(z.galerie_json), ladeOriginale(d, id), nummer, aktion);
  d.db.prepare("UPDATE dossier SET galerie_json = ? WHERE vorgang_id = ?").run(JSON.stringify(neu), id);
  return { ok: true };
}

// ---------- Auftrag, Abschluss, Upload ----------

function typAus(e: DossierEingabe | null): PhTyp | null {
  const wert = e?.felder.find((x) => x.feld === "typ")?.wert;
  return wert === "Haus" || wert === "Wohnung" ? wert : null;
}

/** Der Bildauftrag nach heutigem Stand (AK33). null, wenn es zum Vorgang kein Dossier gibt. */
export function baueAuftrag(d: Pick<BildTeile, "db" | "konfig">, id: string): Bildauftrag | null {
  const v = ladeVorgang(d.db, id);
  const z = v ? (d.db.prepare("SELECT eingabe_json FROM dossier WHERE vorgang_id = ?").get(id) as { eingabe_json: string } | undefined) : undefined;
  if (!v || !z) return null;
  const bilder = v.bewertung?.bilder ?? [];
  const fotos = baueFotoListe({ typ: typAus(JSON.parse(z.eingabe_json) as DossierEingabe), text: ladeAnzeigentext(d.db, id) ?? "", bilder });
  return baueBildauftrag({
    vorgang: id,
    titel: v.eckdaten?.titel ?? null,
    bilder,
    fotos,
    originale: ladeOriginale(d, id).map((o) => ({ nummer: o.nummer, pfad: path.join(d.konfig.datenOrdner, "uploads", id, o.datei), breite: o.breite, hoehe: o.hoehe })),
  });
}

/** Schreibt den Bildauftrag als Datei für die Claude-Session. Mit dem Kauf und bei jedem Abruf neu. */
export function schreibeAuftrag(d: Pick<BildTeile, "db" | "konfig">, id: string): Bildauftrag | null {
  const auftrag = baueAuftrag(d, id);
  if (!auftrag) return null;
  const datei = auftragPfad(d.konfig.datenOrdner, id);
  mkdirSync(path.dirname(datei), { recursive: true });
  writeFileSync(datei, JSON.stringify({ ...auftrag, deckel: deckelStand(d, id), modelle: d.konfig.bilder.modelle, geschrieben_am: jetzt() }, null, 2));
  return auftrag;
}

/**
 * Legt die Dateien für den Upload an, nummeriert in der Reihenfolge der Galerie, und liefert ihre Pfade.
 * Eine mit KI aufgewertete Fassung bekommt dabei ihren Vermerk ins Bild, eine nur aufgehellte nicht: Sie ist
 * kein KI-Bild. Der Ordner entsteht jedes Mal neu:
 * Dort liegt nie etwas, das nicht zur Galerie gehört.
 */
export async function bereiteGalerieVor(d: Pick<BildTeile, "db" | "konfig">, id: string): Promise<string[]> {
  const ordner = galerieOrdner(d.konfig.datenOrdner, id);
  rmSync(ordner, { recursive: true, force: true });
  const eintraege = ladeFreigegebeneGalerie(d, id);
  if (eintraege.length === 0) return [];
  mkdirSync(ordner, { recursive: true });
  const pfade: string[] = [];
  for (const [i, e] of eintraege.entries()) {
    const nr = String(i + 1).padStart(2, "0");
    if (e.quelle === "original") {
      const quelle = path.join(d.konfig.datenOrdner, "uploads", id, e.datei);
      if (!existsSync(quelle)) continue;
      const ziel = path.join(ordner, `${nr}-foto-${e.nummer}${path.extname(e.datei).toLowerCase() || ".jpg"}`);
      copyFileSync(quelle, ziel);
      pfade.push(ziel);
    } else {
      const quelle = path.join(kiOrdner(d.konfig.datenOrdner, id), e.datei);
      if (!existsSync(quelle)) continue;
      if (e.nurAufgehellt) {
        const ziel = path.join(ordner, `${nr}-foto-${e.nummer}-aufgehellt.jpg`);
        copyFileSync(quelle, ziel);
        pfade.push(ziel);
        continue;
      }
      const ziel = path.join(ordner, `${nr}-foto-${e.nummer}-ki-aufgewertet.jpg`);
      writeFileSync(ziel, await zeichneVermerk(readFileSync(quelle), VERMERK.aufgewertet));
      pfade.push(ziel);
    }
  }
  return pfade;
}

export type Abschluss = { ok: true } | { ok: false; grund: "zustand" | "offen" };

/**
 * Der Prüfer schließt die Bildwerkstatt ab (AK32): mit den angenommenen KI-Bildern oder ganz ohne.
 * Freigeben geht nur, wenn über jedes eingelesene Bild entschieden ist. Danach steht die Auswahl fest,
 * und der Vorgang ist bereit für den PriceHubble-Lauf.
 */
export async function schliesseBildwerkstatt(d: BildTeile, id: string, durch: string, modus: Exclude<BilderStand, "offen">): Promise<Abschluss> {
  if (!offen(d, id)) return { ok: false, grund: "zustand" };
  if (modus === "freigegeben" && d.db.prepare("SELECT 1 AS da FROM ki_bild WHERE vorgang_id = ? AND status = 'offen' LIMIT 1").get(id)) {
    return { ok: false, grund: "offen" };
  }
  const zeit = jetzt();
  d.db.exec("BEGIN");
  try {
    d.db.prepare("UPDATE dossier SET bilder_stand = ?, bilder_durch = ?, bilder_am = ?, geaendert_am = ? WHERE vorgang_id = ?").run(modus, durch, zeit, zeit, id);
    setzeZustand(d.db, id, "bilder_fertig");
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  // Der Ordner mit den Upload-Dateien liegt ab jetzt bereit, auch für einen Upload von Hand.
  await bereiteGalerieVor(d, id);
  d.log("bildwerkstatt_fertig", { vorgang: id, modus });
  return { ok: true };
}

export interface WartenderVorgang {
  id: string;
  titel: string | null;
  bezahltAm: string;
  fotos: number;
  kiBilder: number;
}

/** Vorgänge, die auf die Bildwerkstatt warten, der älteste zuerst. */
export function listeWartende(d: Pick<BildTeile, "db">): WartenderVorgang[] {
  const zeilen = d.db
    .prepare(
      `SELECT v.id, x.erstellt_am, a.eckdaten_json,
              (SELECT COUNT(*) FROM bild b WHERE b.vorgang_id = v.id) AS fotos,
              (SELECT COUNT(*) FROM ki_bild k WHERE k.vorgang_id = v.id) AS ki
         FROM vorgang v JOIN dossier x ON x.vorgang_id = v.id JOIN anzeige a ON a.vorgang_id = v.id
        WHERE v.zustand = 'dossier_bezahlt' ORDER BY x.erstellt_am`,
    )
    .all() as unknown as { id: string; erstellt_am: string; eckdaten_json: string | null; fotos: number; ki: number }[];
  return zeilen.map((z) => ({
    id: z.id,
    titel: z.eckdaten_json ? ((JSON.parse(z.eckdaten_json) as { titel?: string | null }).titel ?? null) : null,
    bezahltAm: z.erstellt_am,
    fotos: z.fotos,
    kiBilder: z.ki,
  }));
}

// ---------- Bilder für das Dossier ----------

/** Ein Foto der Galerie für die eigene Galerie-Seite des Hausdossiers (AK49). */
export interface GalerieFoto {
  bild: string;
  motiv: string;
  /** Vermerk am Bild, wenn es nachbearbeitet ist. null = Original. */
  vermerk: string | null;
}

export interface DossierBilder {
  /** Das erste Bild der Galerie für das Deckblatt. null ohne Fotos. */
  titelbild: { bild: string; ki: boolean } | null;
  /** Alle Fotos der Galerie in ihrer Reihenfolge, das Titelbild zuerst. */
  galerie: GalerieFoto[];
  vergleiche: LeitfadenVergleich[];
  /** Angenommene Beispielbilder je Motiv-Kennung. */
  beispiele: Map<string, { bild: string; modell: string }>;
  /** Ist und Soll je Foto mit angenommenem Einrichtungsvorschlag. */
  einrichtungen: LeitfadenEinrichtung[];
}

/**
 * Die Bilder des Hausdossiers als data-Adressen: Titelbild, Vorher und Nachher je aufgewertetem Foto der
 * Galerie und die angenommenen Beispielbilder. KI-Bilder gibt es nur, wenn der Prüfer sie freigegeben hat.
 * Ob das Titelbild aufgewertet ist, steht dabei: Das Deckblatt setzt dann den Vermerk ans Bild.
 */
export async function ladeDossierBilder(d: Pick<BildTeile, "db" | "konfig">, id: string): Promise<DossierBilder> {
  const uploads = path.join(d.konfig.datenOrdner, "uploads", id);
  const ki = kiOrdner(d.konfig.datenOrdner, id);
  const original = new Map(ladeOriginale(d, id).map((o) => [o.nummer, o]));
  const kiBilder = new Map(ladeKiBilder(d, id).map((k) => [k.id, k]));
  const modellName = (kennung: string): string => (kennung === AUFHELLEN_MODELL ? AUFHELLEN_NAME : (d.konfig.bilder.modelle[kennung]?.name ?? kennung));
  const lies = (pfad: string): Buffer | null => (existsSync(pfad) ? readFileSync(pfad) : null);
  const info = new Map((ladeVorgang(d.db, id)?.bewertung?.bilder ?? []).map((b) => [b.nummer, b.motiv]));

  const galerieBilder = ladeFreigegebeneGalerie(d, id);
  let titelbild: DossierBilder["titelbild"] = null;
  const erstes = galerieBilder[0];
  if (erstes) {
    const roh = lies(erstes.quelle === "aufgewertet" ? path.join(ki, erstes.datei) : path.join(uploads, erstes.datei));
    // Das Deckblatt beschneidet das Bild. Der Vermerk steht dort deshalb als Text am Bild, nicht im Bild.
    if (roh) titelbild = { bild: await alsDataAdresse(roh, 1600), ki: erstes.quelle === "aufgewertet" && !erstes.nurAufgehellt };
  }

  // Die Galerie-Seite beschneidet jedes Foto auf dasselbe Format. Der Vermerk steht deshalb als Text am Bild.
  const galerie: GalerieFoto[] = [];
  for (const e of galerieBilder) {
    const roh = lies(e.quelle === "aufgewertet" ? path.join(ki, e.datei) : path.join(uploads, e.datei));
    if (!roh) continue;
    galerie.push({
      bild: await alsDataAdresse(roh, 900),
      motiv: info.get(e.nummer) ?? "Foto der Anzeige",
      vermerk: e.quelle !== "aufgewertet" ? null : e.nurAufgehellt ? VERMERK_AUFGEHELLT : VERMERK.aufgewertet,
    });
  }

  const vergleiche: LeitfadenVergleich[] = [];
  for (const e of galerieBilder) {
    if (e.quelle !== "aufgewertet" || e.kiId === null) continue;
    const vorher = lies(path.join(uploads, original.get(e.nummer)?.datei ?? ""));
    const nachher = lies(path.join(ki, e.datei));
    if (!vorher || !nachher) continue;
    vergleiche.push({
      nummer: e.nummer,
      motiv: info.get(e.nummer) ?? "Foto der Anzeige",
      vorher: await alsDataAdresse(vorher, 1100),
      nachher: await alsDataAdresse(nachher, 1100),
      modell: modellName(kiBilder.get(e.kiId)?.modell ?? ""),
      nurAufgehellt: e.nurAufgehellt,
    });
  }

  const beispiele = new Map<string, { bild: string; modell: string }>();
  const stand = (d.db.prepare("SELECT bilder_stand FROM dossier WHERE vorgang_id = ?").get(id) as { bilder_stand: BilderStand } | undefined)?.bilder_stand;
  if (stand === "freigegeben") {
    for (const k of kiBilder.values()) {
      if (k.art !== "vorlage" || k.status !== "angenommen" || k.motiv === null) continue;
      const roh = lies(path.join(ki, k.datei));
      if (roh) beispiele.set(k.motiv, { bild: await alsDataAdresse(roh, 1000), modell: modellName(k.modell) });
    }
  }
  // Soll-Bilder: nur angenommene, nur nach Freigabe. Daneben steht das Ist-Bild, wie es in der Galerie steht
  // (aufgehellt oder Original). Ein Soll-Bild geht nie in die Galerie, es steht nur hier im Leitfaden.
  const einrichtungen: LeitfadenEinrichtung[] = [];
  if (stand === "freigegeben") {
    const inGalerie = new Map(galerieBilder.map((e) => [e.nummer, e]));
    const neueste = new Map<number, KiBildAnsicht>();
    for (const k of kiBilder.values()) if (k.art === "einrichtung" && k.status === "angenommen" && k.bezugBild !== null) neueste.set(k.bezugBild, k);
    for (const [nummer, k] of [...neueste].sort((a, b) => a[0] - b[0])) {
      const g = inGalerie.get(nummer);
      const ist = lies(g && g.quelle === "aufgewertet" ? path.join(ki, g.datei) : path.join(uploads, original.get(nummer)?.datei ?? ""));
      const soll = lies(path.join(ki, k.datei));
      if (!ist || !soll) continue;
      einrichtungen.push({ nummer, motiv: info.get(nummer) ?? "Foto der Anzeige", ist: await alsDataAdresse(ist, 1100), soll: await alsDataAdresse(soll, 1100), modell: modellName(k.modell) });
    }
  }
  return { titelbild, galerie, vergleiche, beispiele, einrichtungen };
}
