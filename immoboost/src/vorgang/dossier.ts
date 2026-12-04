import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { jetzt } from "../db.js";
import type { Zustand } from "../domain/zustand.js";
import type { Eckdaten } from "../ki/schema.js";
import { MIN_ANHANG_SEITEN, PdfUnlesbar, zaehleSeiten } from "../pdf/zusammen.js";
import { liesPhWerte } from "../pdf/ph-werte.js";
import { pruefeMarktwert, type Marktwert } from "../domain/preisempfehlung.js";
import {
  baueDossierEingabe,
  dossierTitel,
  istStrasseMitNummer,
  ladeNaeherungen,
  LEERER_NACHTRAG,
  type DossierEingabe,
  type Nachtrag,
} from "../ph/felder.js";
import type { PhErgebnis, PhGrund, PhSchritt, PhTreiber } from "../ph/treiber.js";
import { echteZugriffe24h, merkeEchtenZugriff } from "../ph/zaehler.js";
import { istVorgangsId, ladeAnzeigentext, ladeVorgang, leseZustand, setzeZustand, type Abhaengigkeiten } from "./dienst.js";
import { bucheZahlung } from "./kauf.js";
import { bereiteGalerieVor, schreibeAuftrag, type BilderStand } from "./bildwerkstatt.js";
import { laufSchluessel, registriere, stoppe } from "./lauf.js";

// Stufe 300 €: Hausdossier. Dieser Teil kauft (simuliert), baut die Eingabe für PriceHubble,
// startet den Browser-Lauf und hält dessen Protokoll fest. Scheitert der Lauf, übernimmt ein Mensch.

export const PREIS_DOSSIER_EUR = 300;
export const MAX_PDF_BYTES = 30 * 1024 * 1024;

/** Höchstens ein Lauf zur selben Zeit (ADR 0002). Die App hält genau ein solches Objekt. */
export interface LaufSperre {
  aktiv: string | null;
}

export interface DossierTeile extends Abhaengigkeiten {
  ph: PhTreiber;
  phSperre: LaufSperre;
}

export interface DossierAnsicht {
  titel: string;
  eingabe: DossierEingabe;
  phPdf: string | null;
  phPdfQuelle: "skript" | "hand" | null;
  phUrl: string | null;
  /** Marktwert mit Grenzen aus dem PriceHubble-PDF, vom Prüfer eingetragen. null = noch nicht oder nicht nötig. */
  marktwert: MarktwertAnsicht | null;
  /**
   * Entscheidung des Prüfers zur letzten Seite des PriceHubble-Reports (AK31): entfernen, weil dort der
   * Ansprechpartner des Kontos steht, oder behalten. null = noch nicht entschieden oder nicht nötig.
   */
  letzteSeite: { wahl: LetzteSeite; durch: string; am: string } | null;
  /** Bildwerkstatt (ADR 0010): offen, mit KI-Bildern freigegeben oder ohne KI-Bilder abgeschlossen. */
  bilderStand: BilderStand;
  bilderDurch: string | null;
  bilderAm: string | null;
  /** Dateiname des freigegebenen Hausdossiers. null vor der Freigabe. */
  hausdossierPdf: string | null;
  freigabeDurch: string | null;
  freigabeAm: string | null;
  gesendetAm: string | null;
  erstelltAm: string;
  geaendertAm: string;
}

export type LetzteSeite = "entfernen" | "behalten";

export interface MarktwertAnsicht extends Marktwert {
  durch: string;
  am: string;
}

/** Woher Teil 2 des Hausdossiers stammt: echtes Dash, nachgebaute Seite oder von Hand hochgeladen. */
export type AnhangHerkunft = "echt" | "nachbau" | "hand";

export interface LaufAnsicht {
  id: number;
  ziel: "nachbau" | "echt";
  status: "laeuft" | "fertig" | "mensch_uebernimmt";
  grund: PhGrund | null;
  detail: string | null;
  dashUrl: string | null;
  schritte: PhSchritt[];
  gestartetAm: string;
  beendetAm: string | null;
}

const dossierOrdner = (datenOrdner: string, id: string): string => path.join(datenOrdner, "dossier", id);
/** Der Link ins Dash kommt aus dem Browser. Gespeichert wird er nur, wenn er eine Webadresse ist. */
const webLink = (url: string | null): string | null => (url && (url.startsWith("https://") || url.startsWith("http://")) ? url : null);
const protokollOrdner = (datenOrdner: string, id: string, lauf: number): string =>
  path.join(datenOrdner, "ph-protokolle", id, `lauf-${lauf}`);

/** Nur die Straße (oder nichts) als Angabe des Verkäufers. */
const alsNachtrag = (angabe: string | Nachtrag): Nachtrag => (typeof angabe === "string" ? { ...LEERER_NACHTRAG, strasse: angabe.trim() } : angabe);

/** Die Eingabe für PriceHubble, wie sie aus der Anzeige und den Angaben des Verkäufers entsteht. */
export function baueEingabe(d: Pick<Abhaengigkeiten, "db" | "konfig">, id: string, angabe: string | Nachtrag): DossierEingabe | null {
  const v = ladeVorgang(d.db, id);
  const text = ladeAnzeigentext(d.db, id);
  if (!v?.eckdaten || text === null) return null;
  const { strasse, ...nachtrag } = alsNachtrag(angabe);
  return baueDossierEingabe({
    eckdaten: v.eckdaten,
    text,
    strasse,
    nachtrag,
    naeherung: ladeNaeherungen(path.join(d.konfig.demoOrdner, "naeherung-adressen.json")),
  });
}

