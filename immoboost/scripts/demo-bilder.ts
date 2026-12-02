// Erzeugt die Platzhalter-Bilder der Beispiel-Anzeige. Es sind bewusst keine Fotos:
// Bis eigene oder erzeugte Fotos da sind, steht auf jedem Bild, was es zeigen würde.
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ziel = path.join(wurzel, "demo", "bilder");
mkdirSync(ziel, { recursive: true });

interface DemoBild {
  datei: string;
  motiv: string;
  dunkel?: boolean;
}
const anzeige = JSON.parse(readFileSync(path.join(wurzel, "demo", "beispiel-anzeige.json"), "utf8")) as {
  bilder: DemoBild[];
};

const farben = ["#c9d6c3", "#d8cdb8", "#b9cdb0", "#d9c7ad", "#3a3632", "#c5d4d6", "#d6cfc6", "#c4c4bc"];

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

for (const [i, b] of anzeige.bilder.entries()) {
  const hintergrund = farben[i % farben.length]!;
  const schrift = b.dunkel ? "#6b655d" : "#2a3a35";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200">
  <rect width="1600" height="1200" fill="${hintergrund}"/>
  <rect x="60" y="60" width="1480" height="1080" fill="none" stroke="${schrift}" stroke-width="4" stroke-dasharray="18 14" opacity="0.5"/>
  <text x="800" y="520" font-family="Georgia, serif" font-size="92" fill="${schrift}" text-anchor="middle">${esc(b.motiv)}</text>
  <text x="800" y="640" font-family="Arial, sans-serif" font-size="44" fill="${schrift}" text-anchor="middle" opacity="0.8">Beispielbild ${i + 1} · Platzhalter, kein echtes Foto</text>
  <text x="800" y="1080" font-family="Arial, sans-serif" font-size="34" fill="${schrift}" text-anchor="middle" opacity="0.6">ImmoBoost Demo</text>
</svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toFile(path.join(ziel, b.datei));
  console.log("geschrieben:", b.datei);
}
