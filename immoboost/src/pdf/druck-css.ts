import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OEFFENTLICH = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

/**
 * Die Druckseite läuft ohne Netz. Damit die PDFs trotzdem die Schriften der Seiten tragen,
 * stehen die Schriftdateien als data-Adresse im Dokument. Die Handschrift braucht der Druck nicht.
 */
function schrift(familie: string, datei: string): string {
  const daten = readFileSync(path.join(OEFFENTLICH, "fonts", datei)).toString("base64");
  return `@font-face { font-family: "${familie}"; src: url(data:font/woff2;base64,${daten}) format("woff2"); font-weight: 400 700; }`;
}

/** Das Logo als data-Adresse: Die Druckseite lädt nichts nach. */
export const LOGO_DATEN = `data:image/svg+xml;base64,${readFileSync(path.join(OEFFENTLICH, "logo.svg")).toString("base64")}`;

/** Das helle Logo für dunklen Grund: auf dem Titelbild des Hausdossiers. */
export const LOGO_HELL_DATEN = `data:image/svg+xml;base64,${readFileSync(path.join(OEFFENTLICH, "logo-hell.svg")).toString("base64")}`;

/** Stile für den Report als PDF: eingebettete Schriften, danach druck.css. */
export const DRUCK_CSS = [
  schrift("Fraunces", "fraunces-latin.woff2"),
  schrift("Nunito Sans", "nunito-sans-latin.woff2"),
  readFileSync(path.join(OEFFENTLICH, "druck.css"), "utf8"),
].join("\n");

/** Stile für das Hausdossier (ADR 0011): wie der Report, dahinter dossier.css mit dem Look aus einem Guss. */
export const DOSSIER_CSS = [DRUCK_CSS, readFileSync(path.join(OEFFENTLICH, "dossier.css"), "utf8")].join("\n");
