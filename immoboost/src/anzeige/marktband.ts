import { readFileSync } from "node:fs";
import type { MarktbandTreffer } from "../ki/pruefer.js";

interface Eintrag extends MarktbandTreffer {
  plz_praefix: string[];
}

/** Sucht im Anzeigentext nach einer Postleitzahl oder einem Ort, für den ein Marktband hinterlegt ist. */
export function findeMarktband(datei: string, text: string): MarktbandTreffer | null {
  const daten = JSON.parse(readFileSync(datei, "utf8")) as { eintraege: Eintrag[] };
  const plzListe = text.match(/\b\d{5}\b/g) ?? [];
  const klein = text.toLowerCase();
  for (const e of daten.eintraege) {
    const plzPasst = plzListe.some((plz) => e.plz_praefix.some((p) => plz.startsWith(p)));
    const ortPasst = new RegExp(`(^|[^a-zäöüß])${e.ort.toLowerCase()}([^a-zäöüß]|$)`).test(klein);
    if (plzPasst || ortPasst) {
      const { plz_praefix: _weg, ...treffer } = e;
      return treffer;
    }
  }
  return null;
}
