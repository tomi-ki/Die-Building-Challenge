import { PDFDocument } from "pdf-lib";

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
 * Führt das Hausdossier zusammen (AK14): erst der eigene Befund, dahinter unverändert alle Seiten
 * des PriceHubble-PDF. Ist eines der beiden nicht lesbar, entsteht gar kein Dossier.
 */
export async function fuehreZusammen(befund: Uint8Array, anhang: Uint8Array, meta: { titel: string }): Promise<Buffer> {
  const teilA = await lade(befund, "befund");
  const teilB = await lade(anhang, "anhang");
  const ziel = await PDFDocument.create();
  for (const quelle of [teilA, teilB]) {
    for (const seite of await ziel.copyPages(quelle, quelle.getPageIndices())) ziel.addPage(seite);
  }
  ziel.setTitle(meta.titel);
  ziel.setSubject("Hausdossier: Befund und Marktwertschätzung. Kein Verkehrswertgutachten.");
  ziel.setCreator("ImmoBoost");
  ziel.setProducer("ImmoBoost (pdf-lib)");
  return Buffer.from(await ziel.save());
}
