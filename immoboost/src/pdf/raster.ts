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

/** Seiten des Exports, die das Dossier durch eigene Seiten ersetzt (AK49). Erkannt an ihrer Überschrift. */
export type SeitenArt = "details" | "beschreibung" | "galerie";

const UEBERSCHRIFT: [RegExp, SeitenArt][] = [
  [/^detailszurimmobilie/i, "details"],
  [/^beschreibungderimmobilie/i, "beschreibung"],
  [/^galerie$/i, "galerie"],
];

export interface Raster {
  bilder: Rasterbild[];
  /** Seiten des Exports (ab 1), auf denen der Name des Dienstes im sichtbaren Ausschnitt steht. Im Normalfall leer. */
  markeSichtbar: number[];
  /** Was ausgelassen wurde, weil das Dossier dafür eine eigene Seite hat: Art und Seite des Exports. */
  ausgelassen: { seite: number; art: SeitenArt }[];
}

// Farben: Das Blau des Dienstes wird Petrol, damit die Seiten zum Dossier passen (AK50). Gemessen am Export vom
// 04.12.2026: Balken, Diagramme und Markierungen tragen (4 bis 7, 104 bis 107, 188 bis 191), helle Flächen sind
// Mischungen dieses Blaus mit Weiß. Eine Farbe gilt als „Blau des Dienstes“, wenn sie auf der Linie Weiß–Blau liegt.
const BLAU = [6, 106, 190] as const;
const PETROL = [9, 61, 75] as const;
const ZU_BLAU = [BLAU[0] - 255, BLAU[1] - 255, BLAU[2] - 255] as const;
const LAENGE2 = ZU_BLAU[0] ** 2 + ZU_BLAU[1] ** 2 + ZU_BLAU[2] ** 2;

/** Anteil Blau (0 = weiß, 1 = volles Blau) oder -1, wenn die Farbe nicht auf der Linie Weiß–Blau liegt. */
function blauAnteil(r: number, g: number, b: number): number {
  const v0 = r - 255;
  const v1 = g - 255;
  const v2 = b - 255;
  const s = (v0 * ZU_BLAU[0] + v1 * ZU_BLAU[1] + v2 * ZU_BLAU[2]) / LAENGE2;
  const d0 = v0 - s * ZU_BLAU[0];
  const d1 = v1 - s * ZU_BLAU[1];
  const d2 = v2 - s * ZU_BLAU[2];
  const abstand2 = d0 * d0 + d1 * d1 + d2 * d2;
  const grenze = Math.max(40, 0.015 * (v0 * v0 + v1 * v1 + v2 * v2));
  return abstand2 <= grenze && s <= 1.12 ? Math.min(1, Math.max(0, s)) : -1;
}

/**
 * Färbt ein Bild (RGB, drei Werte je Punkt) an Ort und Stelle um:
 * - Ein Balken (Zeilen, die zu mehr als der Hälfte volles Blau sind) wird weiß, seine weiße Schrift Petrol.
 * - Blaue Streifen, die den linken oder rechten Bildrand berühren, werden weiß (Reste eines Balkens hinter einer Karte).
 * - Alles übrige Blau wird Petrol. Auf Seiten mit Fotos nur das volle Blau: Ein Himmel soll nicht umkippen.
 */
