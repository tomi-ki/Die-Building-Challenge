import { randomBytes } from "node:crypto";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Konfig } from "../config.js";
import { jetzt } from "../db.js";
import type { BereichKey } from "../domain/bereiche.js";
import { istZustand, wechsle, type Zustand } from "../domain/zustand.js";
import type { AnzeigenPruefer, AnzeigenSchreiber, KiLauf, MarktbandTreffer } from "../ki/pruefer.js";
import type { Eckdaten, KiBereich, KiBildInfo, KiFrage } from "../ki/schema.js";
import type { Mailer } from "../mail/mailer.js";
import type { LaufRegister } from "./lauf.js";

export type Protokoll = (ereignis: string, daten?: Record<string, unknown>) => void;

export interface Abhaengigkeiten {
  db: DatabaseSync;
  konfig: Konfig;
  pruefer: AnzeigenPruefer;
  schreiber: AnzeigenSchreiber;
  mailer: Mailer;
  /** Geheimnis des Servers für Formular-Token und Abmelde-Links. */
  geheimnis: string;
  log: Protokoll;
  /** Läufe im Hintergrund mit ihrem Schalter zum Abbrechen (ADR 0009). */
  laeufe: LaufRegister;
}

export type Quelle = "text" | "demo" | "link";

const ID_FORM = /^[A-Za-z0-9_-]{22}$/;

export function istVorgangsId(id: string): boolean {
  return ID_FORM.test(id);
}

export function neueId(): string {
  return randomBytes(16).toString("base64url");
}

export function leseZustand(db: DatabaseSync, id: string): Zustand | null {
  if (!istVorgangsId(id)) return null;
  const zeile = db.prepare("SELECT zustand FROM vorgang WHERE id = ?").get(id) as { zustand: string } | undefined;
  return zeile && istZustand(zeile.zustand) ? zeile.zustand : null;
}

/** Einziger Weg, den Zustand zu ändern. Wirft bei einem unerlaubten Wechsel. */
export function setzeZustand(
  db: DatabaseSync,
  id: string,
  nach: Zustand,
  fehler?: { grund: string; detail: string },
): void {
  const von = leseZustand(db, id);
  if (!von) throw new Error(`Vorgang unbekannt: ${id}`);
  wechsle(von, nach);
  db.prepare("UPDATE vorgang SET zustand = ?, fehler = ?, fehler_detail = ?, geaendert_am = ? WHERE id = ?").run(
    nach,
    fehler?.grund ?? null,
    fehler?.detail ?? null,
    jetzt(),
    id,
  );
}

/** Schreibt Tokens und Kosten eines KI-Aufrufs in die Tabelle ki_lauf und ins Log. */
export function protokolliereLauf(d: Abhaengigkeiten, vorgangId: string, zweck: string, lauf: KiLauf): void {
  d.db
    .prepare(
      `INSERT INTO ki_lauf (vorgang_id, zweck, modell, eingabe_tokens, ausgabe_tokens, cache_lese_tokens,
         cache_schreib_tokens, kosten_usd, dauer_ms, stop_reason, erstellt_am)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      vorgangId,
      zweck,
      lauf.modell,
      lauf.verbrauch.eingabeTokens,
      lauf.verbrauch.ausgabeTokens,
      lauf.verbrauch.cacheLeseTokens,
      lauf.verbrauch.cacheSchreibTokens,
      lauf.kostenUsd,
      lauf.dauerMs,
      lauf.stopReason,
      jetzt(),
    );
  d.log("ki_lauf", {
    vorgang: vorgangId,
    zweck,
    modell: lauf.modell,
    ...lauf.verbrauch,
    kosten_usd: lauf.kostenUsd,
    dauer_ms: lauf.dauerMs,
  });
}

export interface BewertungAnsicht {
  score: number;
  bereiche: KiBereich[];
  nichtBewertet: BereichKey[];
  hebel: BereichKey[];
  kurzurteil: string;
  marktband: MarktbandTreffer | null;
  pruefer: string;
  fragen: KiFrage[];
  bilder: KiBildInfo[];
  erstelltAm: string;
}

export interface VorgangAnsicht {
  id: string;
  zustand: Zustand;
  fehler: string | null;
  maklerKennung: string | null;
  quelle: Quelle;
  eckdaten: Eckdaten | null;
  bildAnzahl: number;
  bewertung: BewertungAnsicht | null;
}

export function ladeVorgang(db: DatabaseSync, id: string): VorgangAnsicht | null {
  if (!istVorgangsId(id)) return null;
  const v = db.prepare("SELECT id, zustand, fehler, makler_kennung FROM vorgang WHERE id = ?").get(id) as
    | { id: string; zustand: string; fehler: string | null; makler_kennung: string | null }
    | undefined;
  if (!v || !istZustand(v.zustand)) return null;
  const a = db.prepare("SELECT quelle, eckdaten_json FROM anzeige WHERE vorgang_id = ?").get(id) as
    | { quelle: Quelle; eckdaten_json: string | null }
    | undefined;
  if (!a) return null;
  const anzahl = db.prepare("SELECT COUNT(*) AS n FROM bild WHERE vorgang_id = ?").get(id) as { n: number };
  const b = db.prepare("SELECT * FROM bewertung WHERE vorgang_id = ?").get(id) as
    | {
        score: number;
        bereiche_json: string;
        verworfen_json: string;
        hebel_json: string;
        kurzurteil: string;
        marktband_json: string | null;
        pruefer: string;
        fragen_json: string;
        bilder_json: string;
        erstellt_am: string;
      }
    | undefined;
  return {
    id: v.id,
    zustand: v.zustand,
    fehler: v.fehler,
    maklerKennung: v.makler_kennung,
    quelle: a.quelle,
    eckdaten: a.eckdaten_json ? (JSON.parse(a.eckdaten_json) as Eckdaten) : null,
    bildAnzahl: anzahl.n,
    bewertung: b
      ? {
          score: b.score,
          bereiche: JSON.parse(b.bereiche_json) as KiBereich[],
          nichtBewertet: JSON.parse(b.verworfen_json) as BereichKey[],
          hebel: JSON.parse(b.hebel_json) as BereichKey[],
          kurzurteil: b.kurzurteil,
          marktband: b.marktband_json ? (JSON.parse(b.marktband_json) as MarktbandTreffer) : null,
          pruefer: b.pruefer,
          fragen: JSON.parse(b.fragen_json) as KiFrage[],
          bilder: JSON.parse(b.bilder_json) as KiBildInfo[],
          erstelltAm: b.erstellt_am,
        }
      : null,
  };
}

/** Der Originaltext der Anzeige. Grundlage für die neue Anzeige. */
export function ladeAnzeigentext(db: DatabaseSync, id: string): string | null {
  if (!istVorgangsId(id)) return null;
  const zeile = db.prepare("SELECT rohtext FROM anzeige WHERE vorgang_id = ?").get(id) as
    | { rohtext: string }
    | undefined;
  return zeile?.rohtext ?? null;
}

/** Pfad der kleinen Bildfassung für die Ergebnisseite. null, wenn es das Bild nicht gibt. */
export function bildPfad(db: DatabaseSync, datenOrdner: string, id: string, nummer: number): string | null {
  if (!istVorgangsId(id) || !Number.isInteger(nummer)) return null;
  const zeile = db.prepare("SELECT ki_datei FROM bild WHERE vorgang_id = ? AND nummer = ?").get(id, nummer) as
    | { ki_datei: string }
    | undefined;
  return zeile ? path.join(datenOrdner, "uploads", id, zeile.ki_datei) : null;
}