export type DossierKauf = { ok: true } | { ok: false; grund: "zustand" | "strasse" | "adresse" };

/**
 * Simulierter Kauf des Hausdossiers. Legt die Eingabe für PriceHubble mit der Herkunft jedes
 * Feldes fest. Der Lauf startet danach nicht von selbst: Erst schließt der Prüfer die Bildwerkstatt ab. Der Verkäufer trägt nach, was in der Anzeige fehlt. Die Adresse ist Pflicht: Ohne
 * Straße gilt nur eine hinterlegte Näherung (als Annahme im Dossier), sonst gibt es keinen Kauf.
 * Fehlt danach eine andere Pflichtangabe, übernimmt nach dem Kauf ein Mensch.
 */
export function kaufeDossier(d: Abhaengigkeiten, id: string, angabe: string | Nachtrag): DossierKauf {
  if (leseZustand(d.db, id) !== "anzeige_fertig") return { ok: false, grund: "zustand" };
  const n = alsNachtrag(angabe);
  if (n.strasse && !istStrasseMitNummer(n.strasse)) return { ok: false, grund: "strasse" };
  const eingabe = baueEingabe(d, id, n);
  if (!eingabe) return { ok: false, grund: "zustand" };
  // Ohne Adresse kann weder das Skript noch ein Mensch schätzen lassen. Geraten wird sie nie.
  if (eingabe.fehlt?.some((k) => k === "strasse" || k === "ort")) return { ok: false, grund: "adresse" };
  const zeit = jetzt();
  d.db.exec("BEGIN");
  try {
    bucheZahlung(d, id, "dossier", PREIS_DOSSIER_EUR);
    d.db
      .prepare("INSERT INTO dossier (vorgang_id, titel, eingabe_json, erstellt_am, geaendert_am) VALUES (?, ?, ?, ?, ?)")
      .run(id, dossierTitel(id), JSON.stringify(eingabe), zeit, zeit);
    setzeZustand(d.db, id, "dossier_bezahlt");
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("dossier_bezahlt", {
    vorgang: id,
    annahmen: eingabe.felder.filter((f) => f.herkunft === "annahme").length,
    vom_verkaeufer: eingabe.felder.filter((f) => f.herkunft === "verkaeufer").length,
    hindernisse: eingabe.hindernisse.length,
  });
  // Ab jetzt wartet der Vorgang auf die Bildwerkstatt (AK32). Ihr Auftrag liegt als Datei bereit (AK33).
  try {
    schreibeAuftrag(d, id);
  } catch (fehler) {
    d.log("bildauftrag_fehler", { vorgang: id, fehler: String(fehler).split("\n")[0] });
  }
  return { ok: true };
}

export function ladeDossier(d: Pick<Abhaengigkeiten, "db">, id: string): DossierAnsicht | null {
  if (!istVorgangsId(id)) return null;
  const z = d.db.prepare("SELECT * FROM dossier WHERE vorgang_id = ?").get(id) as
    | {
        titel: string;
        eingabe_json: string;
        ph_pdf: string | null;
        ph_pdf_quelle: "skript" | "hand" | null;
        ph_url: string | null;
        marktwert_eur: number | null;
        marktwert_unten_eur: number | null;
        marktwert_oben_eur: number | null;
        marktwert_durch: string | null;
        marktwert_am: string | null;
        ph_letzte_seite: LetzteSeite | null;
        ph_letzte_seite_durch: string | null;
        ph_letzte_seite_am: string | null;
        bilder_stand: BilderStand;
        bilder_durch: string | null;
        bilder_am: string | null;
        hausdossier_pdf: string | null;
        freigabe_durch: string | null;
        freigabe_am: string | null;
        gesendet_am: string | null;
        erstellt_am: string;
        geaendert_am: string;
      }
    | undefined;
  if (!z) return null;
  return {
    titel: z.titel,
    eingabe: JSON.parse(z.eingabe_json) as DossierEingabe,
    phPdf: z.ph_pdf,
    phPdfQuelle: z.ph_pdf_quelle,
    phUrl: z.ph_url,
    marktwert:
      z.marktwert_eur !== null && z.marktwert_unten_eur !== null && z.marktwert_oben_eur !== null
        ? { wertEur: z.marktwert_eur, untenEur: z.marktwert_unten_eur, obenEur: z.marktwert_oben_eur, durch: z.marktwert_durch ?? "", am: z.marktwert_am ?? "" }
        : null,
    letzteSeite: z.ph_letzte_seite ? { wahl: z.ph_letzte_seite, durch: z.ph_letzte_seite_durch ?? "", am: z.ph_letzte_seite_am ?? "" } : null,
    bilderStand: z.bilder_stand,
    bilderDurch: z.bilder_durch,
    bilderAm: z.bilder_am,
    hausdossierPdf: z.hausdossier_pdf,
    freigabeDurch: z.freigabe_durch,
    freigabeAm: z.freigabe_am,
    gesendetAm: z.gesendet_am,
    erstelltAm: z.erstellt_am,
    geaendertAm: z.geaendert_am,
  };
}

interface LaufZeile {
  id: number;
  ziel: "nachbau" | "echt";
  status: "laeuft" | "fertig" | "mensch_uebernimmt";
  grund: PhGrund | null;
  detail: string | null;
  dash_url: string | null;
  schritte_json: string;
  gestartet_am: string;
  beendet_am: string | null;
}

/** Alle Läufe eines Vorgangs, der neueste zuerst. */
export function ladeLaeufe(d: Pick<Abhaengigkeiten, "db">, id: string): LaufAnsicht[] {
  if (!istVorgangsId(id)) return [];
  const zeilen = d.db.prepare("SELECT * FROM ph_lauf WHERE vorgang_id = ? ORDER BY id DESC").all(id) as unknown as LaufZeile[];
  return zeilen.map((z) => ({
    id: z.id,
    ziel: z.ziel,
    status: z.status,
    grund: z.grund,
    detail: z.detail,
    dashUrl: z.dash_url,
    schritte: JSON.parse(z.schritte_json) as PhSchritt[],
    gestartetAm: z.gestartet_am,
    beendetAm: z.beendet_am,
  }));
}

export interface DossierZeile {
  id: string;
  titel: string;
  zustand: Zustand;
  ort: string | null;
  objekt: string | null;
  erstelltAm: string;
  laeufe: number;
}

/** Übersicht für den Prüfer: alle Vorgänge mit bezahltem Hausdossier, der neueste zuerst. */
export function listeDossiers(d: Pick<Abhaengigkeiten, "db">): DossierZeile[] {
  const zeilen = d.db
    .prepare(
      `SELECT v.id, v.zustand, d.titel, d.erstellt_am, a.eckdaten_json,
              (SELECT COUNT(*) FROM ph_lauf l WHERE l.vorgang_id = v.id) AS laeufe
         FROM dossier d JOIN vorgang v ON v.id = d.vorgang_id JOIN anzeige a ON a.vorgang_id = v.id
        ORDER BY d.erstellt_am DESC`,
    )
    .all() as unknown as { id: string; zustand: Zustand; titel: string; erstellt_am: string; eckdaten_json: string | null; laeufe: number }[];
  return zeilen.map((z) => {
    const e = z.eckdaten_json ? (JSON.parse(z.eckdaten_json) as Eckdaten) : null;
    return {
      id: z.id,
      titel: z.titel,
      zustand: z.zustand,
      ort: e ? [e.plz, e.ort].filter(Boolean).join(" ") || null : null,
      objekt: e?.titel ?? null,
      erstelltAm: z.erstellt_am,
      laeufe: z.laeufe,
    };
  });
}

/** Name des Schritts, ab dem im Dash ein Dossier liegen kann. Der Treiber meldet ihn direkt vor dem Klick. */
export const SCHRITT_ANLEGEN = "anlegen_klick";

export type LaufStart = { ok: true; fertig: Promise<void> } | { ok: false; grund: "zustand" | "belegt" | "doppelt" };

/**
 * Startet den PriceHubble-Lauf im Hintergrund. Erlaubt nach dem Abschluss der Bildwerkstatt und, als
 * neuer Versuch, wenn ein Mensch übernommen hat. Läuft schon ein Lauf, startet kein zweiter.
 */
export function starteLauf(d: DossierTeile, id: string, o: { vorhandenesDossier?: string } = {}): LaufStart {
  const zustand = leseZustand(d.db, id);
  if (zustand !== "bilder_fertig" && zustand !== "mensch_uebernimmt") return { ok: false, grund: "zustand" };
  const dossier = ladeDossier(d, id);
  if (!dossier) return { ok: false, grund: "zustand" };
  // Am echten Dash kein zweiter Versuch, wenn ein früherer Lauf schon auf "Dossier anlegen" geklickt hat:
  // Dort liegt dann wahrscheinlich ein Dossier, ein neuer Lauf würde ein Duplikat anlegen. Der Weg ist der Hand-Upload.
  // Mit dem Link eines vorhandenen eigenen Dossiers wird nur exportiert. Dann entsteht kein zweites.
  // Ein Lauf mit dem Grund "abgelehnt" zählt nicht: Das Formular blieb offen, angelegt wurde nichts.
  if (!o.vorhandenesDossier && d.ph.ziel === "echt" && ladeLaeufe(d, id).some((l) => l.grund !== "abgelehnt" && l.schritte.some((s) => s.name === SCHRITT_ANLEGEN))) {
    return { ok: false, grund: "doppelt" };
  }
  if (d.phSperre.aktiv) return { ok: false, grund: "belegt" };
  d.phSperre.aktiv = id;
  let lauf: number;
  try {
    d.db.exec("BEGIN");
    try {
      setzeZustand(d.db, id, "ph_laeuft");
      const r = d.db
        .prepare("INSERT INTO ph_lauf (vorgang_id, ziel, status, gestartet_am) VALUES (?, ?, 'laeuft', ?)")
        .run(id, d.ph.ziel, jetzt());
      lauf = Number(r.lastInsertRowid);
      d.db.exec("COMMIT");
    } catch (fehler) {
      d.db.exec("ROLLBACK");
      throw fehler;
    }
  } catch (fehler) {
    d.phSperre.aktiv = null;
    throw fehler;
  }
  const abbruch = new AbortController();
  const fertig = fuehreAus(d, id, lauf, dossier, abbruch.signal, o.vorhandenesDossier)
    .catch((fehler: unknown) => rette(d, id, lauf, fehler))
    .finally(() => {
      d.phSperre.aktiv = null;
      starteWartenden(d);
    });
  registriere(d.laeufe, laufSchluessel("dossier", id), abbruch, fertig);
  // Das Log darf den Lauf nicht aufhalten: Es steht hinter der Kette, die die Sperre wieder löst.
  try {
    d.log("ph_start", { vorgang: id, lauf, ziel: d.ph.ziel });
  } catch {
    // Ein volles Log ist kein Grund, die Sperre hängen zu lassen.
  }
  return { ok: true, fertig };
}

/** Ein Lauf ist außerhalb des Treibers gescheitert: Lauf und Vorgang gehen an einen Menschen, statt zu hängen. */
function rette(d: DossierTeile, id: string, lauf: number, fehler: unknown): void {
  const detail = String(fehler).split("\n")[0]!.slice(0, 300);
  try {
    d.db
      .prepare("UPDATE ph_lauf SET status = 'mensch_uebernimmt', grund = 'fehler', detail = ?, beendet_am = ? WHERE id = ? AND status = 'laeuft'")
      .run(detail, jetzt(), lauf);
    if (leseZustand(d.db, id) === "ph_laeuft") setzeZustand(d.db, id, "mensch_uebernimmt", { grund: "fehler", detail });
    d.log("ph_fehler", { vorgang: id, lauf, fehler: detail });
  } catch {
    // Mehr geht hier nicht. Beim nächsten Start räumt raeumeHaengendeLaeufeAuf auf.
  }
}

/** Nach jedem Lauf: Wartet ein Dossier mit fertigen Bildern, weil die Sperre belegt war, startet es jetzt. */
function starteWartenden(d: DossierTeile): void {
  try {
    const naechster = d.db
      .prepare(
        "SELECT v.id FROM vorgang v JOIN dossier x ON x.vorgang_id = v.id WHERE v.zustand = 'bilder_fertig' ORDER BY x.bilder_am LIMIT 1",
      )
      .get() as { id: string } | undefined;
    if (naechster) starteLauf(d, naechster.id);
  } catch (fehler) {
    d.log("ph_fehler", { fehler: String(fehler) });
  }
}

/** Grund am Vorgang, wenn der Verkäufer den Lauf selbst abgebrochen hat. Von dort startet er oder der Prüfer neu. */
export const VERKAEUFER_ABBRUCH = "verkaeufer_abbruch";

async function fuehreAus(d: DossierTeile, id: string, lauf: number, dossier: DossierAnsicht, signal: AbortSignal, vorhandenesDossier?: string): Promise<void> {
  const { db, konfig } = d;
  const schritte: PhSchritt[] = [];
  const ordner = protokollOrdner(konfig.datenOrdner, id, lauf);
  const pdfName = `pricehubble-lauf-${lauf}.pdf`;
  const merke = db.prepare("UPDATE ph_lauf SET schritte_json = ? WHERE id = ?");

  let ergebnis: PhErgebnis;
  if (dossier.eingabe.hindernisse.length > 0) {
    // Pflichtangaben fehlen: Der Browser startet gar nicht erst.
    ergebnis = { ok: false, grund: "angaben_fehlen", detail: dossier.eingabe.hindernisse.join(" "), dossierUrl: null };
  } else if (d.ph.ziel === "echt" && echteZugriffe24h(konfig.ph.profilOrdner) >= konfig.ph.laeufeProTag) {
    ergebnis = {
      ok: false,
      grund: "tageslimit",
      detail: `Mehr als ${konfig.ph.laeufeProTag} Zugriffe auf das Dash in 24 Stunden startet das Skript nicht.`,
      dossierUrl: null,
    };
  } else {
    // Gezählt wird nur, was wirklich einen Browser gegen das echte Dash startet.
    if (d.ph.ziel === "echt") merkeEchtenZugriff(konfig.ph.profilOrdner);
    try {
      ergebnis = await d.ph.fuehreAus(
        {
          titel: dossier.titel,
          eingabe: dossier.eingabe,
          // AK36: Hochgeladen wird nur, was die Regel der Galerie durchlässt, das Titelbild zuerst.
          fotos: await bereiteGalerieVor(d, id),
          protokollOrdner: ordner,
          pdfZiel: path.join(dossierOrdner(konfig.datenOrdner, id), pdfName),
          vorhandenesDossier,
        },
        (s) => {
          schritte.push(s);
          merke.run(JSON.stringify(schritte), lauf);
        },
        signal,
      );
    } catch (fehler) {
      ergebnis = { ok: false, grund: "fehler", detail: String(fehler).split("\n")[0]!.slice(0, 300), dossierUrl: null };
    }
  }

  // Ein Lauf schließt nur seinen eigenen Stand ab. Hat inzwischen jemand anderes den Lauf beendet
  // (Aufräumen nach einem Neustart), wird das Ergebnis verworfen.
  const offen = db.prepare("SELECT status FROM ph_lauf WHERE id = ?").get(lauf) as { status: string } | undefined;
  if (offen?.status !== "laeuft") {
    d.log("ph_verworfen", { vorgang: id, lauf, ok: ergebnis.ok });
    return;
  }

  // Abbruch durch den Verkäufer (AK29): Die Screenshots dieses Laufs werden gelöscht, im Protokoll bleiben nur die Schritte.
  const vomVerkaeufer = !ergebnis.ok && ergebnis.grund === "abgebrochen" && signal.aborted;
  if (vomVerkaeufer) {
    rmSync(ordner, { recursive: true, force: true });
    for (const s of schritte) s.screenshot = null;
  }

  const dashUrl = webLink(ergebnis.dossierUrl);
  const zeit = jetzt();
  db.exec("BEGIN");
  try {
    if (ergebnis.ok) {
      db.prepare("UPDATE ph_lauf SET status = 'fertig', detail = ?, dash_url = ?, schritte_json = ?, beendet_am = ? WHERE id = ?").run(
        ergebnis.hinweise.join(" ") || null,
        dashUrl,
        JSON.stringify(schritte),
        zeit,
        lauf,
      );
      db.prepare(`UPDATE dossier SET ph_pdf = ?, ph_pdf_quelle = 'skript', ph_url = ?, ${OHNE_MARKTWERT}, geaendert_am = ? WHERE vorgang_id = ?`).run(
        pdfName,
        dashUrl,
        zeit,
        id,
      );
      setzeZustand(db, id, "dossier_entwurf");
    } else {
      db.prepare(
        "UPDATE ph_lauf SET status = 'mensch_uebernimmt', grund = ?, detail = ?, dash_url = ?, schritte_json = ?, beendet_am = ? WHERE id = ?",
      ).run(ergebnis.grund, ergebnis.detail, dashUrl, JSON.stringify(schritte), zeit, lauf);
      if (dashUrl) {
        db.prepare("UPDATE dossier SET ph_url = ?, geaendert_am = ? WHERE vorgang_id = ?").run(dashUrl, zeit, id);
      }
      setzeZustand(db, id, "mensch_uebernimmt", { grund: vomVerkaeufer ? VERKAEUFER_ABBRUCH : ergebnis.grund, detail: ergebnis.detail });
    }
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }
  // 0.9.0: Nach einem Lauf am echten Dash die drei Werte gleich aus dem PDF vortragen. An der nachgebauten Seite
  // gibt es keinen Marktwert, dann geschieht hier nichts.
  if (ergebnis.ok) await trageMarktwertVor(d, id).catch(() => undefined);

  if (vomVerkaeufer) {
    d.log("ph_abgebrochen", { vorgang: id, lauf, schritte: schritte.length });
    return;
  }

  // Das Protokoll liegt auch als Datei neben den Screenshots.
  mkdirSync(ordner, { recursive: true });
  writeFileSync(
    path.join(ordner, "protokoll.json"),
    JSON.stringify({ vorgang: id, lauf, ziel: d.ph.ziel, titel: dossier.titel, ergebnis, schritte, beendet_am: zeit }, null, 2),
  );
  d.log("ph_ende", {
    vorgang: id,
    lauf,
    ziel: d.ph.ziel,
    ok: ergebnis.ok,
    grund: ergebnis.ok ? null : ergebnis.grund,
    schritte: schritte.length,
  });
}

export type DossierAbbruch = { ok: true } | { ok: false; grund: "zustand" | "zu_spaet" | "laeuft_noch" };

/** true, solange der laufende Lauf bei PriceHubble noch nichts angelegt hat. Nur dann darf der Verkäufer abbrechen. */
export function istAbbrechbar(lauf: Pick<LaufAnsicht, "status" | "schritte"> | null): boolean {
  return lauf?.status === "laeuft" && !lauf.schritte.some((s) => s.name === SCHRITT_ANLEGEN || s.name === "dossier_offen");
}

/**
 * Der Verkäufer bricht den Hausdossier-Lauf ab (AK29). Das geht nur, solange das Protokoll den Schritt
 * "anlegen_klick" nicht enthält: Danach kann bei PriceHubble ein Dossier liegen. Der Browser wird
 * geschlossen, der Vorgang geht auf "mensch_uebernimmt" mit dem Grund "verkaeufer_abbruch". Die Zahlung bleibt.
 */
export async function brichDossierAb(d: DossierTeile, id: string): Promise<DossierAbbruch> {
  if (leseZustand(d.db, id) !== "ph_laeuft") return { ok: false, grund: "zustand" };
  if (!istAbbrechbar(ladeLaeufe(d, id)[0] ?? null)) return { ok: false, grund: "zu_spaet" };
  const stopp = await stoppe(d.laeufe, laufSchluessel("dossier", id));
  if (stopp === "kein_lauf") return { ok: false, grund: "zustand" };
  if (leseZustand(d.db, id) === "ph_laeuft") return { ok: false, grund: "laeuft_noch" };
  // Der Treiber nimmt den Abbruch ab dem Klick auf "Dossier anlegen" nicht mehr an. Dann ist der Lauf normal zu Ende gegangen.
  const v = d.db.prepare("SELECT fehler FROM vorgang WHERE id = ?").get(id) as { fehler: string | null } | undefined;
  return v?.fehler === VERKAEUFER_ABBRUCH ? { ok: true } : { ok: false, grund: "zu_spaet" };
}

/** Nach einem eigenen Abbruch startet der Verkäufer die Erstellung selbst neu. Sonst entscheidet der Prüfer. */
export function starteNachAbbruch(d: DossierTeile, id: string): LaufStart {
  const v = d.db.prepare("SELECT zustand, fehler FROM vorgang WHERE id = ?").get(id) as { zustand: string; fehler: string | null } | undefined;
  if (v?.zustand !== "mensch_uebernimmt" || v.fehler !== VERKAEUFER_ABBRUCH) return { ok: false, grund: "zustand" };
  return starteLauf(d, id);
}

export type ExportZiel = { art: "moeglich"; link: string } | { art: "anderes_ziel"; ziel: "nachbau" | "echt" };

/**
 * Hat ein früherer Lauf ein Dossier angelegt und ist erst danach gescheitert (Export), lässt sich das PDF aus
 * genau diesem Dossier noch einmal holen. Angelegt wird dabei nichts. Der Link stammt aus dem Protokoll des Laufs.
 * Ein Lauf gegen das echte Dash lässt sich nur wiederholen, wenn der Server gerade auch dorthin geht.
 */
export function exportZiel(d: Pick<DossierTeile, "db" | "ph">, id: string): ExportZiel | null {
  const mit = ladeLaeufe(d, id).find((l) => l.dashUrl !== null && l.schritte.some((s) => s.name === SCHRITT_ANLEGEN || s.name === "dossier_offen"));
  if (!mit?.dashUrl) return null;
  return mit.ziel === d.ph.ziel ? { art: "moeglich", link: mit.dashUrl } : { art: "anderes_ziel", ziel: mit.ziel };
}

/** Nur exportieren: öffnet das Dossier eines früheren Laufs und holt das PDF. Erlaubt, wenn ein Mensch übernommen hat. */
export function starteNurExport(d: DossierTeile, id: string): LaufStart | { ok: false; grund: "kein_dossier" } {
  const ziel = exportZiel(d, id);
  if (ziel?.art !== "moeglich") return { ok: false, grund: "kein_dossier" };
  if (leseZustand(d.db, id) !== "mensch_uebernimmt") return { ok: false, grund: "zustand" };
  return starteLauf(d, id, { vorhandenesDossier: ziel.link });
}

/**
 * true = Der Verkäufer sieht den Hinweis auf die nachgebaute Formularseite. Maßgeblich ist, woher das PDF dieses
 * Vorgangs stammt oder wohin sein letzter Lauf ging. Der Schalter des Servers zählt nur, solange es beides nicht gibt.
 */
export function zeigtNachbau(d: Pick<DossierTeile, "db" | "ph">, id: string, dossier: Pick<DossierAnsicht, "phPdf" | "phPdfQuelle">): boolean {
  if (dossier.phPdf !== null) return anhangHerkunft(d, id, dossier.phPdfQuelle) === "nachbau";
  return (ladeLaeufe(d, id)[0]?.ziel ?? d.ph.ziel) === "nachbau";
}

// Der Marktwert und die Entscheidung zur letzten Seite gehören zu genau einem PriceHubble-PDF. Kommt ein neues,
// muss der Prüfer neu ablesen und neu entscheiden.
const OHNE_MARKTWERT =
  "marktwert_eur = NULL, marktwert_unten_eur = NULL, marktwert_oben_eur = NULL, marktwert_durch = NULL, marktwert_am = NULL, ph_letzte_seite = NULL, ph_letzte_seite_durch = NULL, ph_letzte_seite_am = NULL";

/** Woher das PriceHubble-PDF stammt. Das Dossier sagt es auf dem Deckblatt und vor Teil 2. */
export function anhangHerkunft(d: Pick<Abhaengigkeiten, "db">, id: string, quelle: "skript" | "hand" | null): AnhangHerkunft {
  if (quelle === "hand") return "hand";
  const fertig = ladeLaeufe(d, id).find((l) => l.status === "fertig");
  return fertig?.ziel === "echt" ? "echt" : "nachbau";
}

/** true = Teil 2 ist ein echtes PriceHubble-PDF. Dann braucht die Preisempfehlung den Marktwert des Prüfers (AK22). */
export function brauchtMarktwert(d: Pick<Abhaengigkeiten, "db">, id: string, dossier: Pick<DossierAnsicht, "phPdf" | "phPdfQuelle">): boolean {
  return dossier.phPdf !== null && anhangHerkunft(d, id, dossier.phPdfQuelle) !== "nachbau";
}

export type MarktwertErgebnis = { ok: true } | { ok: false; grund: "zustand" | "nachbau" | "zahl" | "bereich" | "reihenfolge" };

/**
 * Der Prüfer trägt Marktwert, untere und obere Grenze aus dem PriceHubble-PDF ein (AK22). Nur beim
 * Entwurf und nur zu einem echten PDF. Der Stand des Dossiers ändert sich: Wer die Seite vorher
 * offen hatte, gibt nicht ungesehen frei.
 */
export function setzeMarktwert(d: Pick<Abhaengigkeiten, "db" | "log">, id: string, durch: string, roh: { wert: string; unten: string; oben: string }): MarktwertErgebnis {
  if (leseZustand(d.db, id) !== "dossier_entwurf") return { ok: false, grund: "zustand" };
  const dossier = ladeDossier(d, id);
  if (!dossier) return { ok: false, grund: "zustand" };
  if (!brauchtMarktwert(d, id, dossier)) return { ok: false, grund: "nachbau" };
  const r = pruefeMarktwert(roh);
  if (!r.ok) return r;
  const zeit = jetzt();
  d.db
    .prepare(
      "UPDATE dossier SET marktwert_eur = ?, marktwert_unten_eur = ?, marktwert_oben_eur = ?, marktwert_durch = ?, marktwert_am = ?, geaendert_am = ? WHERE vorgang_id = ?",
    )
    .run(r.marktwert.wertEur, r.marktwert.untenEur, r.marktwert.obenEur, durch, zeit, zeit, id);
  d.log("marktwert_eingetragen", { vorgang: id });
  return { ok: true };
}

/** Steht statt eines Namens in „eingetragen durch“, wenn die App die Werte selbst aus dem PDF gelesen hat. */
export const MARKTWERT_AUS_PDF = "aus dem PDF gelesen";

export type VortragErgebnis = { ok: true; gelesen: boolean } | { ok: false; grund: "zustand" | "nachbau" };

/**
 * Liest Marktwert, untere und obere Grenze selbst aus dem PriceHubble-PDF und trägt sie vor (0.9.0). Der Prüfer
 * sieht sie in der Karte „Freigabe“ und kann sie überschreiben. gelesen = false heißt: Die Werte stehen nicht
 * eindeutig im PDF, dann bleibt alles, wie es war, und der Prüfer trägt von Hand ein. Ohne ueberschreiben
 * bleiben schon eingetragene Werte stehen. Die Freigabe durch einen Menschen bleibt Pflicht.
 */
export async function trageMarktwertVor(d: Pick<Abhaengigkeiten, "db" | "konfig" | "log">, id: string, o: { ueberschreiben?: boolean } = {}): Promise<VortragErgebnis> {
  if (leseZustand(d.db, id) !== "dossier_entwurf") return { ok: false, grund: "zustand" };
  const dossier = ladeDossier(d, id);
  if (!dossier) return { ok: false, grund: "zustand" };
  if (!brauchtMarktwert(d, id, dossier)) return { ok: false, grund: "nachbau" };
  if (dossier.marktwert && !o.ueberschreiben) return { ok: true, gelesen: false };
  const pfad = phPdfPfad(d, id);
  const werte = pfad ? await liesPhWerte(readFileSync(pfad)) : null;
  const r = werte ? pruefeMarktwert({ wert: String(werte.wertEur), unten: String(werte.untenEur), oben: String(werte.obenEur) }) : null;
  if (!werte || !r?.ok) return { ok: true, gelesen: false };
  // Das Lesen dauert. Inzwischen kann ein neues PDF gekommen oder freigegeben worden sein.
  const jetztStand = ladeDossier(d, id);
  if (leseZustand(d.db, id) !== "dossier_entwurf" || jetztStand?.phPdf !== dossier.phPdf) return { ok: false, grund: "zustand" };
  const zeit = jetzt();
  d.db
    .prepare("UPDATE dossier SET marktwert_eur = ?, marktwert_unten_eur = ?, marktwert_oben_eur = ?, marktwert_durch = ?, marktwert_am = ?, geaendert_am = ? WHERE vorgang_id = ?")
    .run(r.marktwert.wertEur, r.marktwert.untenEur, r.marktwert.obenEur, MARKTWERT_AUS_PDF, zeit, zeit, id);
  d.log("marktwert_gelesen", { vorgang: id, seite: werte.seite });
  return { ok: true, gelesen: true };
}

export type LetzteSeiteErgebnis = { ok: true } | { ok: false; grund: "zustand" | "nachbau" | "wahl" };

/**
 * Der Prüfer entscheidet, was mit der letzten Seite des PriceHubble-Reports geschieht (AK31). Im echten Export
 * steht dort die Preisstrategie mit dem Ansprechpartner des Kontos: Dann entfällt die Seite. Der Code liest das
 * PDF nicht und kann die Seite nicht erkennen. Deshalb hält die Freigabe an, bis ein Mensch die Seite angesehen
 * hat. Nur beim Entwurf und nur zu einem echten PDF. Der Stand des Dossiers ändert sich dabei.
 */
export function setzeLetzteSeite(d: Pick<Abhaengigkeiten, "db" | "log">, id: string, durch: string, wahl: string): LetzteSeiteErgebnis {
  if (leseZustand(d.db, id) !== "dossier_entwurf") return { ok: false, grund: "zustand" };
  const dossier = ladeDossier(d, id);
  if (!dossier) return { ok: false, grund: "zustand" };
  if (!brauchtMarktwert(d, id, dossier)) return { ok: false, grund: "nachbau" };
  if (wahl !== "entfernen" && wahl !== "behalten") return { ok: false, grund: "wahl" };
  const zeit = jetzt();
  d.db.prepare("UPDATE dossier SET ph_letzte_seite = ?, ph_letzte_seite_durch = ?, ph_letzte_seite_am = ?, geaendert_am = ? WHERE vorgang_id = ?").run(wahl, durch, zeit, zeit, id);
  d.log("letzte_seite_entschieden", { vorgang: id, wahl });
  return { ok: true };
}

/**
 * Fällt die letzte Seite des PriceHubble-PDF weg? Beim Platzhalter der nachgebauten Seite immer. Bei einem echten
 * PDF, solange der Prüfer nicht "behalten" gewählt hat: Unentschieden zeigt die Vorschau die Seite nicht.
 */
export function letzteSeiteWeg(d: Pick<Abhaengigkeiten, "db">, id: string, dossier: Pick<DossierAnsicht, "phPdf" | "phPdfQuelle" | "letzteSeite">): boolean {
  return !brauchtMarktwert(d, id, dossier) || dossier.letzteSeite?.wahl !== "behalten";
}

/** Der Pfad des PriceHubble-PDF zum Vorgang oder null, wenn es keines gibt. */
export function phPdfPfad(d: Pick<Abhaengigkeiten, "db" | "konfig">, id: string): string | null {
  const dossier = ladeDossier(d, id);
  if (!dossier?.phPdf) return null;
  const pfad = path.join(dossierOrdner(d.konfig.datenOrdner, id), dossier.phPdf);
  return existsSync(pfad) ? pfad : null;
}

const SCREENSHOT_FORM = /^\d{2}-[a-z_]{2,30}\.png$/;

/** Der Pfad eines Screenshots aus dem Protokoll. Der Lauf muss zum Vorgang gehören. */
export function screenshotPfad(d: Pick<Abhaengigkeiten, "db" | "konfig">, id: string, lauf: number, datei: string): string | null {
  if (!istVorgangsId(id) || !Number.isInteger(lauf) || !SCREENSHOT_FORM.test(datei)) return null;
  const gehoert = d.db.prepare("SELECT 1 AS da FROM ph_lauf WHERE id = ? AND vorgang_id = ?").get(lauf, id);
  if (!gehoert) return null;
  const pfad = path.join(protokollOrdner(d.konfig.datenOrdner, id, lauf), datei);
  return existsSync(pfad) ? pfad : null;
}

export type HandUpload = { ok: true } | { ok: false; grund: "zustand" | "kein_pdf" | "zu_gross" | "unlesbar" | "zu_kurz" };

/**
 * Ausweg ohne Skript: Der Prüfer lädt ein von Hand exportiertes PriceHubble-PDF hoch.
 * Erlaubt, wenn ein Mensch übernommen hat, und zum Ersetzen, solange das Dossier ein Entwurf ist.
 */
export async function nimmHandPdf(d: Abhaengigkeiten, id: string, daten: Buffer): Promise<HandUpload> {
  const vorher = leseZustand(d.db, id);
  if (vorher !== "mensch_uebernimmt" && vorher !== "dossier_entwurf") return { ok: false, grund: "zustand" };
  if (daten.length > MAX_PDF_BYTES) return { ok: false, grund: "zu_gross" };
  if (daten.length < 100 || daten.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, grund: "kein_pdf" };
  // Das PDF wird später Teil des Hausdossiers. Lässt es sich nicht lesen (kaputt, verschlüsselt), fällt das hier auf.
  try {
    // AK31: Deckblatt und letzte Seite des Reports können wegfallen. Dazwischen muss mindestens eine Seite bleiben.
    if ((await zaehleSeiten(daten)) < MIN_ANHANG_SEITEN) return { ok: false, grund: "zu_kurz" };
  } catch (fehler) {
    if (fehler instanceof PdfUnlesbar) return { ok: false, grund: "unlesbar" };
    throw fehler;
  }
  const zustand = leseZustand(d.db, id);
  if (zustand !== "mensch_uebernimmt" && zustand !== "dossier_entwurf") return { ok: false, grund: "zustand" };
  const ordner = dossierOrdner(d.konfig.datenOrdner, id);
  mkdirSync(ordner, { recursive: true });
  writeFileSync(path.join(ordner, "pricehubble-hand.pdf"), daten);
  d.db.exec("BEGIN");
  try {
    d.db
      .prepare(`UPDATE dossier SET ph_pdf = 'pricehubble-hand.pdf', ph_pdf_quelle = 'hand', ${OHNE_MARKTWERT}, geaendert_am = ? WHERE vorgang_id = ?`)
      .run(jetzt(), id);
    if (zustand === "mensch_uebernimmt") setzeZustand(d.db, id, "dossier_entwurf");
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("ph_hand_upload", { vorgang: id, bytes: daten.length });
  // 0.9.0: Die drei Werte gleich aus dem neuen PDF vortragen. Klappt das nicht, trägt der Prüfer sie ein.
  await trageMarktwertVor(d, id).catch(() => undefined);
  return { ok: true };
}

/**
 * Beim Start des Servers: Läufe, die noch als "läuft" gelten, sind mit dem alten Prozess
 * gestorben. Sie gehen an einen Menschen, statt ewig zu hängen.
 */
export function raeumeHaengendeLaeufeAuf(d: Pick<Abhaengigkeiten, "db" | "log">): number {
  const detail = "Der Server wurde während des Laufs beendet.";
  const haengend = d.db.prepare("SELECT id FROM vorgang WHERE zustand = 'ph_laeuft'").all() as unknown as { id: string }[];
  d.db.exec("BEGIN");
  try {
    d.db
      .prepare("UPDATE ph_lauf SET status = 'mensch_uebernimmt', grund = 'abgebrochen', detail = ?, beendet_am = ? WHERE status = 'laeuft'")
      .run(detail, jetzt());
    for (const v of haengend) setzeZustand(d.db, v.id, "mensch_uebernimmt", { grund: "abgebrochen", detail });
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  if (haengend.length > 0) d.log("ph_aufgeraeumt", { vorgaenge: haengend.length });
  return haengend.length;
}
