import sharp from "sharp";
export { AUFHELLEN_MODELL, AUFHELLEN_NAME } from "../domain/galerie.js";

// IST-Fassung eines Fotos: dasselbe Bild, nur etwas heller und kontrastreicher.
// Gerechnet wird auf diesem Rechner mit sharp, ohne KI und ohne Credits. Kein Pixel wird erfunden:
// Motiv, Ausschnitt, Geometrie und Größe bleiben gleich. Deshalb darf diese Fassung in die Galerie.

/** Stärke der Korrektur. Bewusst mild: Das Foto soll ehrlich bleiben. */
const KONTRAST = 1.1;
const HELLER = 1.07;
const SATTER = 1.05;

export interface Aufgehellt {
  daten: Buffer;
  breite: number;
  hoehe: number;
}

/**
 * Macht ein Foto heller und klarer. Schritte: Tonwerte spreizen (dunkelstes und hellstes Prozent
 * abschneiden), Kontrast um die Bildmitte leicht anheben, Helligkeit und Sättigung leicht anheben.
 * Die Drehung aus den Kameradaten wird übernommen, sonst stünde ein Hochkant-Foto danach quer.
 */
export async function hellerUndKlarer(eingabe: Buffer): Promise<Aufgehellt> {
  const { data, info } = await sharp(eingabe)
    .rotate()
    .normalise({ lower: 1, upper: 99 })
    .linear(KONTRAST, 128 * (1 - KONTRAST))
    .modulate({ brightness: HELLER, saturation: SATTER })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { daten: data, breite: info.width, hoehe: info.height };
}
