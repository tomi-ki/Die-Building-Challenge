import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { Rasterbild } from "./raster.js";

/** Ein PDF lässt sich nicht lesen: kaputt, verschlüsselt oder gar kein PDF. */
export class PdfUnlesbar extends Error {
  constructor(
    readonly teil: "befund" | "anhang" | "datei",
    grund: string,
  ) {
    super(`PDF nicht lesbar (${teil}): ${grund}`);
    this.name = "PdfUnlesbar";
  }
}

async function lade(daten: Uint8Array, teil: "befund" | "anhang" | "datei"): Promise<PDFDocument> {
  try {
    // Verschlüsselte PDFs lehnt pdf-lib ab. Das ist gewollt: Deren Seiten ließen sich nicht sauber übernehmen.
    const doc = await PDFDocument.load(daten, { updateMetadata: false });
    if (doc.getPageCount() < 1) throw new Error("keine Seiten");
    return doc;
  } catch (fehler) {
    throw new PdfUnlesbar(teil, fehler instanceof Error ? (fehler.message.split("\n")[0] ?? "") : String(fehler));
  }
}

/** Zahl der Seiten. Wirft PdfUnlesbar, wenn die Datei kein lesbares PDF ist. */
export async function zaehleSeiten(daten: Uint8Array): Promise<number> {
  return (await lade(daten, "datei")).getPageCount();
}

/**
 * Vom Export des Bewertungsdienstes fällt Seite 1 immer weg: An ihre Stelle tritt das eigene Deckblatt. Die letzte
 * Seite fällt weg, wenn der Aufrufer das sagt (letzteSeiteWeg). Im echten Export ist sie die Seite "Preisstrategie"
 * mit dem Ansprechpartner des Kontos (gemessen am Export vom 03.12.2026, Entscheidung von Christian am selben Tag).
 * Diese Datei zählt nur Seiten und liest keinen Inhalt: Ob die letzte Seite wirklich diese Seite ist, bestätigt
 * der Prüfer vor der Freigabe. Ein Export hat mindestens Deckblatt, eine Inhaltsseite und die letzte Seite.
 */
export const MIN_ANHANG_SEITEN = 3;

/** Die Seiten des Exports (ab 1 gezählt), die als Marktanalyse ins Hausdossier kommen. */
export function analyseSeiten(anhang: number, letzteSeiteWeg: boolean): number[] {
  if (!Number.isInteger(anhang) || anhang < MIN_ANHANG_SEITEN) throw new PdfUnlesbar("anhang", "weniger als drei Seiten");
  const bis = letzteSeiteWeg ? anhang - 1 : anhang;
  return Array.from({ length: bis - 1 }, (_, i) => i + 2);
}

export interface Bereich {
  von: number;
  bis: number;
}

/** Wo im fertigen Hausdossier welcher Teil steht. Seite 1 ist immer das Deckblatt. */
export interface SeitenPlan {
  gesamt: number;
  /** Teil 1: die eigene Wert-Seite, dahinter die Seiten der Marktanalyse im eigenen Rahmen. */
  marktwert: Bereich;
  /** Teil 2: unser Befund. */
  befund: Bereich;
  /** Teil 3: der Foto-Leitfaden. */
  leitfaden: Bereich;
}

/** Rechnet die Seitenzahlen des Inhaltsverzeichnisses (AK46). Jede Angabe ist eine Zahl von Seiten. */
export function seitenPlan(p: { wert: number; analyse: number; befund: number; leitfaden: number }): SeitenPlan {
  const marktwertBis = 1 + p.wert + p.analyse;
  const leitfadenVon = marktwertBis + p.befund + 1;
  return {
    gesamt: marktwertBis + p.befund + p.leitfaden,
    marktwert: { von: 2, bis: marktwertBis },
    befund: { von: marktwertBis + 1, bis: leitfadenVon - 1 },
    leitfaden: { von: leitfadenVon, bis: leitfadenVon + p.leitfaden - 1 },
  };
}

const MM = 72 / 25.4;
const A4: [number, number] = [595.28, 841.89];
/** Feld auf der Seite, in dem das Bild einer Seite der Marktanalyse steht. Darüber der Kopf, darunter der Fuß. */
const BILDFELD_MM = { links: 14, rechts: 14, oben: 23, unten: 17 };
/** Standardschriften im PDF kennen nur WinAnsi. Alles andere wird ersetzt. */
const winAnsi = (s: string): string => s.replace(/[^\x20-\x7E\xA0-\xFF„“”‚‘’–—…€]/g, "?");

export interface HausdossierTeile {
  /** Eigenes Deckblatt. Übernommen wird nur seine erste Seite. */
  deckblatt: Uint8Array;
  /** Teil 1, eigene Seiten: Marktwert und Preisempfehlung. */
  wert: Uint8Array;
  /** Teil 1, Marktanalyse: die Seiten des Exports als beschnittene Bilder (src/pdf/raster.ts), in ihrer Reihenfolge. */
  analyse: Rasterbild[];
  /** Vorlage mit Kopf und Fußlinie, eine Seite A4 ohne Hintergrund. Sie liegt auf jeder Seite ab Seite 2. */
  rahmen: Uint8Array;
  befund: Uint8Array;
  leitfaden: Uint8Array;
  titel: string;
  /** Text links in der Fußzeile, je Teil. */
  fuss: { marktwert: string; befund: string; leitfaden: string };
}

