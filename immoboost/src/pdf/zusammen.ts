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

/**
 * Vom PriceHubble-Report fällt Seite 1 immer weg: Sie weicht dem eigenen Deckblatt. Die letzte Seite fällt weg,
 * wenn der Aufrufer das sagt (letzteSeiteWeg). Im echten Export ist sie die Seite "Preisstrategie" mit dem
 * Ansprechpartner des Kontos (gemessen am Export vom 03.12.2026, Entscheidung von Christian am selben Tag).
 * Diese Datei zählt nur Seiten und liest keinen Inhalt: Ob die letzte Seite wirklich diese Seite ist, bestätigt
 * der Prüfer vor der Freigabe. Ein Report hat mindestens Deckblatt, eine Inhaltsseite und die letzte Seite.
 */
export const MIN_ANHANG_SEITEN = 3;

export interface Bereich {
  von: number;
  bis: number;
}

/** Wo im fertigen Hausdossier welcher Teil steht. Seite 1 ist immer das Deckblatt. */
export interface SeitenPlan {
  gesamt: number;
  /** Teil 1: der PriceHubble-Report ohne dessen Seite 1 und, wenn so entschieden, ohne dessen letzte Seite. */
  marktwert: Bereich;
  /** Teil 2: unser Befund. */
  befund: Bereich;
  /** Teil 3: der Foto-Leitfaden. */
  leitfaden: Bereich;
}

/**
 * Rechnet die Seitenzahlen des Inhaltsverzeichnisses (AK31). anhang ist die Seitenzahl des ganzen PriceHubble-PDF.
 * Weil das Deckblatt genau die Seite 1 ersetzt, behalten die übrigen Seiten ihre Nummer. Fällt die letzte Seite
 * weg, beginnt unser Befund dort, wo sie stand.
 */
export function seitenPlan(p: { anhang: number; befund: number; leitfaden: number; letzteSeiteWeg: boolean }): SeitenPlan {
  if (!Number.isInteger(p.anhang) || p.anhang < MIN_ANHANG_SEITEN) throw new PdfUnlesbar("anhang", "weniger als drei Seiten");
  const marktwertBis = p.letzteSeiteWeg ? p.anhang - 1 : p.anhang;
  const befundVon = marktwertBis + 1;
  const leitfadenVon = befundVon + p.befund;
  return {
    gesamt: marktwertBis + p.befund + p.leitfaden,
    marktwert: { von: 2, bis: marktwertBis },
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
  /** true = Auch die letzte Seite des PriceHubble-PDF fällt weg (Preisstrategie mit dem Ansprechpartner des Kontos). */
  letzteSeiteWeg: boolean;
  befund: Uint8Array;
  leitfaden: Uint8Array;
  titel: string;
  /** Text links in der Fußzeile der eigenen Seiten, je Teil. */
  fuss: { befund: string; leitfaden: string };
}

/**
 * Führt das Hausdossier zusammen (AK14, AK31): Deckblatt, PriceHubble-Report ohne dessen Seite 1 und, wenn so
 * entschieden, ohne dessen letzte Seite, Befund, Foto-Leitfaden. Die eigenen Seiten bekommen hier ihre Fußzeile mit Seitenzahlen,
 * die durch das ganze Dokument zählen. An den übrigen Seiten des PriceHubble-Reports ändert sich nichts, dort
 * wird nichts geschwärzt. Ist ein Teil nicht lesbar oder hat der PriceHubble-Report weniger als drei Seiten,
 * entsteht gar kein Dossier.
 */
export async function fuehreHausdossierZusammen(p: HausdossierTeile): Promise<Buffer> {
  const deckblatt = await lade(p.deckblatt, "befund");
  const anhang = await lade(p.anhang, "anhang");
  const befund = await lade(p.befund, "befund");
  const leitfaden = await lade(p.leitfaden, "befund");
  const plan = seitenPlan({ anhang: anhang.getPageCount(), befund: befund.getPageCount(), leitfaden: leitfaden.getPageCount(), letzteSeiteWeg: p.letzteSeiteWeg });

  const ziel = await PDFDocument.create();
  const haenge = async (quelle: PDFDocument, seiten: number[]): Promise<void> => {
    for (const seite of await ziel.copyPages(quelle, seiten)) ziel.addPage(seite);
  };
  await haenge(deckblatt, [0]);
  // Immer ohne die erste Seite. Ohne die letzte nur, wenn sie die Seite mit dem Ansprechpartner des Kontos ist.
  await haenge(anhang, p.letzteSeiteWeg ? anhang.getPageIndices().slice(1, -1) : anhang.getPageIndices().slice(1));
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
