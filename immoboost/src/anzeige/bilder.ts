import sharp from "sharp";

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
  original: Buffer;
  endung: "jpg" | "png" | "webp";
  /** Verkleinerte Fassung für die KI: lange Kante höchstens 1.024 px, JPEG. */
  ki: Buffer;
  breite: number;
  hoehe: number;
}

/**
 * Prüft ein hochgeladenes Bild am Inhalt, nicht am Dateinamen, und erzeugt die
 * kleine Fassung für die KI. Erlaubt sind JPG, PNG und WebP bis 10 MB.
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
  const ki = await sharp(daten, { limitInputPixels: MAX_PIXEL })
    .rotate()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return { original: daten, endung, ki, breite, hoehe };
}
