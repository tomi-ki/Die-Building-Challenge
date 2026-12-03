import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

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

/** Seite 1 des PriceHubble-Reports weicht dem eigenen Deckblatt. Dahinter muss mindestens eine Seite bleiben. */
export const MIN_ANHANG_SEITEN = 2;

export interface Bereich {
  von: number;
  bis: number;
}

/** Wo im fertigen Hausdossier welcher Teil steht. Seite 1 ist immer das Deckblatt. */
export interface SeitenPlan {
  gesamt: number;
  /** Teil 1: der PriceHubble-Report ohne dessen Seite 1. */
  marktwert: Bereich;
  /** Teil 2: unser Befund. */
  befund: Bereich;
  /** Teil 3: der Foto-Leitfaden. */
  leitfaden: Bereich;
}

/**
 * Rechnet die Seitenzahlen des Inhaltsverzeichnisses (AK31). anhang ist die Seitenzahl des PriceHubble-PDF
 * mit dessen Seite 1. Weil das Deckblatt genau diese eine Seite ersetzt, behalten die übrigen ihre Nummer.
 */
export function seitenPlan(p: { anhang: number; befund: number; leitfaden: number }): SeitenPlan {
  if (!Number.isInteger(p.anhang) || p.anhang < MIN_ANHANG_SEITEN) throw new PdfUnlesbar("anhang", "weniger als zwei Seiten");
  const befundVon = p.anhang + 1;
  const leitfadenVon = befundVon + p.befund;
  return {
    gesamt: p.anhang + p.befund + p.leitfaden,
    marktwert: { von: 2, bis: p.anhang },
    befund: { von: befundVon, bis: leitfadenVon - 1 },
    leitfaden: { von: leitfadenVon, bis: leitfadenVon + p.leitfaden - 1 },
  };
}

const MM = 72 / 25.4;
/** Standardschriften im PDF kennen nur WinAnsi. Alles andere wird ersetzt. */
const winAnsi = (s: string): string => s.replace(/[^\x20-\x7E\xA0-\xFF„“”‚‘’–—…€]/g, "?");

export interface HausdossierTeile {
  /** Eigenes Deckblatt. Übernommen wird nur seine erste Seite. */
  deckblatt: Uint8Array;
  /** Das PriceHubble-PDF. Seine Seite 1 fällt weg, alle anderen bleiben unverändert. */
  anhang: Uint8Array;
  befund: Uint8Array;
  leitfaden: Uint8Array;
  titel: string;
  /** Text links in der Fußzeile der eigenen Seiten, je Teil. */
  fuss: { befund: string; leitfaden: string };
}

/**
 * Führt das Hausdossier zusammen (AK14, AK31): Deckblatt, PriceHubble-Report ohne dessen Seite 1, Befund,
 * Foto-Leitfaden. Die eigenen Seiten bekommen hier ihre Fußzeile mit Seitenzahlen, die durch das ganze
 * Dokument zählen. Am PriceHubble-Report ändert sich außer der fehlenden Seite 1 nichts. Ist ein Teil nicht
 * lesbar oder hat der PriceHubble-Report weniger als zwei Seiten, entsteht gar kein Dossier.
 */
export async function fuehreHausdossierZusammen(p: HausdossierTeile): Promise<Buffer> {
  const deckblatt = await lade(p.deckblatt, "befund");
  const anhang = await lade(p.anhang, "anhang");
  const befund = await lade(p.befund, "befund");
  const leitfaden = await lade(p.leitfaden, "befund");
  const plan = seitenPlan({ anhang: anhang.getPageCount(), befund: befund.getPageCount(), leitfaden: leitfaden.getPageCount() });

  const ziel = await PDFDocument.create();
  const haenge = async (quelle: PDFDocument, seiten: number[]): Promise<void> => {
    for (const seite of await ziel.copyPages(quelle, seiten)) ziel.addPage(seite);
  };
  await haenge(deckblatt, [0]);
  await haenge(anhang, anhang.getPageIndices().slice(1));
  await haenge(befund, befund.getPageIndices());
  await haenge(leitfaden, leitfaden.getPageIndices());

  const schrift = await ziel.embedFont(StandardFonts.Helvetica);
  const farbe = rgb(0x6e / 255, 0x5b / 255, 0x4e / 255);
  const seiten = ziel.getPages();
  for (let nr = plan.befund.von; nr <= plan.gesamt; nr++) {
    const seite = seiten[nr - 1]!;
    const links = winAnsi(nr >= plan.leitfaden.von ? p.fuss.leitfaden : p.fuss.befund);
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
