import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { VerarbeitetesBild } from "../anzeige/bilder.js";
import { findeMarktband } from "../anzeige/marktband.js";
import type { Konfig } from "../config.js";
import { jetzt } from "../db.js";
import type { BereichKey } from "../domain/bereiche.js";
import { istZustand, wechsle, type Zustand } from "../domain/zustand.js";
import type { AnzeigenPruefer, AnzeigenSchreiber, KiLauf, MarktbandTreffer, PruefErgebnis } from "../ki/pruefer.js";
import type { Eckdaten, KiBereich, KiBildInfo, KiFrage } from "../ki/schema.js";
import type { Mailer } from "../mail/mailer.js";
import { werteAus } from "./auswertung.js";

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
}

export type Quelle = "text" | "demo" | "link";

export interface CheckEingabe {
  quelle: Quelle;
  link: string | null;
  text: string;
  bilder: VerarbeitetesBild[];
  maklerKennung: string | null;
}

export type KeinErgebnisGrund = "nicht_eingerichtet" | "abgelehnt" | "ungueltig" | "zu_wenig_belege" | "fehler";

const ID_FORM = /^[A-Za-z0-9_-]{22}$/;

export function istVorgangsId(id: string): boolean {
  return ID_FORM.test(id);
}

function neueId(): string {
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

/**
 * Legt einen Vorgang an, lässt die Anzeige bewerten und speichert das Ergebnis.
 * Endet immer in "geprueft" oder "kein_ergebnis". Ein halber Bericht wird nie gespeichert.
 */
export async function starteCheck(d: Abhaengigkeiten, e: CheckEingabe): Promise<string> {
  const { db, konfig } = d;
  const id = neueId();
  const zeit = jetzt();
  const ordner = path.join(konfig.datenOrdner, "uploads", id);
  if (e.bilder.length > 0) mkdirSync(ordner, { recursive: true });

  db.exec("BEGIN");
  try {
    db.prepare(
      "INSERT INTO vorgang (id, zustand, makler_kennung, erstellt_am, geaendert_am) VALUES (?, 'eingegeben', ?, ?, ?)",
    ).run(id, e.maklerKennung, zeit, zeit);
    db.prepare("INSERT INTO anzeige (vorgang_id, quelle, link, rohtext) VALUES (?, ?, ?, ?)").run(
      id,
      e.quelle,
      e.link,
      e.text,
    );
    e.bilder.forEach((b, i) => {
      const nummer = i + 1;
      const name = `${String(nummer).padStart(2, "0")}-${randomBytes(6).toString("hex")}`;
      const datei = `${name}.${b.endung}`;
      const kiDatei = `${name}.ki.jpg`;
      writeFileSync(path.join(ordner, datei), b.original);
      writeFileSync(path.join(ordner, kiDatei), b.ki);
      db.prepare(
        "INSERT INTO bild (vorgang_id, nummer, datei, ki_datei, breite, hoehe) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(id, nummer, datei, kiDatei, b.breite, b.hoehe);
    });
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }

  const marktband = findeMarktband(path.join(konfig.demoOrdner, "marktband.json"), e.text);
  let ergebnis: PruefErgebnis;
  try {
    ergebnis = await d.pruefer.pruefe({
      text: e.text,
      bilder: e.bilder.map((b, i) => ({ nummer: i + 1, jpeg: b.ki })),
      marktband,
      istDemo: e.quelle === "demo",
      zweck: "gratis_check",
    });
  } catch (fehler) {
    d.log("check_fehler", { vorgang: id, fehler: String(fehler) });
    ergebnis = { ok: false, grund: "fehler", detail: "Unerwarteter Fehler bei der Prüfung." };
  }

  if (ergebnis.lauf) protokolliereLauf(d, id, "gratis_check", ergebnis.lauf);

  const ende = (grund: KeinErgebnisGrund, detail: string): string => {
    setzeZustand(db, id, "kein_ergebnis", { grund, detail });
    d.log("kein_ergebnis", { vorgang: id, grund, detail });
    return id;
  };

  if (!ergebnis.ok) return ende(ergebnis.grund, ergebnis.detail);

  const r = werteAus(ergebnis.bewertung, { text: e.text, bildAnzahl: e.bilder.length, gewichte: konfig.gewichte });
  if (!r.ok) return ende(r.grund, r.detail);
  const a = r.a;

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO bewertung (vorgang_id, score, bereiche_json, verworfen_json, hebel_json, kurzurteil,
         marktband_json, gewichte_fassung, pruefer, erstellt_am, fragen_json, bilder_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      a.score,
      JSON.stringify(a.bereiche),
      JSON.stringify(a.nichtBewertet),
      JSON.stringify(a.hebel),
      ergebnis.bewertung.kurzurteil,
      marktband ? JSON.stringify(marktband) : null,
      konfig.gewichte.fassung,
      d.pruefer.name,
      jetzt(),
      JSON.stringify(a.fragen),
      JSON.stringify(a.bilder),
    );
    db.prepare("UPDATE anzeige SET eckdaten_json = ? WHERE vorgang_id = ?").run(
      JSON.stringify(ergebnis.bewertung.eckdaten),
      id,
    );
    setzeZustand(db, id, "geprueft");
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("geprueft", { vorgang: id, score: a.score, hebel: a.hebel, verworfen: a.nichtBewertet });
  return id;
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
