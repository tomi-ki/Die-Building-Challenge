import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { AnzeigenAbrufer } from "../anzeige/abruf.js";
import { UngueltigesBild, verarbeiteBild, type VerarbeitetesBild } from "../anzeige/bilder.js";
import { ladeDemoAnzeige } from "../anzeige/demo.js";
import { alsAnzeigentext, pruefeAnzeigenLink } from "../anzeige/kleinanzeigen.js";
import { findeMarktband } from "../anzeige/marktband.js";
import { jetzt } from "../db.js";
import { BEREICH_KEYS, bereichName } from "../domain/bereiche.js";
import { pausenPlan, PLAN } from "../domain/fortschritt.js";
import type { PruefErgebnis } from "../ki/pruefer.js";
import { warte } from "../warte.js";
import { pruefeBelege, rechne } from "./auswertung.js";
import { istVorgangsId, leseZustand, neueId, protokolliereLauf, setzeZustand, type Abhaengigkeiten, type Quelle } from "./dienst.js";
import { laufSchluessel, legeLaufAn, oeffneSchreiber, registriere, stoppe, type LaufSchreiber } from "./lauf.js";
import { loescheVorgang } from "./loeschen.js";

// Der Gratis-Check als Lauf im Hintergrund (AK25 bis AK30, ADR 0009). Jeder Schritt meldet Beginn und
// Ende an der Stelle, an der die Arbeit geschieht. Der Lauf endet immer in "geprueft" oder
// "kein_ergebnis", außer der Nutzer bricht ab: Dann wird der Vorgang gelöscht.

export const MAX_TEXT = 20_000;

export interface CheckTeile extends Abhaengigkeiten {
  abrufer: AnzeigenAbrufer;
}

export type CheckAuftrag =
  | { quelle: "demo"; maklerKennung: string | null }
  | { quelle: "link"; link: string; maklerKennung: string | null }
  /** dateien: die hochgeladenen Bilder, noch ungeprüft. Sie liegen bis zum Schritt "Fotos aufbereiten" im Arbeitsspeicher. */
  | { quelle: "text"; link: string | null; text: string; dateien: Buffer[]; maklerKennung: string | null };

export interface CheckStart {
  id: string;
  /** Erfüllt sich, wenn der Lauf zu Ende ist, egal wie. Wirft nie. */
  fertig: Promise<void>;
}

const zahl = new Intl.NumberFormat("de-DE");
const fotos = (n: number, wort: string): string => (n === 0 ? `Keine Fotos ${wort}` : n === 1 ? `1 Foto ${wort}` : `${n} Fotos ${wort}`);
const PREIS = /\d[\d.]*\s*(?:€|EUR|Euro)/i;

/** Was der Nutzer selbst eingegeben hat. Damit füllt die Startseite das Formular wieder (AK28, AK29). */
export interface FormularWerte {
  link: string;
  text: string;
  eigene: boolean;
}

export function formularWerte(db: DatabaseSync, id: string): FormularWerte | null {
  if (!istVorgangsId(id)) return null;
  const a = db.prepare("SELECT quelle, link, rohtext FROM anzeige WHERE vorgang_id = ?").get(id) as
    | { quelle: Quelle; link: string | null; rohtext: string }
    | undefined;
  if (!a) return null;
  // Abgerufener Text ist nicht die Eingabe des Nutzers: Zurück kommt nur, was er selbst eingefügt hat.
  return { link: a.link ?? "", text: a.quelle === "text" ? a.rohtext : "", eigene: a.quelle === "link" };
}

