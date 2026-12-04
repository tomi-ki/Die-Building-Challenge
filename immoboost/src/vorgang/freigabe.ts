import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { jetzt } from "../db.js";
import { baueBefund } from "../dossier/befund.js";
import { befundHtml, deckblattHtml, HAUSDOSSIER_FUSS, leitfadenHtml, rahmenHtml, wertHtml } from "../dossier/druck.js";
import { baueLeitfaden } from "../dossier/foto-leitfaden.js";
import { baueObjekt } from "../dossier/objekt.js";
import { istMindestens } from "../domain/zustand.js";
import { dossierMail } from "../mail/vorlagen.js";
import { PdfNichtBereit, type PdfErzeuger } from "../pdf/erzeuger.js";
import { rastereSeiten, type SeitenArt } from "../pdf/raster.js";
import { analyseSeiten, fuehreHausdossierZusammen, MIN_ANHANG_SEITEN, PdfUnlesbar, seitenPlan, zaehleSeiten } from "../pdf/zusammen.js";
import type { Vermerk } from "../views/hausdossier.js";
import { datum } from "../views/layout.js";
import { ladeDossierBilder } from "./bildwerkstatt.js";
import { ladeAnzeigentext, ladeVorgang, leseZustand, setzeZustand, type Abhaengigkeiten } from "./dienst.js";
import { anhangHerkunft, brauchtMarktwert, ladeDossier, letzteSeiteWeg, phPdfPfad } from "./dossier.js";
import { ladeNeueAnzeige } from "./kauf.js";
import { abmeldeLink } from "./kontakt.js";
import { ladeWeitergabe, weitergabeLink } from "./weitergabe.js";

// AK14 und AK15: Das Hausdossier entsteht aus dem eigenen Befund und dem PriceHubble-PDF.
// Ohne Freigabe durch einen Menschen verlässt es das Haus nicht: Erst die Freigabe legt das
// fertige PDF ab und macht es für den Verkäufer sichtbar.

export interface FreigabeTeile extends Abhaengigkeiten {
  pdf: PdfErzeuger;
}

export const HAUSDOSSIER_DATEI = "hausdossier.pdf";
export const MIN_GRUND = 5;
export const MAX_GRUND = 500;

export type BauGrund = "zustand" | "kein_pdf" | "ph_unlesbar" | "pdf_nicht_bereit";
/** Die Freigabe scheitert zusätzlich, wenn zu einem echten PriceHubble-PDF der Marktwert fehlt (AK22). */
/** marke_sichtbar: Im sichtbaren Teil einer Seite der Marktanalyse steht der Name des Bewertungsdienstes (AK48). */
export type FreigabeGrund = BauGrund | "marktwert_fehlt" | "letzte_seite_fehlt" | "marke_sichtbar" | "laeuft" | "geaendert";
/** markeSichtbar: Seiten des PriceHubble-PDF (ab 1), auf denen dessen Name im sichtbaren Teil steht. Im Normalfall leer. */
export type BauErgebnis = { ok: true; pdf: Buffer; stand: string; markeSichtbar: number[] } | { ok: false; grund: BauGrund };

const dossierOrdner = (datenOrdner: string, id: string): string => path.join(datenOrdner, "dossier", id);

/**
 * Baut das Hausdossier als ein PDF aus einem Guss (AK31, AK46 bis AK48, ADR 0011): Deckblatt, Teil 1 mit eigener
 * Wert-Seite und der Marktanalyse, Teil 2 Befund, Teil 3 Foto-Leitfaden. Die Marktanalyse sind die Seiten des
 * PriceHubble-PDF ohne dessen Seite 1 und, wenn der Prüfer so entschieden hat, ohne dessen letzte Seite, als
 * beschnittene Bilder im eigenen Rahmen. Befund und Leitfaden entstehen zuerst, damit das Inhaltsverzeichnis auf
 * dem Deckblatt ihre Seitenzahlen kennt. Speichert nichts. Die Vorschau des Prüfers und die Freigabe nutzen
 * dieselbe Funktion, nur der Vermerk auf dem Deckblatt unterscheidet sich.
 */
