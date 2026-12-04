import { createHash } from "node:crypto";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp from "sharp";
import { PdfUnlesbar } from "./zusammen.js";

// Die Seiten der Marktanalyse im Hausdossier (ADR 0011). Sie stammen aus dem Export des Bewertungsdienstes,
// stehen im Dossier aber im eigenen Rahmen: gleicher Kopf, gleicher Fuß wie alle anderen Seiten.
//
// Dafür wird jede Seite zu einem Bild und am Rand beschnitten. Ein Bild statt der Seite selbst, weil ein
// bloßer Beschnitt den Text darunter im PDF ließe: Er wäre unsichtbar, aber auffindbar und kopierbar.
//
// Der Ausschnitt ist an drei echten Exporten gemessen (03. und 04.12.2026, A4, je 20 Seiten):
// - oben und links ein farbiger Balken, bis 5,5 mm breit
// - Inhalt zwischen 19 mm und 264 mm von oben
// - unten eine Linie bei 272 mm, darunter die Fußzeile mit Siegel und dem Namen des Dienstes (Text bei 287 und 290 mm)

/** Was vom Rand wegfällt, als Anteil der Seite. Gemessen in mm an einer Seite A4 (210 x 297). */
export const AUSSCHNITT = { links: 8 / 210, oben: 8 / 297, rechts: 8 / 210, unten: 27 / 297 };

const DPI = 170;
/** Bis zu dieser Größe bleibt die Seite ein PNG (verlustfrei, scharfe Schrift). Seiten mit Fotos werden JPEG. */
const PNG_BIS_BYTES = 450 * 1024;
/** Der Name des Dienstes. Gesucht wird ohne Leerzeichen, weil der Export gesperrt setzt. */
const MARKE = /pricehubble/i;

export interface Rasterbild {
  daten: Buffer;
  art: "png" | "jpg";
  /** Pixel. Für das Seitenverhältnis beim Einsetzen. */
  breite: number;
  hoehe: number;
}

export interface Raster {
  bilder: Rasterbild[];
  /** Seiten des Exports (ab 1), auf denen der Name des Dienstes im sichtbaren Ausschnitt steht. Im Normalfall leer. */
  markeSichtbar: number[];
}

interface Textstueck {
  str: string;
  transform: number[];
}

// Vorschau und Freigabe bauen dasselbe Dossier mehrmals. Das Zeichnen der Seiten dauert je Seite einen
// Sekundenbruchteil, bei 18 Seiten einige Sekunden. Die letzten Ergebnisse bleiben deshalb im Speicher,
// gefunden über den Inhalt des PDF und die gewählten Seiten.
const MERKE = 4;
const gemerkt = new Map<string, Raster>();

/**
 * Macht aus den gewählten Seiten (ab 1 gezählt) beschnittene Bilder, in der gegebenen Reihenfolge.
 * Wirft PdfUnlesbar, wenn sich das PDF nicht zeichnen lässt.
 */
export async function rastereSeiten(pdf: Uint8Array, seiten: number[]): Promise<Raster> {
  const schluessel = `${createHash("sha256").update(pdf).digest("hex")}:${seiten.join(",")}`;
  const bekannt = gemerkt.get(schluessel);
  if (bekannt) return bekannt;
  const ergebnis = await zeichne(pdf, seiten);
  gemerkt.set(schluessel, ergebnis);
  if (gemerkt.size > MERKE) gemerkt.delete(gemerkt.keys().next().value!);
  return ergebnis;
}

async function zeichne(pdf: Uint8Array, seiten: number[]): Promise<Raster> {
  const aufgabe = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 });
  try {
    const doc = await aufgabe.promise;
    const bilder: Rasterbild[] = [];
    const markeSichtbar: number[] = [];
    for (const n of seiten) {
      const seite = await doc.getPage(n);
      const sicht = seite.getViewport({ scale: DPI / 72 });
      const b = Math.ceil(sicht.width);
      const h = Math.ceil(sicht.height);
      const leinwand = createCanvas(b, h);
      const stift = leinwand.getContext("2d");
      stift.fillStyle = "#ffffff";
      stift.fillRect(0, 0, b, h);
      await seite.render({ canvasContext: stift as never, viewport: sicht, canvas: leinwand as never }).promise;

      const links = Math.round(b * AUSSCHNITT.links);
      const oben = Math.round(h * AUSSCHNITT.oben);
      const breite = b - links - Math.round(b * AUSSCHNITT.rechts);
      const hoehe = h - oben - Math.round(h * AUSSCHNITT.unten);
      const schnitt = sharp(leinwand.data(), { raw: { width: b, height: h, channels: 4 } }).removeAlpha().extract({ left: links, top: oben, width: breite, height: hoehe });
      const png = await schnitt.clone().png({ compressionLevel: 8 }).toBuffer();
      bilder.push(
        png.length <= PNG_BIS_BYTES
          ? { daten: png, art: "png", breite, hoehe }
          : { daten: await schnitt.clone().jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toBuffer(), art: "jpg", breite, hoehe },
      );

      // Steht der Name des Dienstes im sichtbaren Teil? Textstücke gleicher Höhe bilden eine Zeile.
      const [, y0, , y1] = seite.view as [number, number, number, number];
      const seitenHoehe = y1 - y0;
      const zeilen = new Map<number, string[]>();
      for (const stueck of (await seite.getTextContent()).items as Textstueck[]) {
        if (typeof stueck.str !== "string" || stueck.str.trim() === "") continue;
        const y = Math.round(stueck.transform[5] ?? 0);
        const hoeheZeile = [...zeilen.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
        zeilen.set(hoeheZeile, [...(zeilen.get(hoeheZeile) ?? []), stueck.str]);
      }
      for (const [y, teile] of zeilen) {
        const vonOben = (y1 - y) / seitenHoehe;
        const sichtbar = vonOben > AUSSCHNITT.oben && vonOben < 1 - AUSSCHNITT.unten;
        if (sichtbar && MARKE.test(teile.join("").replace(/\s+/g, ""))) {
          markeSichtbar.push(n);
          break;
        }
      }
    }
    return { bilder, markeSichtbar };
  } catch (fehler) {
    if (fehler instanceof PdfUnlesbar) throw fehler;
    throw new PdfUnlesbar("anhang", fehler instanceof Error ? (fehler.message.split("\n")[0] ?? "") : String(fehler));
  } finally {
    await aufgabe.destroy().catch(() => undefined);
  }
}