/** Legt Vorgang und Lauf an und startet die Arbeit im Hintergrund. Antwortet sofort. */
export function starteCheck(t: CheckTeile, a: CheckAuftrag): CheckStart {
  const { db, konfig } = t;
  const id = neueId();
  const zeit = jetzt();
  const demo = a.quelle === "demo" ? ladeDemoAnzeige(konfig.demoOrdner) : null;
  const plan = a.quelle !== "text" ? PLAN.checkLink : a.dateien.length > 0 ? PLAN.checkText : PLAN.checkTextOhneFotos;

  let laufId: number;
  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO vorgang (id, zustand, makler_kennung, erstellt_am, geaendert_am) VALUES (?, 'eingegeben', ?, ?, ?)").run(
      id,
      a.maklerKennung,
      zeit,
      zeit,
    );
    // Bei Link und Beispiel steht der Text erst nach dem Schritt "Anzeige lesen" da.
    db.prepare("INSERT INTO anzeige (vorgang_id, quelle, link, rohtext) VALUES (?, ?, ?, ?)").run(
      id,
      a.quelle,
      a.quelle === "demo" ? demo!.link : a.link,
      a.quelle === "text" ? a.text : "",
    );
    laufId = legeLaufAn(db, id, "check", plan);
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }

  const abbruch = new AbortController();
  const s = oeffneSchreiber(db, laufId);
  const fertig = fuehreAus(t, id, s, a, plan, abbruch.signal)
    .catch((fehler: unknown) => rette(t, id, s, abbruch.signal, fehler))
    .finally(() => {
      // Ein abgebrochener Lauf räumt seine eigenen Dateien weg, auch wenn er nach dem Löschen noch geschrieben hat.
      if (abbruch.signal.aborted) rmSync(path.join(konfig.datenOrdner, "uploads", id), { recursive: true, force: true });
    });
  registriere(t.laeufe, laufSchluessel("check", id), abbruch, fertig);
  return { id, fertig };
}

/** Der Lauf ist an einer Stelle gescheitert, mit der niemand gerechnet hat: Er endet mit Fehler, statt zu hängen. */
function rette(t: CheckTeile, id: string, s: LaufSchreiber, signal: AbortSignal, fehler: unknown): void {
  if (signal.aborted) return;
  const detail = String(fehler).split("\n")[0]!.slice(0, 300);
  try {
    s.scheitere(s.laufender() ?? "", "fehler");
    if (leseZustand(t.db, id) === "eingegeben") setzeZustand(t.db, id, "kein_ergebnis", { grund: "fehler", detail });
    t.log("check_fehler", { vorgang: id, fehler: detail });
  } catch {
    // Mehr geht hier nicht. Beim nächsten Start räumt raeumeHaengendeChecksAuf auf.
  }
}

/** Namensteil der gelieferten Datei, wenn daneben ein beschnittenes Foto liegt: `01-ab12cd.roh.jpg`. */
export const ROH_KENNUNG = "roh";

function speichereBilder(db: DatabaseSync, datenOrdner: string, id: string, bilder: VerarbeitetesBild[]): void {
  if (bilder.length === 0) return;
  const ordner = path.join(datenOrdner, "uploads", id);
  mkdirSync(ordner, { recursive: true });
  db.exec("BEGIN");
  try {
    bilder.forEach((b, i) => {
      const nummer = i + 1;
      const name = `${String(nummer).padStart(2, "0")}-${randomBytes(6).toString("hex")}`;
      const datei = `${name}.${b.endung}`;
      const kiDatei = `${name}.ki.jpg`;
      writeFileSync(path.join(ordner, datei), b.original);
      writeFileSync(path.join(ordner, kiDatei), b.ki);
      // Wurde ein weißer Rand abgeschnitten, bleibt die gelieferte Datei daneben liegen, unverändert.
      if (b.unbeschnitten) writeFileSync(path.join(ordner, `${name}.${ROH_KENNUNG}.${b.endung}`), b.unbeschnitten);
      db.prepare("INSERT INTO bild (vorgang_id, nummer, datei, ki_datei, breite, hoehe) VALUES (?, ?, ?, ?, ?, ?)").run(
        id,
        nummer,
        datei,
        kiDatei,
        b.breite,
        b.hoehe,
      );
    });
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }
}

