import type { AnzeigenAbrufer } from "./anzeige/abruf.js";
import type { Konto } from "./konto/anmeldung.js";
import type { PdfErzeuger } from "./pdf/erzeuger.js";
import type { PhTreiber } from "./ph/treiber.js";
import type { Mengenbegrenzer } from "./sitzung.js";
import type { Abhaengigkeiten } from "./vorgang/dienst.js";
import type { LaufSperre } from "./vorgang/dossier.js";

/** Alles, was die App von außen bekommt. Tests setzen hier Attrappen ein. */
export interface AppTeile extends Abhaengigkeiten {
  begrenzer: Mengenbegrenzer;
  abrufer: AnzeigenAbrufer;
  /** Zählt Abrufe über alle Nutzer, damit aus dem Einzelabruf nie ein Massenabruf wird. */
  abrufBegrenzer: Mengenbegrenzer;
  /** Bremst Anmeldeversuche je Login. */
  anmeldeBegrenzer: Mengenbegrenzer;
  pdf: PdfErzeuger;
  /** Legt das Dossier bei PriceHubble an: echter Browser oder Attrappe im Test. */
  ph: PhTreiber;
  /** Höchstens ein PriceHubble-Lauf zur selben Zeit. */
  phSperre: LaufSperre;
}

export type Umgebung = { Variables: { sitzung: string; konto: Konto | null } };
