import { ohnePortaltext } from "../anzeige/portaltext.js";
import { STUFEN, type DossierEingabe, type PhFeld } from "../ph/felder.js";

// Die eigenen Seiten „Ihr Objekt“ im Hausdossier (AK49, ADR 0011, Nachtrag). Sie ersetzen die Seiten
// „Details zur Immobilie“ und „Beschreibung der Immobilie“ des Exports: derselbe Inhalt, aber aus den Daten,
// die schon in der App liegen (Eingabe für die Marktwertschätzung, Text der Anzeige), sauber gesetzt.

export interface ObjektAngabe {
  name: string;
  wert: string;
  /** true = nicht aus der Anzeige, sondern eine Annahme mit Grund (steht in Teil 2). */
  annahme: boolean;
}

export interface RaumStufen {
  raum: string;
  qualitaet: { stufe: number; von: number; wort: string } | null;
  zustand: { stufe: number; von: number; wort: string } | null;
  annahme: boolean;
}

export interface Anzeigentext {
  /** Erste Zeile des Textes, wenn sie wie eine Überschrift aussieht. */
  titel: string | null;
  /** Zeilen der Form „Name: Wert“. */
  angaben: { name: string; wert: string }[];
  /** Der Fließtext, je Eintrag ein Absatz. */
  absaetze: string[];
}

export interface ObjektInhalt {
  angaben: ObjektAngabe[];
  raeume: RaumStufen[];
  text: Anzeigentext;
}

/** Diese Felder stehen als Kacheln unter „Objektangaben“, in dieser Reihenfolge. Adresse, Preis und Beschreibung stehen anderswo. */
const ANGABEN = ["typ", "subtyp", "baujahr", "modernisierungsjahr", "wohnflaeche_m2", "grundstueck_m2", "zimmer", "badezimmer", "etagen", "balkon_terrasse_m2", "garten_m2", "garagen", "aussenparkplaetze", "energie_label", "heizungsart"];

const stufe = (f: PhFeld | undefined, art: "qualitaet" | "zustand"): RaumStufen["qualitaet"] => {
  if (!f || typeof f.wert !== "number") return null;
  // anzeige lautet „Stufe 2 von 4 (normal)“. Das Wort in der Klammer ist die Stufe in Worten.
  const wort = /\(([^)]+)\)/.exec(f.anzeige)?.[1] ?? f.anzeige;
  return { stufe: f.wert, von: STUFEN[art], wort };
};

/** „Name: Wert“ mit kurzem Namen. Zeiten („18:30 Uhr“) und Sätze mit Doppelpunkt zählen nicht. */
const ANGABE_ZEILE = /^([A-Za-zÄÖÜäöüß][^:]{1,34}):\s+(\S.{0,90})$/;

/** Gliedert den Text einer Anzeige: Überschrift, Angaben als Liste, Fließtext in Absätzen. Erfindet und kürzt nichts. */
export function gliedereAnzeigentext(text: string): Anzeigentext {
  const zeilen = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((z) => z.trim());
  const erste = zeilen.findIndex((z) => z !== "");
  let titel: string | null = null;
  let rest = zeilen;
  if (erste >= 0 && zeilen[erste]!.length <= 110 && !ANGABE_ZEILE.test(zeilen[erste]!) && !/[.!?]$/.test(zeilen[erste]!)) {
    titel = zeilen[erste]!;
    rest = zeilen.slice(erste + 1);
  }
  const angaben: Anzeigentext["angaben"] = [];
  const absaetze: string[] = [];
  for (const z of rest) {
    if (z === "") continue;
    const m = ANGABE_ZEILE.exec(z);
    // Eine Angabe ist kurz. Ein langer Satz mit Doppelpunkt gehört in den Fließtext.
    if (m && z.length <= 110 && m[2]!.split(/\s+/).length <= 9) angaben.push({ name: m[1]!.trim(), wert: m[2]!.trim() });
    else absaetze.push(z);
  }
  return { titel, angaben, absaetze };
}

/** Baut den Inhalt der Seite „Ihr Objekt“ aus der Eingabe für die Marktwertschätzung und dem Text der Anzeige. */
export function baueObjekt(eingabe: DossierEingabe, text: string): ObjektInhalt {
  const feld = new Map(eingabe.felder.map((f) => [f.feld as string, f]));
  const angaben: ObjektAngabe[] = [];
  for (const key of ANGABEN) {
    const f = feld.get(key);
    if (!f || f.wert === null || f.herkunft === "leer") continue;
    angaben.push({ name: f.name, wert: f.anzeige, annahme: f.herkunft === "annahme" });
  }
  const raeume: RaumStufen[] = [];
  for (const f of eingabe.felder) {
    if (!f.feld.startsWith("qualitaet_")) continue;
    const raum = f.feld.slice("qualitaet_".length);
    const z = feld.get(`zustand_${raum}`);
    const qualitaet = stufe(f, "qualitaet");
    const zustand = stufe(z, "zustand");
    if (!qualitaet && !zustand) continue;
    raeume.push({ raum: f.name.replace(/^Qualität\s+/, ""), qualitaet, zustand, annahme: f.herkunft === "annahme" || z?.herkunft === "annahme" });
  }
  // Zeilen des Portals (Haftungshinweis, Objektnummer, Links) gehören nicht ins Dossier des Verkäufers.
  return { angaben, raeume, text: gliedereAnzeigentext(ohnePortaltext(text)) };
}