export async function baueHausdossier(d: FreigabeTeile, id: string, vermerk: Vermerk): Promise<BauErgebnis> {
  const v = ladeVorgang(d.db, id);
  const dossier = v ? ladeDossier(d, id) : null;
  if (!v?.bewertung || !dossier) return { ok: false, grund: "zustand" };
  const phPfad = phPdfPfad(d, id);
  if (!phPfad) return { ok: false, grund: "kein_pdf" };
  const anhang = readFileSync(phPfad);
  try {
    const anhangSeiten = await zaehleSeiten(anhang);
    // Seite 1 weicht dem Deckblatt, die letzte Seite kann wegfallen. Ein Report ohne Seite dazwischen ist kein Report.
    if (anhangSeiten < MIN_ANHANG_SEITEN) return { ok: false, grund: "ph_unlesbar" };
    const herkunft = anhangHerkunft(d, id, dossier.phPdfQuelle);
    const ohneLetzte = letzteSeiteWeg(d, id, dossier);
    const befund = baueBefund({
      eckdaten: v.eckdaten,
      bewertung: v.bewertung,
      neueAnzeige: ladeNeueAnzeige(d, id),
      eingabe: dossier.eingabe,
      gewichte: d.konfig.gewichte,
      kapitalbindungProzentPa: d.konfig.kapitalbindungProzentPa,
      text: ladeAnzeigentext(d.db, id) ?? "",
      marktwert: dossier.marktwert,
      echtesPdf: herkunft !== "nachbau",
      preisAnnahmen: d.konfig.preisempfehlung,
    });
    const bilder = await ladeDossierBilder(d, id);
    const leitfaden = baueLeitfaden(befund.vermarktung.fotos, bilder);
    const standAm = vermerk.art === "freigegeben" ? vermerk.am : jetzt();
    // Die Marktanalyse: Seiten des PriceHubble-PDF als beschnittene Bilder. Vom Text des PDF kommt nichts ins Dossier.
    // AK49: Details, Beschreibung und Galerie stehen im Dossier als eigene Seiten. Die Seiten des Exports dazu fallen weg.
    const text = ladeAnzeigentext(d.db, id) ?? "";
    const objekt = baueObjekt(dossier.eingabe, text);
    const auslassen: SeitenArt[] = ["details", "beschreibung", ...(bilder.galerie.length > 0 ? (["galerie"] as const) : [])];
    const raster = await rastereSeiten(anhang, analyseSeiten(anhangSeiten, ohneLetzte), { auslassen });
    // Bleibt vom Export nichts übrig, ist er kein Report mit Marktanalyse.
    if (raster.bilder.length === 0) return { ok: false, grund: "ph_unlesbar" };
    if (raster.markeSichtbar.length > 0) d.log("dossier_marke_sichtbar", { vorgang: id, seiten: raster.markeSichtbar });
    // Kopf und Fußzeile legt das Zusammenführen auf jede Seite. Der Browser lässt oben Platz und druckt keine Fußzeile.
    const mitKopf = { fuss: false, rand: "kopf" } as const;
    const randlos = { fuss: false, rand: "ohne" } as const;
    const leitfadenPdf = await d.pdf.ausHtml(await leitfadenHtml(leitfaden), "", mitKopf);
    const befundPdf = await d.pdf.ausHtml(await befundHtml({ b: befund }), "", mitKopf);
    const flaeche = dossier.eingabe.felder.find((f) => f.feld === "wohnflaeche_m2")?.wert;
    // Die Wert-Seite nennt die Seiten der Marktanalyse hinter sich. Die hängen an ihrer eigenen Länge: im Normalfall eine Seite.
    const baueWert = async (eigeneSeiten: number): Promise<Buffer> =>
      d.pdf.ausHtml(
        await wertHtml({
          b: befund,
          objekt,
          galerie: bilder.galerie,
          wohnflaecheM2: typeof flaeche === "number" && flaeche > 0 ? flaeche : null,
          herkunft,
          analyse: { von: 2 + eigeneSeiten, bis: 1 + eigeneSeiten + raster.bilder.length },
        }),
        "",
        mitKopf,
      );
    let wertPdf = await baueWert(1);
    const wertSeiten = await zaehleSeiten(wertPdf);
    if (wertSeiten !== 1) wertPdf = await baueWert(wertSeiten);
    const rahmenPdf = await d.pdf.ausHtml(await rahmenHtml(`Hausdossier · Stand ${datum(standAm)}`), "", randlos);
    const plan = seitenPlan({ wert: wertSeiten, analyse: raster.bilder.length, befund: await zaehleSeiten(befundPdf), leitfaden: await zaehleSeiten(leitfadenPdf) });
    const deckblattPdf = await d.pdf.ausHtml(
      await deckblattHtml({
        titel: v.eckdaten?.titel ?? null,
        ort: v.eckdaten ? [v.eckdaten.plz, v.eckdaten.ort].filter(Boolean).join(" ") || null : null,
        vermerk,
        standAm,
        anhangHerkunft: herkunft,
        plan,
        titelbild: bilder.titelbild,
        mitKiBildern: leitfaden.mitKi,
        attrappe: v.bewertung.pruefer === "attrappe",
        preis: befund.preis,
        eckdaten: befund.report.eckdaten,
      }),
      "",
      randlos,
    );
    const pdf = await fuehreHausdossierZusammen({
      deckblatt: deckblattPdf,
      wert: wertPdf,
      analyse: raster.bilder,
      rahmen: rahmenPdf,
      befund: befundPdf,
      leitfaden: leitfadenPdf,
      titel: `ImmoBoost-Hausdossier: ${v.eckdaten?.titel ?? dossier.titel}`,
      fuss: HAUSDOSSIER_FUSS,
    });
    return { ok: true, pdf, stand: dossier.geaendertAm, markeSichtbar: raster.markeSichtbar };
  } catch (fehler) {
    if (fehler instanceof PdfUnlesbar && fehler.teil !== "befund") return { ok: false, grund: "ph_unlesbar" };
    if (fehler instanceof PdfNichtBereit) {
      d.log("pdf_fehler", { vorgang: id, fehler: fehler.message });
      return { ok: false, grund: "pdf_nicht_bereit" };
    }
    throw fehler;
  }
}

