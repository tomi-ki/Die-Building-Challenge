// Übernimmt die Fotos aus den Homepage-Entwürfen (../HomePage-Mockups/assets/img) als verkleinerte
// Kopien: die zwei Fotos der Beispiel-Anzeige, die Bilder des Musterexposés und die zwei Fotos der
// Startseite. Die Originale bleiben unverändert. Herkunft und Lizenz: docs/bildnachweise.md
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const quelle = path.resolve(wurzel, "..", "HomePage-Mockups", "assets", "img");
const demo = path.join(wurzel, "demo", "bilder");
const seite = path.join(wurzel, "src", "public", "img");

interface Auftrag {
  von: string;
  nach: string;
  breite: number;
  /** Ausschnitt in Pixeln des Originals, bevor verkleinert wird. */
  ausschnitt?: { left: number; top: number; width: number; height: number };
}

const auftraege: Auftrag[] = [
  // Beispiel-Anzeige (Herr K., Erfurt): zwei fast gleiche Außenaufnahmen, mit einem Bildgenerator erzeugt.
  { von: "haus-amateur.jpg", nach: path.join(demo, "01-aussen.jpg"), breite: 1264 },
  { von: "haus-amateur-variante1.jpg", nach: path.join(demo, "02-aussen-zweite.jpg"), breite: 1264 },
  // Die Bilder des Musterexposés (muster-*.jpg, muster-*.svg) kommen seit 0.9.0 nicht mehr von hier:
  // Sie sind erzeugt und liegen fertig in demo/bilder (docs/bildnachweise.md).
  // Startseite: dasselbe Haus zweimal fotografiert.
  { von: "haus-amateur.jpg", nach: path.join(seite, "haus-vorher.jpg"), breite: 1100 },
  { von: "haus-profi.jpg", nach: path.join(seite, "haus-nachher.jpg"), breite: 1100 },
];

mkdirSync(demo, { recursive: true });
mkdirSync(seite, { recursive: true });

for (const a of auftraege) {
  let bild = sharp(path.join(quelle, a.von));
  if (a.ausschnitt) bild = bild.extract(a.ausschnitt);
  const info = await bild
    .resize({ width: a.breite, withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toFile(a.nach);
  console.log(`${a.von} -> ${path.relative(wurzel, a.nach)} (${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB)`);
}
