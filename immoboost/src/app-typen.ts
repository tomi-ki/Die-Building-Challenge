import type { AnzeigenAbrufer } from "./anzeige/abruf.js";
import type { PdfErzeuger } from "./pdf/erzeuger.js";
import type { Mengenbegrenzer } from "./sitzung.js";
import type { Abhaengigkeiten } from "./vorgang/dienst.js";

/** Alles, was die App von außen bekommt. Tests setzen hier Attrappen ein. */
export interface AppTeile extends Abhaengigkeiten {
  begrenzer: Mengenbegrenzer;
  abrufer: AnzeigenAbrufer;
  /** Zählt Abrufe über alle Nutzer, damit aus dem Einzelabruf nie ein Massenabruf wird. */
  abrufBegrenzer: Mengenbegrenzer;
  pdf: PdfErzeuger;
}

export type Umgebung = { Variables: { sitzung: string } };