export interface PruefungAnsicht {
  entscheidung: "freigegeben" | "zurueckgewiesen";
  grund: string | null;
  durch: string;
  erstelltAm: string;
}

/** Alle Entscheidungen des Prüfers zu einem Vorgang, die neueste zuerst. */
export function ladePruefungen(d: Pick<Abhaengigkeiten, "db">, id: string): PruefungAnsicht[] {
  const zeilen = d.db
    .prepare("SELECT entscheidung, grund, durch, erstellt_am FROM dossier_pruefung WHERE vorgang_id = ? ORDER BY id DESC")
    .all(id) as unknown as { entscheidung: PruefungAnsicht["entscheidung"]; grund: string | null; durch: string; erstellt_am: string }[];
  return zeilen.map((z) => ({ entscheidung: z.entscheidung, grund: z.grund, durch: z.durch, erstelltAm: z.erstellt_am }));
}

export type SendeErgebnis = { ok: true; mail: boolean } | { ok: false; grund: "zustand" };

/**
 * Stellt das freigegebene Dossier zu: Mail mit den Links, dann "gesendet". Hat der Verkäufer seine
 * Einwilligung für Mails widerrufen, gibt es keine Adresse mehr. Dann liegt das Dossier nur auf seiner Seite.
 * Wirft, wenn der Versand scheitert. Der Vorgang bleibt dann auf "freigegeben".
 */
export async function sendeDossier(d: Abhaengigkeiten, id: string): Promise<SendeErgebnis> {
  if (leseZustand(d.db, id) !== "freigegeben" || sendet.has(id)) return { ok: false, grund: "zustand" };
  sendet.add(id);
  try {
    return await stelleZu(d, id);
  } finally {
    sendet.delete(id);
  }
}