async function fuehreAus(t: CheckTeile, id: string, s: LaufSchreiber, a: CheckAuftrag, plan: readonly string[], signal: AbortSignal): Promise<void> {
  const { db, konfig } = t;
  // Schaulauf der Demo: nur mit festen Antworten. Mit echter KI wartet nichts künstlich.
  const pause = t.pruefer.name === "attrappe" ? pausenPlan(plan, konfig.demoPauseMs) : {};
  const halte = (key: string, teile = 1): Promise<void> => warte((pause[key] ?? 0) / teile, signal);
  // Abgebrochen, oder jemand anderes hat den Lauf beendet (Aufräumen nach einem Neustart): Dann schreibt er nichts mehr.
  const weg = (): boolean => signal.aborted || !s.offen();
  const scheitere = (key: string, grund: string, detail: string): void => {
    s.scheitere(key, grund);
    if (leseZustand(db, id) === "eingegeben") setzeZustand(db, id, "kein_ergebnis", { grund, detail });
    t.log("kein_ergebnis", { vorgang: id, schritt: key, grund, detail });
  };

  let text: string;
  let roh: Buffer[];
  // Bei eigenen Uploads ist eine Datei, die kein Bild ist, ein Fehler. Aus einer abgerufenen Anzeige wird sie übersprungen.
  const streng = a.quelle === "text";

  if (a.quelle === "text") {
    s.beginne("eingabe");
    text = a.text;
    roh = a.dateien;
    s.fakt("eingabe", `Text mit ${zahl.format(text.length)} Zeichen`);
    s.fakt("eingabe", fotos(roh.length, "übernommen"));
    await halte("eingabe");
    if (weg()) return;
    s.beende("eingabe");
  } else if (a.quelle === "demo") {
    // Die Beispiel-Anzeige liegt im Repo. Die Schritte sind dieselben, gelesen wird von der Platte statt aus dem Netz.
    const demo = ladeDemoAnzeige(konfig.demoOrdner);
    s.beginne("link");
    s.fakt("link", "Beispiel-Anzeige erkannt. Abgerufen wird nichts.");
    await halte("link");
    if (weg()) return;
    s.beende("link");

    s.beginne("lesen");
    text = demo.text;
    db.prepare("UPDATE anzeige SET rohtext = ? WHERE vorgang_id = ?").run(text, id);
    s.fakt("lesen", `Titel mit ${text.split("\n")[0]!.trim().length} Zeichen`);
    if (PREIS.test(text)) s.fakt("lesen", "Preis erkannt");
    s.fakt("lesen", fotos(demo.bilder.length, "gefunden"));
    await halte("lesen");
    if (weg()) return;
    s.beende("lesen");

    s.beginne("fotos_laden");
    roh = [];
    s.teil("fotos_laden", { fertig: 0, gesamt: demo.bilder.length, name: null });
    for (const [i, b] of demo.bilder.entries()) {
      roh.push(readFileSync(path.join(konfig.demoOrdner, "bilder", b.datei)));
      s.teil("fotos_laden", { fertig: i + 1, gesamt: demo.bilder.length, name: null });
      await halte("fotos_laden", demo.bilder.length);
      if (weg()) return;
    }
    s.beende("fotos_laden");
  } else {
    s.beginne("link");
    // Geprüft vor jeder Anfrage (ADR 0005): nur ein Link auf eine einzelne Anzeige bei kleinanzeigen.de.
    if (!pruefeAnzeigenLink(a.link)) return scheitere("link", "abruf_kein_anzeigen_link", "Kein Link zu einer Anzeige auf kleinanzeigen.de.");
    s.beende("link");

    s.beginne("lesen");
    let seiteDa = false;
    const seiteGelesen = (titelZeichen: number, preis: boolean, anzahl: number): void => {
      seiteDa = true;
      s.fakt("lesen", `Titel mit ${titelZeichen} Zeichen`);
      if (preis) s.fakt("lesen", "Preis erkannt");
      s.fakt("lesen", fotos(anzahl, "gefunden"));
      s.beende("lesen");
      s.beginne("fotos_laden");
      s.teil("fotos_laden", { fertig: 0, gesamt: anzahl, name: null });
    };
    const abruf = await t.abrufer.hole(a.link, {
      signal,
      melde: (e) => {
        if (e.art === "seite") seiteGelesen(e.titelZeichen, e.preis, e.fotos);
        else s.teil("fotos_laden", { fertig: e.nummer, gesamt: e.von, name: null });
      },
    });
    if (weg() || (!abruf.ok && abruf.grund === "abgebrochen")) return;
    t.log("abruf", { ok: abruf.ok, grund: abruf.ok ? null : abruf.grund, bilder: abruf.ok ? abruf.bilder.length : 0 });
    if (!abruf.ok) return scheitere(seiteDa ? "fotos_laden" : "lesen", `abruf_${abruf.grund}`, `Abruf gescheitert: ${abruf.grund}`);
    // Ein Abrufer, der unterwegs nichts meldet, zieht die Schritte hier nach.
    if (!seiteDa) seiteGelesen(abruf.anzeige.titel.length, abruf.anzeige.preis !== null, abruf.anzeige.bildUrls.length);
    if (abruf.bilder.length < abruf.anzeige.bildUrls.length) s.fakt("fotos_laden", `${abruf.bilder.length} davon geladen`);
    s.beende("fotos_laden");
    text = alsAnzeigentext(abruf.anzeige).slice(0, MAX_TEXT);
    db.prepare("UPDATE anzeige SET link = ?, rohtext = ? WHERE vorgang_id = ?").run(abruf.link, text, id);
    roh = abruf.bilder;
  }

  const bilder: VerarbeitetesBild[] = [];
  if (plan.includes("fotos_aufbereiten")) {
    s.beginne("fotos_aufbereiten");
    s.teil("fotos_aufbereiten", { fertig: 0, gesamt: roh.length, name: null });
    for (const [i, daten] of roh.entries()) {
      try {
        bilder.push(await verarbeiteBild(daten));
      } catch (fehler) {
        if (!(fehler instanceof UngueltigesBild)) throw fehler;
        if (streng) return scheitere("fotos_aufbereiten", "bild_ungueltig", fehler.message);
      }
      if (weg()) return;
      s.teil("fotos_aufbereiten", { fertig: i + 1, gesamt: roh.length, name: null });
      await halte("fotos_aufbereiten", roh.length);
      if (weg()) return;
    }
    if (bilder.length < roh.length) s.fakt("fotos_aufbereiten", `${roh.length - bilder.length} Datei ohne lesbares Bild übersprungen`);
    const ohneRand = bilder.flatMap((b, i) => (b.rand ? [i + 1] : []));
    if (ohneRand.length > 0) {
      s.fakt("fotos_aufbereiten", `Bei ${ohneRand.length} ${ohneRand.length === 1 ? "Foto" : "Fotos"} den weißen Rand entfernt`);
      t.log("rand_entfernt", { vorgang: id, fotos: ohneRand });
    }
    speichereBilder(db, konfig.datenOrdner, id, bilder);
    s.beende("fotos_aufbereiten");
  }

  // Die KI bewertet. Unterwegs kommt nur an, wie weit sie ist: Zähler, Name des Bereichs, erkannte Eckdaten.
  s.beginne("bewerten");
  s.teil("bewerten", { fertig: 0, gesamt: BEREICH_KEYS.length, name: null });
  const marktband = findeMarktband(path.join(konfig.demoOrdner, "marktband.json"), text);
  let ergebnis: PruefErgebnis;
  try {
    ergebnis = await t.pruefer.pruefe(
      { text, bilder: bilder.map((b, i) => ({ nummer: i + 1, jpeg: b.ki })), marktband, istDemo: a.quelle === "demo", zweck: "gratis_check" },
      {
        signal,
        melde: (k) => {
          if (k.art !== "bewertung") return;
          s.teil("bewerten", { fertig: k.fertig, gesamt: BEREICH_KEYS.length, name: k.aktuell ? bereichName(k.aktuell) : null });
          if (k.erkannt.length > 0) s.setzeFakt("bewerten", "Erkannt:", `Erkannt: ${k.erkannt.join(", ")}`);
        },
      },
    );
  } catch (fehler) {
    t.log("check_fehler", { vorgang: id, fehler: String(fehler) });
    ergebnis = { ok: false, grund: "fehler", detail: "Unerwarteter Fehler bei der Prüfung." };
  }
  // Auch nach einem Abbruch: Was der Aufruf bis dahin gekostet hat, steht im Kostenprotokoll (AK29).
  if (ergebnis.lauf) protokolliereLauf(t, id, "gratis_check", ergebnis.lauf);
  if (weg() || (!ergebnis.ok && ergebnis.grund === "abgebrochen")) return;
  if (!ergebnis.ok) return scheitere("bewerten", ergebnis.grund, ergebnis.detail);
  s.teil("bewerten", { fertig: BEREICH_KEYS.length, gesamt: BEREICH_KEYS.length, name: null });
  s.beende("bewerten");

  s.beginne("belege");
  const belegt = pruefeBelege(ergebnis.bewertung, { text, bildAnzahl: bilder.length });
  await halte("belege");
  if (weg()) return;
  if (!belegt.ok) return scheitere("belege", belegt.grund, belegt.detail);
  s.fakt("belege", `${belegt.b.belegeGeprueft} Belege geprüft`);
  s.beende("belege");

  s.beginne("punktzahl");
  const r = rechne(belegt.b, konfig.gewichte);
  await halte("punktzahl");
  if (weg()) return;
  if (!r.ok) return scheitere("punktzahl", r.grund, r.detail);
  const auswertung = r.a;

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO bewertung (vorgang_id, score, bereiche_json, verworfen_json, hebel_json, kurzurteil,
         marktband_json, gewichte_fassung, pruefer, erstellt_am, fragen_json, bilder_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      auswertung.score,
      JSON.stringify(auswertung.bereiche),
      JSON.stringify(auswertung.nichtBewertet),
      JSON.stringify(auswertung.hebel),
      ergebnis.bewertung.kurzurteil,
      marktband ? JSON.stringify(marktband) : null,
      konfig.gewichte.fassung,
      t.pruefer.name,
      jetzt(),
      JSON.stringify(auswertung.fragen),
      JSON.stringify(auswertung.bilder),
    );
    db.prepare("UPDATE anzeige SET eckdaten_json = ? WHERE vorgang_id = ?").run(JSON.stringify(ergebnis.bewertung.eckdaten), id);
    setzeZustand(db, id, "geprueft");
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }
  s.beende("punktzahl");
  s.schliesse("fertig");
  t.log("geprueft", { vorgang: id, score: auswertung.score, hebel: auswertung.hebel, verworfen: auswertung.nichtBewertet });
}