/**
 * Führt das Hausdossier zusammen (AK14, AK46 bis AK48): Deckblatt, Wert-Seite, Marktanalyse, Befund, Foto-Leitfaden.
 * Ab Seite 2 trägt jede Seite denselben Kopf (aus der Vorlage) und dieselbe Fußzeile mit Seitenzahlen, die durch
 * das ganze Dokument zählen. Die Seiten der Marktanalyse sind Bilder im eigenen Rahmen: Vom Export steht kein
 * Text im Dokument. Ist ein Teil nicht lesbar oder fehlt die Marktanalyse, entsteht gar kein Dossier.
 */
export async function fuehreHausdossierZusammen(p: HausdossierTeile): Promise<Buffer> {
  if (p.analyse.length < 1) throw new PdfUnlesbar("anhang", "keine Seite der Marktanalyse");
  const deckblatt = await lade(p.deckblatt, "befund");
  const wert = await lade(p.wert, "befund");
  const rahmen = await lade(p.rahmen, "befund");
  const befund = await lade(p.befund, "befund");
  const leitfaden = await lade(p.leitfaden, "befund");
  const plan = seitenPlan({ wert: wert.getPageCount(), analyse: p.analyse.length, befund: befund.getPageCount(), leitfaden: leitfaden.getPageCount() });

  const ziel = await PDFDocument.create();
  const haenge = async (quelle: PDFDocument, seiten: number[]): Promise<void> => {
    for (const seite of await ziel.copyPages(quelle, seiten)) ziel.addPage(seite);
  };
  await haenge(deckblatt, [0]);
  await haenge(wert, wert.getPageIndices());

  const feld = {
    x: BILDFELD_MM.links * MM,
    breite: A4[0] - (BILDFELD_MM.links + BILDFELD_MM.rechts) * MM,
    hoehe: A4[1] - (BILDFELD_MM.oben + BILDFELD_MM.unten) * MM,
    oben: A4[1] - BILDFELD_MM.oben * MM,
  };
  for (const b of p.analyse) {
    let bild;
    try {
      bild = b.art === "png" ? await ziel.embedPng(b.daten) : await ziel.embedJpg(b.daten);
    } catch (fehler) {
      throw new PdfUnlesbar("anhang", fehler instanceof Error ? (fehler.message.split("\n")[0] ?? "") : String(fehler));
    }
    const mass = Math.min(feld.breite / b.breite, feld.hoehe / b.hoehe);
    const breite = b.breite * mass;
    const hoehe = b.hoehe * mass;
    const x = feld.x + (feld.breite - breite) / 2;
    const y = feld.oben - hoehe;
    // Ohne Linie um das Bild: Die Seite soll wie jede andere Seite des Dossiers aussehen.
    ziel.addPage(A4).drawImage(bild, { x, y, width: breite, height: hoehe });
  }

  await haenge(befund, befund.getPageIndices());
  await haenge(leitfaden, leitfaden.getPageIndices());

  // Kopf und Fuß: auf jeder Seite ab Seite 2 gleich. Das Deckblatt bleibt, wie es ist.
  // Eine leere Vorlage trägt keinen Kopf. pdf-lib kann eine Seite ohne Inhalt nicht einbetten.
  const vorlage = rahmen.getPage(0).node.Contents() === undefined ? null : (await ziel.embedPdf(rahmen, [0]))[0]!;
  const schrift = await ziel.embedFont(StandardFonts.Helvetica);
  const farbe = rgb(0x6e / 255, 0x5b / 255, 0x4e / 255);
  const seiten = ziel.getPages();
  for (let nr = 2; nr <= plan.gesamt; nr++) {
    const seite = seiten[nr - 1]!;
    if (vorlage) seite.drawPage(vorlage, { x: 0, y: 0, width: seite.getWidth(), height: seite.getHeight() });
    const links = winAnsi(nr >= plan.leitfaden.von ? p.fuss.leitfaden : nr >= plan.befund.von ? p.fuss.befund : p.fuss.marktwert);
    const rechts = `Seite ${nr} von ${plan.gesamt}`;
    const y = 8 * MM;
    seite.drawText(links, { x: 14 * MM, y, size: 8, font: schrift, color: farbe });
    seite.drawText(rechts, { x: seite.getWidth() - 14 * MM - schrift.widthOfTextAtSize(rechts, 8), y, size: 8, font: schrift, color: farbe });
  }

  ziel.setTitle(p.titel);
  ziel.setSubject("Hausdossier: Marktwertschätzung, Befund und Foto-Leitfaden. Kein Verkehrswertgutachten.");
  ziel.setCreator("ImmoBoost");
  ziel.setProducer("ImmoBoost (pdf-lib)");
  return Buffer.from(await ziel.save());
}
