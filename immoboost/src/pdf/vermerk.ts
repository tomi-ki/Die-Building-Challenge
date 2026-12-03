import sharp from "sharp";

const MAX_PIXEL = 60_000_000;

const maskiere = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Zeichnet einen Vermerk unten links ins Bild (AK36). Gebraucht für aufgewertete Fotos, die in die
 * Galerie des PriceHubble-Reports gehen: Dort steht kein Text von uns neben dem Bild, also steht der
 * Vermerk im Bild selbst. Ausgabe ist immer JPEG.
 */
export async function zeichneVermerk(daten: Buffer, text: string): Promise<Buffer> {
  const bild = sharp(daten, { limitInputPixels: MAX_PIXEL }).rotate();
  const { width, height } = await bild.clone().toBuffer({ resolveWithObject: true }).then((r) => r.info);
  // Die Schrift wächst mit dem Bild, bleibt aber lesbar klein: rund 2,2 % der Breite.
  const schrift = Math.max(14, Math.round(width * 0.022));
  const polster = Math.round(schrift * 0.6);
  const breite = Math.min(width - 2 * polster, Math.round(text.length * schrift * 0.6 + 2 * polster));
  const hoehe = Math.round(schrift * 1.9);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}">
    <rect width="${breite}" height="${hoehe}" rx="${Math.round(hoehe / 2)}" fill="#1e1611" fill-opacity="0.82"/>
    <text x="${breite / 2}" y="${Math.round(hoehe * 0.68)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${schrift}" font-weight="700" fill="#ffffff">${maskiere(text)}</text>
  </svg>`;
  return bild
    .composite([{ input: Buffer.from(svg), left: polster, top: Math.max(0, height - hoehe - polster) }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

/** Ein Bild als data-Adresse für ein Druckdokument, das nichts nachlädt. Lange Kante höchstens so viele Pixel. */
export async function alsDataAdresse(daten: Buffer, langeKante = 1400): Promise<string> {
  const jpeg = await sharp(daten, { limitInputPixels: MAX_PIXEL })
    .rotate()
    .resize({ width: langeKante, height: langeKante, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}