export type CheckAbbruch = { ok: true; werte: FormularWerte } | { ok: false; grund: "unbekannt" | "fertig" };

/**
 * Der Nutzer bricht den Check ab (AK29): Abruf und KI-Aufruf enden, der Vorgang wird mit allem gelöscht,
 * was dazu abgerufen oder hochgeladen wurde. Zurück kommt, was der Nutzer selbst eingegeben hat.
 * Die Kosten bis zum Abbruch bleiben in ki_lauf stehen: Die Tabelle hängt nicht am Vorgang.
 */
export async function brichCheckAb(t: CheckTeile, id: string): Promise<CheckAbbruch> {
  const vorher = leseZustand(t.db, id);
  if (!vorher) return { ok: false, grund: "unbekannt" };
  if (vorher !== "eingegeben" && vorher !== "kein_ergebnis") return { ok: false, grund: "fertig" };
  const werte = formularWerte(t.db, id);
  if (!werte) return { ok: false, grund: "unbekannt" };
  const stopp = await stoppe(t.laeufe, laufSchluessel("check", id));
  // Der Lauf war schneller: Es gibt ein Ergebnis, also nichts zu löschen.
  const danach = leseZustand(t.db, id);
  if (danach !== "eingegeben" && danach !== "kein_ergebnis") return { ok: false, grund: danach ? "fertig" : "unbekannt" };
  loescheVorgang(t.db, t.konfig.datenOrdner, id);
  t.log("check_abgebrochen", { vorgang: id, stopp });
  return { ok: true, werte };
}

/**
 * Beim Start des Servers: Läufe, die noch als "läuft" gelten, sind mit dem alten Prozess gestorben.
 * Sie enden mit Fehler am Schritt, ein Check dazu in "kein_ergebnis". So zeigt kein Vorgang ewig "läuft".
 */
export function raeumeHaengendeChecksAuf(d: Pick<Abhaengigkeiten, "db" | "log">): number {
  const detail = "Der Server wurde während des Laufs beendet.";
  const laeufe = d.db.prepare("SELECT id FROM lauf WHERE status = 'laeuft'").all() as unknown as { id: number }[];
  const haengend = d.db.prepare("SELECT id FROM vorgang WHERE zustand = 'eingegeben'").all() as unknown as { id: string }[];
  d.db.exec("BEGIN");
  try {
    for (const l of laeufe) {
      const s = oeffneSchreiber(d.db, l.id);
      s.scheitere(s.laufender() ?? "", "neustart");
    }
    for (const v of haengend) setzeZustand(d.db, v.id, "kein_ergebnis", { grund: "neustart", detail });
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  if (laeufe.length + haengend.length > 0) d.log("laeufe_aufgeraeumt", { laeufe: laeufe.length, vorgaenge: haengend.length });
  return laeufe.length;
}
