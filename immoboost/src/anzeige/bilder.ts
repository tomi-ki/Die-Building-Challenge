import sharp from "sharp";
import { entferneWeissenRand, type Rand } from "../bild/rand.js";

export const MAX_BILDER = 20;
export const MAX_BILD_BYTES = 10 * 1024 * 1024;
const MAX_PIXEL = 60_000_000;

export class UngueltigesBild extends Error {
  constructor(grund: string) {
    super(grund);
    this.name = "UngueltigesBild";
  }
}

export interface VerarbeitetesBild {
  /**
   * Das Foto, mit dem alle Folgeschritte arbeiten (kleine Fassung, Aufhellen, Bildauftrag, Galerie, Upload zu
   * PriceHubble, Hausdossier). Hatte die gelieferte Datei einen weißen Rand, ist er hier abgeschnitten.
   */
  original: Buffer;
  /** Die gelieferte Datei, Byte für Byte, wenn ein Rand abgeschnitten wurde. Sonst null: Dann ist `original` die gelieferte Datei. */
  unbeschnitten: Buffer | null;
  /** So viele Pixel fielen je Seite weg. null, wenn nichts abgeschnitten wurde. */
  rand: Rand | null;
  endung: "jpg" | "png" | "webp";
  /** Verkleinerte Fassung für die KI: lange Kante höchstens 1.024 px, JPEG. */
  ki: Buffer;
  breite: number;
  hoehe: number;
}

/**
 * Prüft ein hochgeladenes Bild am Inhalt, nicht am Dateinamen, schneidet einen weißen Rand ab und erzeugt die
 * kleine Fassung für die KI. Erlaubt sind JPG, PNG und WebP bis 10 MB.
 *
 * Der Rand fällt genau hier weg, weil jedes Foto eines Vorgangs durch diese Funktion kommt (Link, eigener Upload,
 * Beispiel-Anzeige) und alles Spätere nur liest, was sie liefert: `original` wird die Datei des Vorgangs, `ki` die
 * kleine Fassung daraus. Die gelieferte Datei bleibt daneben unverändert erhalten (`unbeschnitten`).
 */
export async function verarbeiteBild(daten: Buffer): Promise<VerarbeitetesBild> {
  if (daten.length === 0) throw new UngueltigesBild("Die Datei ist leer.");
  if (daten.length > MAX_BILD_BYTES) throw new UngueltigesBild("Ein Bild ist größer als 10 MB.");
  let format: string | undefined;
  let breite: number | undefined;
  let hoehe: number | undefined;
  try {
    const meta = await sharp(daten, { limitInputPixels: MAX_PIXEL }).metadata();
    format = meta.format;
    breite = meta.width;
    hoehe = meta.height;
  } catch {
    throw new UngueltigesBild("Eine Datei ist kein lesbares Bild.");
  }
  const endung = format === "jpeg" ? "jpg" : format === "png" ? "png" : format === "webp" ? "webp" : null;
  if (!endung || !breite || !hoehe) throw new UngueltigesBild("Erlaubt sind nur JPG, PNG und WebP.");
  // Scheitert der Beschnitt, bleibt das Foto, wie es kam: Ein Rand ist ärgerlich, ein verlorenes Foto wäre schlimmer.
  const ohneRand = await entferneWeissenRand(daten, endung, MAX_PIXEL).catch(() => null);
  const original = ohneRand?.daten ?? daten;
  const ki = await sharp(original, { limitInputPixels: MAX_PIXEL })
    .rotate()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return {
    original,
    unbeschnitten: ohneRand ? daten : null,
    rand: ohneRand?.rand ?? null,
    endung,
    ki,
    breite: ohneRand?.breite ?? breite,
    hoehe: ohneRand?.hoehe ?? hoehe,
  };
}
