import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HausdossierDruck, type HausdossierProps } from "../views/hausdossier.js";

const DRUCK_CSS = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "druck.css"), "utf8");

export const HAUSDOSSIER_FUSS = "ImmoBoost-Hausdossier · Teil 1: Befund · Marktwertschätzung, kein Verkehrswertgutachten";

/** Teil 1 des Hausdossiers als fertiges HTML-Dokument für die PDF-Erzeugung. */
export async function hausdossierHtml(p: Omit<HausdossierProps, "css">): Promise<string> {
  const dokument = await Promise.resolve((<HausdossierDruck {...p} css={DRUCK_CSS} />).toString());
  return `<!doctype html>${dokument}`;
}
