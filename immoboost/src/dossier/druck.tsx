import { DOSSIER_CSS } from "../pdf/druck-css.js";
import { BefundDruck, DeckblattDruck, LeitfadenDruck, RahmenDruck, WertDruck, type BefundProps, type DeckblattProps, type WertProps } from "../views/hausdossier.js";
import type { FotoLeitfaden } from "./foto-leitfaden.js";

/** Fußzeilen ab Seite 2, je Teil. Die Seitenzahl setzt src/pdf/zusammen.ts dahinter. */
export const HAUSDOSSIER_FUSS = {
  marktwert: "ImmoBoost-Hausdossier · Teil 1: Marktwert · Marktwertschätzung, kein Verkehrswertgutachten",
  befund: "ImmoBoost-Hausdossier · Teil 2: Unsere Einschätzung · Marktwertschätzung, kein Verkehrswertgutachten",
  leitfaden: "ImmoBoost-Hausdossier · Teil 3: Foto-Leitfaden · Marktwertschätzung, kein Verkehrswertgutachten",
};

const alsDokument = async (jsx: { toString(): string | Promise<string> }): Promise<string> => `<!doctype html>${await Promise.resolve(jsx.toString())}`;

/** Das Deckblatt als fertiges HTML-Dokument, eine randlose Seite (AK31, AK46). */
export const deckblattHtml = (p: Omit<DeckblattProps, "css">): Promise<string> => alsDokument(<DeckblattDruck {...p} css={DOSSIER_CSS} />);

/** Teil 1, eigene Seite: Marktwert, Spanne und Preisempfehlung (AK22, AK46). */
export const wertHtml = (p: Omit<WertProps, "css">): Promise<string> => alsDokument(<WertDruck {...p} css={DOSSIER_CSS} />);

/** Die Vorlage mit Kopf und Fußlinie, eine randlose Seite ohne Hintergrund (AK46). */
export const rahmenHtml = (rechts: string): Promise<string> => alsDokument(<RahmenDruck rechts={rechts} css={DOSSIER_CSS} />);

/** Teil 2 des Hausdossiers, unser Befund, als fertiges HTML-Dokument für die PDF-Erzeugung. */
export const befundHtml = (p: Omit<BefundProps, "css">): Promise<string> => alsDokument(<BefundDruck {...p} css={DOSSIER_CSS} />);

/** Teil 3 des Hausdossiers, der Foto-Leitfaden (AK38). */
export const leitfadenHtml = (l: FotoLeitfaden): Promise<string> => alsDokument(<LeitfadenDruck l={l} css={DOSSIER_CSS} />);
