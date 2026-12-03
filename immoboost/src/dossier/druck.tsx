import { DRUCK_CSS } from "../pdf/druck-css.js";
import { HausdossierDruck, type HausdossierProps } from "../views/hausdossier.js";

export const HAUSDOSSIER_FUSS = "ImmoBoost-Hausdossier · Teil 1: Befund · Marktwertschätzung, kein Verkehrswertgutachten";

/** Teil 1 des Hausdossiers als fertiges HTML-Dokument für die PDF-Erzeugung. */
export async function hausdossierHtml(p: Omit<HausdossierProps, "css">): Promise<string> {
  const dokument = await Promise.resolve((<HausdossierDruck {...p} css={DRUCK_CSS} />).toString());
  return `<!doctype html>${dokument}`;
}
