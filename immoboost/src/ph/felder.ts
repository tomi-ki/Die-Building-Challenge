import { readFileSync } from "node:fs";
import { hatPortaltext, ohnePortaltext } from "../anzeige/portaltext.js";
import type { Eckdaten } from "../ki/schema.js";

// Feldabbildung Anzeige -> PriceHubble-Formular (AK13).
// Jedes Feld trägt seine Herkunft. Was die Anzeige nicht hergibt, wird entweder
// als Annahme mit Grund gesetzt oder bleibt bewusst leer. Erfunden wird nichts ohne Marke.

/** Woher ein Wert stammt. "leer" heißt: Das Feld bleibt im Formular frei. */
export type Herkunft = "anzeige" | "foto" | "verkaeufer" | "annahme" | "leer";

export const TITEL_PRAEFIX = "ImmoBoost-Demo";

/**
 * PriceHubble kennt 4 Stufen für die Qualität und 3 für den Zustand (gemessen am Formular, 03.12.2026).
 * Die jeweils höchste setzen wir nie ohne Beleg.
 */
export const STUFEN = { qualitaet: 4, zustand: 3 } as const;
export const STUFEN_NAME = {
  qualitaet: ["einfach", "normal", "gehoben", "Luxus"],
  zustand: ["renovierungsbedürftig", "gepflegt", "neu oder frisch renoviert"],
} as const;
export const STERNE_STANDARD = 2;

export const RAEUME = ["kueche", "bad", "boden", "fenster"] as const;
export type Raum = (typeof RAEUME)[number];
export const RAUM_NAME: Record<Raum, string> = {
  kueche: "Küche",
  bad: "Badezimmer",
  boden: "Fußboden",
  fenster: "Fenster",
};

export type PhTyp = "Wohnung" | "Haus";
// Die Auswahl des Formulars, gemessen am 03.12.2026. PriceHubble fragt bei der Heizung nicht nach dem
// Energieträger, sondern nur, ob zentral oder dezentral geheizt wird.
export type Subtyp = "einfamilienhaus" | "doppelhaushaelfte" | "reiheneckhaus" | "reihenmittelhaus";
export type Heizungsart = "zentral" | "dezentral";

export const SUBTYP_NAME: Record<Subtyp, string> = {
  einfamilienhaus: "Einfamilienhaus",
  doppelhaushaelfte: "Doppelhaushälfte",
  reiheneckhaus: "Reiheneckhaus",
  reihenmittelhaus: "Reihenmittelhaus",
};
export const HEIZUNG_NAME: Record<Heizungsart, string> = { zentral: "zentral", dezentral: "dezentral" };

export type PhFeldKey =
  | "adresse"
  | "typ"
  | "subtyp"
  | "baujahr"
  | "modernisierungsjahr"
  | "wohnflaeche_m2"
  | "grundstueck_m2"
  | "etagen"
  | "zimmer"
  | "badezimmer"
  | "balkon_terrasse_m2"
  | "garten_m2"
  | "garagen"
  | "aussenparkplaetze"
  | "energie_label"
  | "heizungsart"
  | "sanierungsjahre"
  | `qualitaet_${Raum}`
  | `zustand_${Raum}`
  | "beschreibung"
  | "angebotspreis_eur";

export interface PhFeld {
  feld: PhFeldKey;
  /** Beschriftung für Menschen. */
  name: string;
  /** null = bleibt im Formular leer. */
  wert: string | number | null;
  /** Der Wert, wie ihn ein Mensch liest: "370 m²", "Stufe 2 von 4", "leer". */
  anzeige: string;
  herkunft: Herkunft;
  /** Bei "annahme" und "leer" der Grund, bei "anzeige" die Fundstelle. */
  grund: string;
}

/** Pflichtangaben, die fehlen können. "ort" steht für Postleitzahl und Ort, "strasse" für Straße mit Hausnummer ohne hinterlegte Näherung. */
export type PflichtKey = "ort" | "strasse" | "typ" | "baujahr" | "wohnflaeche_m2" | "grundstueck_m2";

export interface DossierEingabe {
  felder: PhFeld[];
  /** Was einen automatischen Lauf verhindert. Dann übernimmt ein Mensch. */
  hindernisse: string[];
  /** Dieselben Lücken als Schlüssel, damit die Angebotsseite gezielt nachfragen kann. Fehlt bei Dossiers vor 0.6.0. */
  fehlt?: PflichtKey[];
}