// Der Versand wartet auf den Mail-Dienst. Kommt "Noch einmal senden" in dieser Zeit ein zweites Mal, geht keine zweite Mail raus.
const sendet = new Set<string>();

async function stelleZu(d: Abhaengigkeiten, id: string): Promise<SendeErgebnis> {
  const k = d.db.prepare("SELECT email FROM kontakt WHERE vorgang_id = ? AND bestaetigt_am IS NOT NULL").get(id) as { email: string } | undefined;
  if (k) {
    const m = dossierMail({
      basisUrl: d.konfig.basisUrl,
      id,
      titel: ladeVorgang(d.db, id)?.eckdaten?.titel ?? null,
      abmeldeLink: abmeldeLink(d.konfig.basisUrl, d.geheimnis, id),
      weitergabeLink: ladeWeitergabe(d, id)?.aktiv ? weitergabeLink(d.konfig.basisUrl, d.geheimnis, id) : null,
    });
    await d.mailer.sende({ vorgangId: id, art: "dossier", empfaenger: k.email, betreff: m.betreff, text: m.text });
  }
  const zeit = jetzt();
  d.db.exec("BEGIN");
  try {
    d.db.prepare("UPDATE dossier SET gesendet_am = ?, geaendert_am = ? WHERE vorgang_id = ?").run(zeit, zeit, id);
    setzeZustand(d.db, id, "gesendet");
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("dossier_gesendet", { vorgang: id, mail: Boolean(k) });
  return { ok: true, mail: Boolean(k) };
}

export type FreigabeErgebnis = { ok: true; gesendet: boolean } | { ok: false; grund: FreigabeGrund };

// Schützt vor doppelter Freigabe, wenn jemand den Knopf zweimal drückt.
const inArbeit = new Set<string>();

/**
 * "Freigeben und senden": Der Prüfer gibt den Entwurf frei, und zwar den Stand, den er gesehen hat. Das fertige PDF entsteht mit dem
 * Freigabe-Vermerk, wird abgelegt, und der Verkäufer bekommt es per Mail und auf seiner Seite.
 * Scheitert der Bau, ändert sich nichts. Scheitert nur der Versand, bleibt der Vorgang auf
 * "freigegeben" und der Prüfer sendet nach.
 */
export async function gibFrei(d: FreigabeTeile, id: string, durch: string, gesehenerStand?: string): Promise<FreigabeErgebnis> {
  if (leseZustand(d.db, id) !== "dossier_entwurf") return { ok: false, grund: "zustand" };
  if (inArbeit.has(id)) return { ok: false, grund: "laeuft" };
  // Das Formular des Prüfers trägt den Stand des Entwurfs, den er gesehen hat. Kam inzwischen ein
  // anderes PDF dazu (zweites Fenster, zweiter Prüfer), gibt er nicht ungesehen etwas Neues frei.
  const vorher = ladeDossier(d, id);
  if (gesehenerStand !== undefined && vorher?.geaendertAm !== gesehenerStand) return { ok: false, grund: "geaendert" };
  // AK22: Zu einem echten PriceHubble-PDF gehört der Marktwert, den der Prüfer daraus abliest. Ohne ihn keine Freigabe.
  if (vorher && brauchtMarktwert(d, id, vorher) && !vorher.marktwert) return { ok: false, grund: "marktwert_fehlt" };
  // AK31: Bei einem echten PriceHubble-PDF entscheidet ein Mensch über die letzte Seite. Im Zweifel hält die Freigabe an.
  if (vorher && brauchtMarktwert(d, id, vorher) && !vorher.letzteSeite) return { ok: false, grund: "letzte_seite_fehlt" };
  inArbeit.add(id);
  try {
    const am = jetzt();
    const bau = await baueHausdossier(d, id, { art: "freigegeben", am });
    if (!bau.ok) return bau;
    // AK48: Das Dossier nennt den Bewertungsdienst nicht. Steht sein Name sichtbar auf einer Seite, hält die Freigabe an.
    if (bau.markeSichtbar.length > 0) return { ok: false, grund: "marke_sichtbar" };
    // Der Bau dauert. Hat sich inzwischen etwas geändert (neues PDF von Hand, Zurückweisung), gilt die Freigabe nicht.
    if (leseZustand(d.db, id) !== "dossier_entwurf") return { ok: false, grund: "zustand" };
    if (ladeDossier(d, id)?.geaendertAm !== bau.stand) return { ok: false, grund: "geaendert" };

    const ordner = dossierOrdner(d.konfig.datenOrdner, id);
    mkdirSync(ordner, { recursive: true });
    const ziel = path.join(ordner, HAUSDOSSIER_DATEI);
    writeFileSync(`${ziel}.neu`, bau.pdf);
    d.db.exec("BEGIN");
    try {
      d.db
        .prepare("UPDATE dossier SET hausdossier_pdf = ?, freigabe_durch = ?, freigabe_am = ?, geaendert_am = ? WHERE vorgang_id = ?")
        .run(HAUSDOSSIER_DATEI, durch, am, am, id);
      d.db
        .prepare("INSERT INTO dossier_pruefung (vorgang_id, entscheidung, grund, durch, erstellt_am) VALUES (?, 'freigegeben', NULL, ?, ?)")
        .run(id, durch, am);
      renameSync(`${ziel}.neu`, ziel);
      setzeZustand(d.db, id, "freigegeben");
      d.db.exec("COMMIT");
    } catch (fehler) {
      d.db.exec("ROLLBACK");
      throw fehler;
    }
    d.log("dossier_freigegeben", { vorgang: id, bytes: bau.pdf.length });
  } finally {
    inArbeit.delete(id);
  }
  try {
    return { ok: true, gesendet: (await sendeDossier(d, id)).ok };
  } catch (fehler) {
    d.log("mail_fehler", { vorgang: id, art: "dossier", fehler: String(fehler).split("\n")[0] });
    return { ok: true, gesendet: false };
  }
}

export type Zurueckweisung = { ok: true } | { ok: false; grund: "zustand" | "grund" };

/**
 * Der Prüfer weist den Entwurf zurück. Der Verkäufer bekommt nichts, ein Mensch übernimmt:
 * neues PDF von Hand hochladen oder den Lauf noch einmal starten. Der Grund ist Pflicht.
 */
export function weiseZurueck(d: Abhaengigkeiten, id: string, durch: string, grundRoh: string): Zurueckweisung {
  if (leseZustand(d.db, id) !== "dossier_entwurf" || inArbeit.has(id)) return { ok: false, grund: "zustand" };
  const grund = grundRoh.replace(/\s+/g, " ").trim();
  if (grund.length < MIN_GRUND || grund.length > MAX_GRUND) return { ok: false, grund: "grund" };
  d.db.exec("BEGIN");
  try {
    d.db
      .prepare("INSERT INTO dossier_pruefung (vorgang_id, entscheidung, grund, durch, erstellt_am) VALUES (?, 'zurueckgewiesen', ?, ?, ?)")
      .run(id, grund, durch, jetzt());
    setzeZustand(d.db, id, "mensch_uebernimmt", { grund: "zurueckgewiesen", detail: grund });
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("dossier_zurueckgewiesen", { vorgang: id });
  return { ok: true };
}

/** Der Pfad des freigegebenen Hausdossiers. null vor der Freigabe: Ohne Freigabe geht nichts raus. */
export function hausdossierPfad(d: Pick<Abhaengigkeiten, "db" | "konfig">, id: string): string | null {
  const zustand = leseZustand(d.db, id);
  if (!zustand || !istMindestens(zustand, "freigegeben")) return null;
  const dossier = ladeDossier(d, id);
  if (!dossier?.hausdossierPdf || !dossier.freigabeAm) return null;
  const pfad = path.join(dossierOrdner(d.konfig.datenOrdner, id), dossier.hausdossierPdf);
  return existsSync(pfad) ? pfad : null;
}