export function faerbeUm(daten: Buffer, breite: number, hoehe: number): void {
  // Seite mit Fotos? Viele verschiedene Farben in einer Stichprobe.
  const farben = new Set<number>();
  for (let i = 0; i < daten.length; i += 3 * 7) farben.add(((daten[i]! >> 3) << 10) | ((daten[i + 1]! >> 3) << 5) | (daten[i + 2]! >> 3));
  const mitFotos = farben.size > 2500;

  const balken = new Uint8Array(hoehe);
  for (let y = 0; y < hoehe; y++) {
    let voll = 0;
    // Schnell vorbei an allem, was sicher kein volles Blau ist (Weiß, Grau, Schwarz): Dort ist Blau nicht viel größer als Rot.
    for (let x = 0, i = y * breite * 3; x < breite; x++, i += 3) if (daten[i + 2]! - daten[i]! > 100 && blauAnteil(daten[i]!, daten[i + 1]!, daten[i + 2]!) > 0.8) voll++;
    if (voll > breite / 2) balken[y] = 1;
  }
  // Die Kante eines Balkens ist ein bis zwei Zeilen Mischfarbe. Sie zählt als Rand und wird weiß.
  const rand = new Uint8Array(hoehe);
  for (let y = 0; y < hoehe; y++) {
    if (balken[y]) continue;
    for (let k = -2; k <= 2; k++) if (balken[y + k]) rand[y] = 1;
  }
  const setze = (i: number, anteil: number): void => {
    daten[i] = Math.round(255 + anteil * (PETROL[0] - 255));
    daten[i + 1] = Math.round(255 + anteil * (PETROL[1] - 255));
    daten[i + 2] = Math.round(255 + anteil * (PETROL[2] - 255));
  };
  for (let y = 0; y < hoehe; y++) {
    const zeile = y * breite * 3;
    if (balken[y]) {
      // Vom ersten bis zum letzten vollen Blau der Zeile: Blau wird weiß, Weiß (die Schrift) wird Petrol.
      let von = -1;
      let bis = -1;
      for (let x = 0; x < breite; x++) {
        const i = zeile + x * 3;
        if (blauAnteil(daten[i]!, daten[i + 1]!, daten[i + 2]!) > 0.8) {
          if (von < 0) von = x;
          bis = x;
        }
      }
      for (let x = von; x <= bis; x++) {
        const i = zeile + x * 3;
        const s = blauAnteil(daten[i]!, daten[i + 1]!, daten[i + 2]!);
        if (s >= 0) setze(i, 1 - s);
      }
      continue;
    }
    // Streifen am linken und rechten Rand.
    for (const richtung of [1, -1]) {
      for (let x = richtung === 1 ? 0 : breite - 1; x >= 0 && x < breite; x += richtung) {
        const i = zeile + x * 3;
        if (blauAnteil(daten[i]!, daten[i + 1]!, daten[i + 2]!) < 0.5) break;
        setze(i, 0);
      }
    }
    for (let x = 0; x < breite; x++) {
      const i = zeile + x * 3;
      if (daten[i + 2]! - daten[i]! < 8) continue;
      const s = blauAnteil(daten[i]!, daten[i + 1]!, daten[i + 2]!);
      if (s < 0.06) continue;
      if (rand[y]) {
        // Mischzeile an der Kante eines Balkens: nur über die volle Breite heller, also weg damit.
        if (s < 0.95) setze(i, 0);
        continue;
      }
      if (mitFotos && s < 0.8) continue;
      setze(i, s);
    }
  }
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
export async function rastereSeiten(pdf: Uint8Array, seiten: number[], o: { auslassen?: SeitenArt[] } = {}): Promise<Raster> {
  const auslassen = o.auslassen ?? [];
  const schluessel = `${createHash("sha256").update(pdf).digest("hex")}:${seiten.join(",")}:${[...auslassen].sort().join(",")}`;
  const bekannt = gemerkt.get(schluessel);
  if (bekannt) return bekannt;
  const ergebnis = await zeichne(pdf, seiten, auslassen);
  gemerkt.set(schluessel, ergebnis);
  if (gemerkt.size > MERKE) gemerkt.delete(gemerkt.keys().next().value!);
  return ergebnis;
}

async function zeichne(pdf: Uint8Array, seiten: number[], auslassen: SeitenArt[]): Promise<Raster> {
  const aufgabe = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 });
  try {
    const doc = await aufgabe.promise;
    const bilder: Rasterbild[] = [];
    const markeSichtbar: number[] = [];
    const ausgelassen: Raster["ausgelassen"] = [];
    for (const n of seiten) {
      const seite = await doc.getPage(n);
      // Textstücke gleicher Höhe bilden eine Zeile. Daraus: die Überschrift der Seite und, weiter unten, der Name des Dienstes.
      const [, y0, , y1] = seite.view as [number, number, number, number];
      const seitenHoehe = y1 - y0;
      const zeilen = new Map<number, { x: number; s: string }[]>();
      for (const stueck of (await seite.getTextContent()).items as Textstueck[]) {
        if (typeof stueck.str !== "string" || stueck.str.trim() === "") continue;
        const y = Math.round(stueck.transform[5] ?? 0);
        const hoeheZeile = [...zeilen.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
        zeilen.set(hoeheZeile, [...(zeilen.get(hoeheZeile) ?? []), { x: stueck.transform[4] ?? 0, s: stueck.str }]);
      }
      const text = [...zeilen.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([y, teile]) => ({ vonOben: (y1 - y) / seitenHoehe, s: teile.sort((a, b) => a.x - b.x).map((q) => q.s).join("").replace(/\s+/g, "") }));
      const kopf = text.find((z) => z.vonOben > AUSSCHNITT.oben && z.vonOben < 0.3);
      const art = kopf ? UEBERSCHRIFT.find(([muster]) => muster.test(kopf.s))?.[1] : undefined;
      if (art && auslassen.includes(art)) {
        ausgelassen.push({ seite: n, art });
        continue;
      }
      if (text.some((z) => z.vonOben > AUSSCHNITT.oben && z.vonOben < 1 - AUSSCHNITT.unten && MARKE.test(z.s))) markeSichtbar.push(n);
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
      const roh = await sharp(leinwand.data(), { raw: { width: b, height: h, channels: 4 } }).removeAlpha().extract({ left: links, top: oben, width: breite, height: hoehe }).raw().toBuffer();
      faerbeUm(roh, breite, hoehe);
      const schnitt = sharp(roh, { raw: { width: breite, height: hoehe, channels: 3 } });
      const png = await schnitt.clone().png({ compressionLevel: 8 }).toBuffer();
      bilder.push(
        png.length <= PNG_BIS_BYTES
          ? { daten: png, art: "png", breite, hoehe }
          : { daten: await schnitt.clone().jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toBuffer(), art: "jpg", breite, hoehe },
      );
    }
    return { bilder, markeSichtbar, ausgelassen };
  } catch (fehler) {
    if (fehler instanceof PdfUnlesbar) throw fehler;
    throw new PdfUnlesbar("anhang", fehler instanceof Error ? (fehler.message.split("\n")[0] ?? "") : String(fehler));
  } finally {
    await aufgabe.destroy().catch(() => undefined);
  }
}