/**
 * Was der Verkäufer beim Kauf selbst einträgt, weil es in der Anzeige fehlt (AK13). Schon geprüft
 * (leseNachtrag). Gilt nur dort, wo die Anzeige nichts nennt: Sie wird nie überschrieben.
 */
export interface Nachtrag {
  /** Straße und Hausnummer. Leer = keine Angabe. */
  strasse: string;
  typ: PhTyp | null;
  baujahr: number | null;
  wohnflaeche_m2: number | null;
  grundstueck_m2: number | null;
  plz: string | null;
  ort: string | null;
}

export const LEERER_NACHTRAG: Nachtrag = { strasse: "", typ: null, baujahr: null, wohnflaeche_m2: null, grundstueck_m2: null, plz: null, ort: null };

/** Grenzen für Pflichtangaben. Sie gelten für die Anzeige und für die Angaben des Verkäufers gleich. */
export const GRENZEN = { baujahrAb: 1700, wohnflaeche: [10, 2000], grundstueck: [20, 1_000_000] } as const;

export interface Naeherung {
  adresse: string;
  hinweis: string;
}

export interface FeldQuelle {
  eckdaten: Eckdaten;
  text: string;
  /** Straße und Hausnummer, die der Verkäufer beim Kauf angegeben hat. Leer = keine Angabe. */
  strasse: string;
  /** Weitere Angaben des Verkäufers zu dem, was in der Anzeige fehlt. */
  nachtrag?: Partial<Omit<Nachtrag, "strasse">>;
  /** Näherungsadresse je Postleitzahl, von Hand gepflegt. */
  naeherung: Record<string, Naeherung>;
  jahr?: number;
}

