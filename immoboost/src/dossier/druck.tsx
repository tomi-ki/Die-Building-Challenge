import { DRUCK_CSS } from "../pdf/druck-css.js";
import { BefundDruck, DeckblattDruck, LeitfadenDruck, type BefundProps, type DeckblattProps } from "../views/hausdossier.js";
import type { FotoLeitfaden } from "./foto-leitfaden.js";

/** Fußzeilen der eigenen Seiten. Die Seitenzahl setzt src/pdf/zusammen.ts dahinter. */
export const HAUSDOSSIER_FUSS = {
  befund: "ImmoBoost-Hausdossier · Teil 2: Unsere Einschätzung · Marktwertschätzung, kein Verkehrswertgutachten",
  leitfaden: "ImmoBoost-Hausdossier · Teil 3: Foto-Leitfaden · Marktwertschätzung, kein Verkehrswertgutachten",
};

const alsDokument = async (jsx: { toString(): string | Promise<string> }): Promise<string> => `<!doctype html>${await Promise.resolve(jsx.toString())}`;

/** Das eigene Deckblatt als fertiges HTML-Dokument. Es ersetzt Seite 1 des PriceHubble-Reports (AK31). */
export const deckblattHtml = (p: Omit<DeckblattProps, "css">): Promise<string> => alsDokument(<DeckblattDruck {...p} css={DRUCK_CSS} />);

/** Teil 2 des Hausdossiers, unser Befund, als fertiges HTML-Dokument für die PDF-Erzeugung. */
export const befundHtml = (p: Omit<BefundProps, "css">): Promise<string> => alsDokument(<BefundDruck {...p} css={DRUCK_CSS} />);

/** Teil 3 des Hausdossiers, der Foto-Leitfaden (AK38). */
export const leitfadenHtml = (l: FotoLeitfaden): Promise<string> => alsDokument(<LeitfadenDruck l={l} css={DRUCK_CSS} />);