// Nur echte Leerzeichen: Ein Zeilenumbruch in der Straße würde später im Formular als Taste Enter getippt.
const STRASSE_FORM = /^\p{L}[\p{L}\d .'\-]{1,60} \d{1,4} ?[a-zA-Z]?$/u;

/** Straße mit Hausnummer, z. B. "Am Hang 12" oder "Lindenstr. 4a". Leer ist erlaubt (keine Angabe). */
export function istStrasseMitNummer(s: string): boolean {
  return STRASSE_FORM.test(s.trim());
}

export function ladeNaeherungen(datei: string): Record<string, Naeherung> {
  const roh = JSON.parse(readFileSync(datei, "utf8")) as { orte?: Record<string, Naeherung> };
  return roh.orte ?? {};
}

const zahlForm = new Intl.NumberFormat("de-DE");
const m2 = (n: number): string => `${zahlForm.format(n)} m²`;
const zitat = (s: string): string => `Anzeige: „${s.trim()}“`;

function finde(text: string, muster: RegExp): RegExpExecArray | null {
  return muster.exec(text);
}

/** Woraus die Objektart gelesen wird: die Objektart der Eckdaten, sonst der Titel, zuletzt der Anfang des Textes. */
function typQuelle(e: Eckdaten, text: string): string {
  return e.objektart?.trim() || e.titel?.trim() || text.slice(0, 300);
}

function typAus(e: Eckdaten, text: string): PhTyp | "mehrfamilienhaus" | null {
  const quelle = typQuelle(e, text);
  const wohnung = /wohnung|apartment|appartement|maisonette|penthouse/i.exec(quelle);
  const haus = /haus|villa|bungalow/i.exec(quelle);
  if (!wohnung && !haus) return null;
  // Stehen beide Wörter da ("Wohnung im Zweifamilienhaus", "Haus mit Einliegerwohnung"), gilt das zuerst genannte.
  if (wohnung && (!haus || wohnung.index < haus.index)) return "Wohnung";
  return /mehrfamilien/i.test(quelle) ? "mehrfamilienhaus" : "Haus";
}

/** Der Subtyp, wenn die Anzeige ihn eindeutig nennt. "Reihenhaus" allein reicht nicht: Das Formular will Eck oder Mitte. */
function subtypAus(text: string): { key: Subtyp; fund: string } | null {
  const eck = finde(text, /Reihen(?:eck|end)haus/i);
  if (eck) return { key: "reiheneckhaus", fund: eck[0] };
  const mitte = finde(text, /Reihenmittelhaus/i);
  if (mitte) return { key: "reihenmittelhaus", fund: mitte[0] };
  const dhh = finde(text, /Doppelhaushälfte|DHH(?!\p{L})/iu);
  if (dhh) return { key: "doppelhaushaelfte", fund: dhh[0] };
  const efh = finde(text, /(?:freistehende[srn]?[ \t]+)?Einfamilienhaus|(?<!\p{L})EFH(?!\p{L})/iu);
  if (efh) return { key: "einfamilienhaus", fund: efh[0] };
  return null;
}

/** Zentral oder dezentral? Nur wenn die Anzeige es ausdrücklich sagt. Der Energieträger verrät es nicht. */
function heizungAus(quelle: string): { key: Heizungsart; fund: string } | null {
  const zentral = finde(quelle, /\p{L}*zentralheizung|zentral beheizt/iu);
  const dezentral = finde(quelle, /\p{L}*etagenheizung|einzelöfen|ofenheizung|nachtspeicher\p{L}*/iu);
  if (zentral && (!dezentral || zentral.index < dezentral.index)) return { key: "zentral", fund: zentral[0] };
  if (dezentral) return { key: "dezentral", fund: dezentral[0] };
  return null;
}

const MODERNISIERT = "(?:modernisiert|kernsaniert|saniert|renoviert)";
/** "saniert 2015", "renoviert im Jahr 2015". Das Jahr muss direkt folgen, "unsaniert" und "nicht saniert" zählen nicht. */
const MODERN_DANACH = new RegExp(`(?<!un)(?<!nicht )(?<!nie )${MODERNISIERT}[ \\t]*(?:in|im Jahr|seit|:)?[ \\t]*((?:19|20)\\d{2})(?!\\d)`, "i");
/** "2015 kernsaniert", "2015 komplett saniert". */
const MODERN_DAVOR = new RegExp(`(?<!\\d)((?:19|20)\\d{2})[ \\t]+(?:komplett |vollständig |umfassend )?${MODERNISIERT}`, "i");
const KEIN = "(?:kein|keine|keinen|ohne)[ \\t]+(?:\\p{L}+[ \\t]+)?";
const KEIN_GARTEN = new RegExp(`${KEIN}Garten(?!\\p{L})`, "iu");
const KEINE_GARAGE = new RegExp(`${KEIN}(?:Doppel)?garage`, "iu");
const STELLPLATZ = "(?:Außenstellplatz|Aussenstellplatz|Stellplatz|Stellplätze)";
const KEIN_STELLPLATZ = new RegExp(`${KEIN}${STELLPLATZ}`, "iu");
const MIT_STELLPLATZ = new RegExp(`(?:(?<!\\d)(\\d)[ \\t]*)?(?<!\\p{L})${STELLPLATZ}(?!\\p{L})`, "iu");

/** Entfernt Steuerzeichen und kürzt. Werte aus der KI gehen nie ungeprüft in ein fremdes Formular. */
function sauber(s: string | null, max: number): string | null {
  const t = (s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return t || null;
}

export type NachtragFeld = "strasse" | "objektart" | "baujahr" | "wohnflaeche" | "grundstueck" | "plz" | "ort";

const text1 = (roh: unknown, max: number): string => (typeof roh === "string" ? roh.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** "120", "120,5" oder "120 m²". Alles andere ist keine Fläche. */
function liesFlaeche(s: string): number | null {
  const t = s.replace(/\s*(?:m²|m2|qm)$/i, "").trim();
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(t)) return null;
  return Number(t.replace(",", "."));
}

/**
 * Liest und prüft die Angaben des Verkäufers aus dem Formular der Angebotsseite. Leere Felder sind
 * erlaubt (keine Angabe). Was nicht stimmt, steht je Feld in "fehler" und landet nicht im Nachtrag.
 */
export function leseNachtrag(roh: Record<string, unknown>, jahr = new Date().getFullYear()): { nachtrag: Nachtrag; fehler: Partial<Record<NachtragFeld, string>> } {
  const n: Nachtrag = { ...LEERER_NACHTRAG };
  const fehler: Partial<Record<NachtragFeld, string>> = {};

  const strasse = text1(roh.strasse, 80);
  if (strasse && !istStrasseMitNummer(strasse)) fehler.strasse = "Bitte Straße und Hausnummer angeben, zum Beispiel „Am Hang 12“.";
  else n.strasse = strasse;

  const art = text1(roh.objektart, 20);
  if (art === "Haus" || art === "Wohnung") n.typ = art;
  else if (art) fehler.objektart = "Bitte Haus oder Wohnung wählen.";

  const baujahr = text1(roh.baujahr, 10);
  if (baujahr) {
    const j = /^\d{4}$/.test(baujahr) ? Number(baujahr) : NaN;
    if (j >= GRENZEN.baujahrAb && j <= jahr) n.baujahr = j;
    else fehler.baujahr = `Bitte das Baujahr als Jahreszahl angeben, zwischen ${GRENZEN.baujahrAb} und ${jahr}.`;
  }

  const flaeche = (feld: "wohnflaeche" | "grundstueck", name: string, [ab, bis]: readonly [number, number]): number | null => {
    const s = text1(roh[feld], 20);
    if (!s) return null;
    const m = liesFlaeche(s);
    if (m !== null && m >= ab && m <= bis) return m;
    fehler[feld] = `Bitte die ${name} in m² als Zahl angeben, zwischen ${zahlForm.format(ab)} und ${zahlForm.format(bis)}.`;
    return null;
  };
  n.wohnflaeche_m2 = flaeche("wohnflaeche", "Wohnfläche", GRENZEN.wohnflaeche);
  n.grundstueck_m2 = flaeche("grundstueck", "Grundstücksfläche", GRENZEN.grundstueck);

  const plz = text1(roh.plz, 10);
  if (/^\d{5}$/.test(plz)) n.plz = plz;
  else if (plz) fehler.plz = "Bitte die Postleitzahl mit fünf Ziffern angeben.";

  const ort = text1(roh.ort, 60);
  if (/^\p{L}[\p{L} .'\-()/]{1,59}$/u.test(ort)) n.ort = ort;
  else if (ort) fehler.ort = "Bitte den Ort angeben, zum Beispiel „Erfurt“.";

  return { nachtrag: n, fehler };
}

const VOM_VERKAEUFER = "Vom Verkäufer beim Kauf angegeben. In der Anzeige fehlt die Angabe.";

/**
 * Baut die Eingabe für das PriceHubble-Formular. Reine Funktion ohne Seiteneffekte.
 * Pflichtangaben (Objektart, Baujahr, Wohnfläche, Adresse, beim Haus das Grundstück) werden nie
 * geraten: Nennt sie weder die Anzeige noch der Verkäufer, steht das unter "hindernisse" und
 * "fehlt", und ein Mensch übernimmt.
 */
/**
 * Längste Beschreibung, die ins Formular geht: 1.999 Zeichen mit Leerzeichen (Angabe des Konto-Inhabers, 04.12.2026).
 * Am echten Dash gemessen: 2.000 Zeichen lehnt das Formular mit „Der Text ist zu lang“ ab (Lauf 23).
 */
export const BESCHREIBUNG_MAX = 1999;

/** Kürzt die Beschreibung auf die Grenze des Formulars, wenn möglich am Zeilen- oder Satzende. */
export function kuerzeBeschreibung(text: string, max = BESCHREIBUNG_MAX): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const kopf = t.slice(0, max + 1);
  const schnitt = Math.max(kopf.lastIndexOf("\n"), kopf.lastIndexOf(". ") + 1);
  return (schnitt > max * 0.6 ? kopf.slice(0, schnitt) : kopf.slice(0, max)).trimEnd();
}

export function baueDossierEingabe(q: FeldQuelle): DossierEingabe {
  const { eckdaten: e, text } = q;
  const jahr = q.jahr ?? new Date().getFullYear();
  const felder: PhFeld[] = [];
  const hindernisse: string[] = [];
  const fehlt: PflichtKey[] = [];
  const hindert = (key: PflichtKey | null, text: string): void => {
    hindernisse.push(text);
    if (key && !fehlt.includes(key)) fehlt.push(key);
  };
  const nt = q.nachtrag ?? {};
  const setze = (f: PhFeld): void => void felder.push(f);
  const leer = (feld: PhFeldKey, name: string, grund: string): void =>
    setze({ feld, name, wert: null, anzeige: "leer", herkunft: "leer", grund });

  // ---- Adresse ----
  const plzAnzeige = e.plz && /^\d{5}$/.test(e.plz.trim()) ? e.plz.trim() : null;
  const ortAnzeige = sauber(e.ort, 60);
  // Postleitzahl und Ort vom Verkäufer gelten nur, wo die Anzeige sie nicht nennt.
  const plz = plzAnzeige ?? (nt.plz && /^\d{5}$/.test(nt.plz) ? nt.plz : null);
  const ort = ortAnzeige ?? sauber(nt.ort ?? null, 60);
  const ortVomVerkaeufer = (!plzAnzeige && plz !== null) || (!ortAnzeige && ort !== null);
  const ortszeile = [plz, ort].filter(Boolean).join(" ");
  if (!plz || !ort) {
    hindert("ort", ortszeile ? `Adresse unvollständig: Bekannt ist nur ${ortszeile}. Es fehlen Postleitzahl oder Ort.` : "Adresse fehlt: Die Anzeige nennt weder Postleitzahl noch Ort.");
  }
  const strasse = q.strasse.trim();
  const naeherung = plz ? q.naeherung[plz] : undefined;
  if (strasse && istStrasseMitNummer(strasse) && plz && ort) {
    const adresse = `${strasse}, ${ortszeile}`;
    setze({
      feld: "adresse",
      name: "Adresse",
      wert: adresse,
      anzeige: adresse,
      herkunft: "verkaeufer",
      grund: "Vom Verkäufer beim Kauf angegeben.",
    });
  } else if (naeherung) {
    setze({
      feld: "adresse",
      name: "Adresse",
      wert: naeherung.adresse,
      anzeige: naeherung.adresse,
      herkunft: "annahme",
      grund: `${ortVomVerkaeufer ? "Bekannt ist" : "Die Anzeige nennt"} nur ${ortszeile}, keine Straße mit Hausnummer. Angesetzt ist eine Näherung im selben Postleitzahlgebiet (${naeherung.hinweis}). Die Lage bestimmt den Wert stark: Die Schätzung gilt deshalb nur grob.`,
    });
  } else if (!(strasse && istStrasseMitNummer(strasse))) {
    // Ohne hinterlegte Näherung wird nichts geraten: Dann braucht es die Straße mit Hausnummer.
    hindert(
      "strasse",
      ortszeile
        ? `Straße fehlt: Bekannt ist nur ${ortszeile}. Für dieses Postleitzahlgebiet ist keine Näherung hinterlegt.`
        : "Straße fehlt: Ohne Postleitzahl gibt es auch keine Näherung.",
    );
  }

  // ---- Objektart ----
  const typAnzeige = typAus(e, text);
  const typ: PhTyp | "mehrfamilienhaus" | null = typAnzeige ?? nt.typ ?? null;
  if (typ === "mehrfamilienhaus") {
    hindert(null, "Mehrfamilienhäuser legt ein Mensch von Hand an.");
  } else if (typ && !typAnzeige) {
    setze({ feld: "typ", name: "Objektart", wert: typ, anzeige: typ, herkunft: "verkaeufer", grund: VOM_VERKAEUFER });
  } else if (typ) {
    setze({
      feld: "typ",
      name: "Objektart",
      wert: typ,
      anzeige: typ,
      herkunft: "anzeige",
      grund: zitat(typQuelle(e, text).slice(0, 80)),
    });
  } else {
    hindert("typ", "Objektart unklar: Die Anzeige sagt nicht, ob es ein Haus oder eine Wohnung ist.");
  }
  const subtyp = typ === "Haus" ? subtypAus(`${e.objektart ?? ""}\n${e.titel ?? ""}\n${text}`) : null;
  if (subtyp) {
    setze({
      feld: "subtyp",
      name: "Subtyp",
      wert: subtyp.key,
      anzeige: SUBTYP_NAME[subtyp.key],
      herkunft: "anzeige",
      grund: zitat(subtyp.fund),
    });
  }

  // ---- Pflichtangaben: nie geraten ----
  const baujahrGilt = (j: number | null | undefined): j is number => j != null && Number.isInteger(j) && j >= GRENZEN.baujahrAb && j <= jahr;
  const flaecheGilt = (m: number | null | undefined, [ab, bis]: readonly [number, number]): m is number => m != null && m >= ab && m <= bis;
  if (baujahrGilt(e.baujahr)) {
    setze({
      feld: "baujahr",
      name: "Baujahr",
      wert: e.baujahr,
      anzeige: String(e.baujahr),
      herkunft: "anzeige",
      grund: "Aus den Eckdaten der Anzeige.",
    });
  } else if (baujahrGilt(nt.baujahr)) {
    setze({ feld: "baujahr", name: "Baujahr", wert: nt.baujahr, anzeige: String(nt.baujahr), herkunft: "verkaeufer", grund: VOM_VERKAEUFER });
  } else {
    hindert("baujahr", "Baujahr fehlt in der Anzeige. Ohne Baujahr rechnet PriceHubble nicht, und wir raten es nicht.");
  }
  if (flaecheGilt(e.wohnflaeche_m2, GRENZEN.wohnflaeche)) {
    setze({
      feld: "wohnflaeche_m2",
      name: "Wohnfläche",
      wert: e.wohnflaeche_m2,
      anzeige: m2(e.wohnflaeche_m2),
      herkunft: "anzeige",
      grund: "Aus den Eckdaten der Anzeige.",
    });
  } else if (flaecheGilt(nt.wohnflaeche_m2, GRENZEN.wohnflaeche)) {
    setze({ feld: "wohnflaeche_m2", name: "Wohnfläche", wert: nt.wohnflaeche_m2, anzeige: m2(nt.wohnflaeche_m2), herkunft: "verkaeufer", grund: VOM_VERKAEUFER });
  } else {
    hindert("wohnflaeche_m2", "Wohnfläche fehlt in der Anzeige. Ohne Wohnfläche rechnet PriceHubble nicht, und wir raten sie nicht.");
  }

  // ---- Angaben aus dem Text ----
  const modern = finde(text, MODERN_DANACH) ?? finde(text, MODERN_DAVOR);
  const modernJahr = modern ? Number(modern[1]) : null;
  if (modern && modernJahr !== null && modernJahr <= jahr && (e.baujahr === null || modernJahr > e.baujahr)) {
    setze({
      feld: "modernisierungsjahr",
      name: "Modernisierungsjahr",
      wert: modernJahr,
      anzeige: String(modernJahr),
      herkunft: "anzeige",
      grund: zitat(modern[0]),
    });
  } else {
    leer("modernisierungsjahr", "Modernisierungsjahr", "Die Anzeige nennt kein Jahr einer Modernisierung.");
  }

  if (e.zimmer !== null && e.zimmer > 0 && e.zimmer <= 50) {
    setze({
      feld: "zimmer",
      name: "Anzahl Zimmer",
      wert: e.zimmer,
      anzeige: zahlForm.format(e.zimmer),
      herkunft: "anzeige",
      grund: "Aus den Eckdaten der Anzeige.",
    });
  }

  // Die Zahl steht direkt davor ("2 Bäder") oder hinter einem Doppelpunkt ("Badezimmer: 2"). Nie über eine Zeile hinweg,
  // nie als Ende einer längeren Zahl ("2008 Bad saniert", "32105 Bad Salzuflen").
  const baeder =
    finde(text, /(?<!\d)(\d{1,2})[ \t]*(?:Bäder|Badezimmer|Bad(?!\p{L}))/iu) ?? finde(text, /(?:Bäder|Badezimmer)[ \t]*:[ \t]*(\d{1,2})(?!\d)/i);
  if (baeder && Number(baeder[1]) > 0 && Number(baeder[1]) <= 10) {
    setze({
      feld: "badezimmer",
      name: "Anzahl Badezimmer",
      wert: Number(baeder[1]),
      anzeige: baeder[1]!,
      herkunft: "anzeige",
      grund: zitat(baeder[0]),
    });
  }

  const etagen = finde(text, /(?<!\d)(\d)[ \t]*(?:Etagen|Geschosse|Stockwerke)(?!\p{L})/iu);
  if (etagen && Number(etagen[1]) > 0) {
    setze({
      feld: "etagen",
      name: "Anzahl Etagen",
      wert: Number(etagen[1]),
      anzeige: etagen[1]!,
      herkunft: "anzeige",
      grund: zitat(etagen[0]),
    });
  }

  if (/Terrasse|Balkon|Loggia/i.test(text)) {
    leer(
      "balkon_terrasse_m2",
      "Balkon / Terrasse",
      "Die Anzeige nennt Terrasse oder Balkon ohne Größe. Eine Fläche setzen wir nicht an.",
    );
  }

  // ---- Grundstück (nur Haus, dort Pflicht) und Garten (nur Wohnung, das Formular kennt ihn beim Haus nicht) ----
  if (typ === "Haus") {
    if (flaecheGilt(e.grundstueck_m2, GRENZEN.grundstueck)) {
      setze({
        feld: "grundstueck_m2",
        name: "Grundstücksfläche",
        wert: e.grundstueck_m2,
        anzeige: m2(e.grundstueck_m2),
        herkunft: "anzeige",
        grund: "Aus den Eckdaten der Anzeige.",
      });
    } else if (flaecheGilt(nt.grundstueck_m2, GRENZEN.grundstueck)) {
      setze({ feld: "grundstueck_m2", name: "Grundstücksfläche", wert: nt.grundstueck_m2, anzeige: m2(nt.grundstueck_m2), herkunft: "verkaeufer", grund: VOM_VERKAEUFER });
    } else {
      hindert("grundstueck_m2", "Grundstücksfläche fehlt in der Anzeige. Bei einem Haus rechnet PriceHubble nicht ohne sie, und wir raten sie nicht.");
    }
  }
  if (typ === "Wohnung" && !KEIN_GARTEN.test(text)) {
    // Die Fläche muss zum Garten gehören: "Garten mit 80 m²" oder "80 m² Garten", nicht "Garten, Wohnfläche 80 m²".
    const genannt =
      finde(text, /(?<!\p{L})Garten(?:fläche|anteil)?[ \t]*(?::|mit|von)?[ \t]*(?:ca\.?|etwa|rund)?[ \t]*(\d{2,4})[ \t]*m²/iu) ??
      finde(text, /(?<!\d)(\d{2,4})[ \t]*m²[ \t]+(?:großer[ \t]+|großem[ \t]+)?Garten(?!\p{L})/iu);
    if (genannt) {
      setze({
        feld: "garten_m2",
        name: "Garten",
        wert: Number(genannt[1]),
        anzeige: m2(Number(genannt[1])),
        herkunft: "anzeige",
        grund: zitat(genannt[0]),
      });
    }
  }

  const keineGarage = KEINE_GARAGE.test(text);
  const mehrere = keineGarage ? null : finde(text, /(?<!\d)([2-9])[ \t]*Garagen(?!\p{L})/iu);
  const doppel = keineGarage || mehrere ? null : finde(text, /(?<!\p{L})Doppelgarage(?!\p{L})/iu);
  const garage = keineGarage ? null : (mehrere ?? doppel ?? finde(text, /(?<!\p{L})Garage(?!\p{L})/iu));
  if (garage) {
    const anzahl = mehrere ? Number(mehrere[1]) : doppel ? 2 : 1;
    setze({
      feld: "garagen",
      name: "Garagenplätze",
      wert: anzahl,
      anzeige: String(anzahl),
      herkunft: "anzeige",
      grund: zitat(garage[0]),
    });
  }
  const stellplatz = KEIN_STELLPLATZ.test(text) ? null : finde(text, MIT_STELLPLATZ);
  if (stellplatz) {
    const anzahl = stellplatz[1] ? Number(stellplatz[1]) : 1;
    if (anzahl > 0) {
      setze({
        feld: "aussenparkplaetze",
        name: "Außenparkplätze",
        wert: anzahl,
        anzeige: String(anzahl),
        herkunft: "anzeige",
        grund: zitat(stellplatz[0]),
      });
    }
  }

  // ---- Energie ----
  const klasse = finde(text, /Energie(?:effizienz)?klasse\s*:?\s*([A-H]\+?)(?![\p{L}\d])/u);
  if (klasse) {
    setze({
      feld: "energie_label",
      name: "Energie-Label",
      wert: klasse[1]!,
      anzeige: klasse[1]!,
      herkunft: "anzeige",
      grund: zitat(klasse[0]),
    });
  } else {
    leer(
      "energie_label",
      "Energie-Label",
      "Die Anzeige nennt keine Energieklasse. PriceHubble schätzt sie selbst aus Baujahr und Lage.",
    );
  }
  const heizung = heizungAus(`${e.heizung ?? ""} ${text}`);
  if (heizung) {
    setze({
      feld: "heizungsart",
      name: "Heizungsart",
      wert: heizung.key,
      anzeige: HEIZUNG_NAME[heizung.key],
      herkunft: "anzeige",
      grund: zitat(heizung.fund),
    });
  } else {
    leer(
      "heizungsart",
      "Heizungsart",
      e.heizung
        ? `PriceHubble fragt nur, ob zentral oder dezentral geheizt wird. Die Anzeige nennt „${e.heizung}“, sagt das aber nicht.`
        : "Die Anzeige sagt nicht, ob zentral oder dezentral geheizt wird.",
    );
  }
  leer(
    "sanierungsjahre",
    "Sanierungsjahre (Heizung, Fenster, Fassade, Dach)",
    "Die Anzeige nennt keine Sanierungsjahre. Wir erfinden keine: PriceHubble rechnet dann mit dem Baujahr.",
  );

  // ---- Qualität und Zustand: Stufe 2, nie die höchste ----
  for (const art of ["qualitaet", "zustand"] as const) {
    const stufe = Math.min(STERNE_STANDARD, STUFEN[art] - 1);
    const wort = STUFEN_NAME[art][stufe - 1];
    for (const raum of RAEUME) {
      setze({
        feld: `${art}_${raum}`,
        name: `${art === "qualitaet" ? "Qualität" : "Zustand"} ${RAUM_NAME[raum]}`,
        wert: stufe,
        anzeige: `Stufe ${stufe} von ${STUFEN[art]} (${wort})`,
        herkunft: "annahme",
        grund:
          art === "qualitaet"
            ? `Die Anzeige beschreibt die Qualität der Ausstattung nicht. Angesetzt ist die Stufe ${stufe} von ${STUFEN[art]} (${wort}). Die höchste Stufe setzen wir nie ohne Beleg.`
            : `Die Anzeige beschreibt den Zustand der einzelnen Räume nicht. Angesetzt ist die Stufe ${stufe} von ${STUFEN[art]} (${wort}). Die höchste Stufe setzen wir nie ohne Beleg.`,
      });
    }
  }

  // ---- Beschreibung und Preis ----
  // Zeilen des Portals (Haftungshinweis, Objektnummer, Links) stammen nicht vom Verkäufer und gehen nicht ins Formular.
  const eigenerText = ohnePortaltext(text);
  const bereinigt = hatPortaltext(text);
  const beschreibung = kuerzeBeschreibung(eigenerText);
  const gekuerzt = beschreibung.length < eigenerText.length;
  if (beschreibung) {
    setze({
      feld: "beschreibung",
      name: "Beschreibung",
      wert: beschreibung,
      anzeige: `Text der Anzeige (${zahlForm.format(beschreibung.length)} Zeichen)`,
      herkunft: "anzeige",
      grund: gekuerzt
        ? `Der Originaltext der Anzeige${bereinigt ? " ohne die Zeilen des Portals" : ""}, nach ${zahlForm.format(beschreibung.length)} Zeichen gekürzt: Mehr nimmt das Formular nicht an.`
        : bereinigt
          ? "Der Originaltext der Anzeige ohne die Zeilen des Portals (Haftungshinweis, Objektnummer, Links)."
          : "Der Originaltext der Anzeige, unverändert.",
    });
  }
  if (e.preis_eur !== null && e.preis_eur > 0) {
    setze({
      feld: "angebotspreis_eur",
      name: "Angebotspreis",
      wert: e.preis_eur,
      anzeige: `${zahlForm.format(e.preis_eur)} €`,
      herkunft: "anzeige",
      grund: "Aus den Eckdaten der Anzeige.",
    });
  }

  return { felder, hindernisse, fehlt };
}

export function feldWert(e: DossierEingabe, feld: PhFeldKey): string | number | null {
  return e.felder.find((f) => f.feld === feld)?.wert ?? null;
}

export interface AnnahmeZeile {
  namen: string[];
  anzeige: string;
  grund: string;
  herkunft: "annahme" | "leer";
}

/**
 * Die Annahmenliste für Menschen: alles, was nicht aus der Anzeige oder vom Verkäufer stammt.
 * Zeilen mit gleichem Wert und gleichem Grund stehen zusammen (z. B. die 8 Sterne-Felder).
 */
export function annahmenListe(e: DossierEingabe): AnnahmeZeile[] {
  const zeilen: AnnahmeZeile[] = [];
  for (const f of e.felder) {
    if (f.herkunft !== "annahme" && f.herkunft !== "leer") continue;
    const gleich = zeilen.find((z) => z.herkunft === f.herkunft && z.anzeige === f.anzeige && z.grund === f.grund);
    if (gleich) gleich.namen.push(f.name);
    else zeilen.push({ namen: [f.name], anzeige: f.anzeige, grund: f.grund, herkunft: f.herkunft });
  }
  // Gesetzte Annahmen zuerst, bewusst leere Felder danach.
  return [...zeilen.filter((z) => z.herkunft === "annahme"), ...zeilen.filter((z) => z.herkunft === "leer")];
}

/** Der Titel des Dossiers im Dash. Am Präfix erkennt das Skript sein eigenes Dossier. */
export function dossierTitel(vorgangId: string): string {
  return `${TITEL_PRAEFIX} ${vorgangId.slice(0, 8)}`;
}
