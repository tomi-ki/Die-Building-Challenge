import { BEREICH_KEYS, type BereichKey } from "../domain/bereiche.js";

// Teilstand der KI aus dem gestreamten Text (AK26, ADR 0009). Gelesen wird nur, wie weit die Antwort
// ist: welcher Bereich gerade entsteht und welche Eckdaten erkannt sind. Punkte, Begründungen und Hebel
// liest hier niemand. Geprüft und gespeichert wird erst die fertige Antwort.
//
// Die Muster suchen Schlüssel mit echten Anführungszeichen. In einem Zitat aus der Anzeige stehen
// Anführungszeichen mit Rückstrich davor, dort greift kein Muster.

export interface BewertungTeil {
  /** So viele Bereiche sind fertig geschrieben. */
  fertig: number;
  /** Der Bereich, der gerade entsteht. null vor dem ersten und nach dem letzten. */
  aktuell: BereichKey | null;
  /** Namen der Eckdaten, die die KI in der Anzeige gefunden hat. Ohne Wert. */
  erkannt: string[];
}

export interface AnzeigeTeil {
  /** Länge des neuen Titels, sobald er fertig dasteht. */
  titelZeichen: number | null;
  /** So viele Absätze sind begonnen. */
  absaetze: number;
}

/** Was die Ansicht aus einem laufenden KI-Aufruf erfährt. */
export type KiTeilstand = ({ art: "bewertung" } & BewertungTeil) | ({ art: "anzeige" } & AnzeigeTeil);

const BEREICH = /"bereich"\s*:\s*"([a-z_]+)"/g;
/** Die Liste der Bereiche ist zu, sobald einer der Schlüssel danach beginnt. */
const NACH_BEREICHEN = /\]\s*,\s*"(?:kurzurteil|fragen|bilder)"\s*:/;
const VOR_BEREICHEN = /"bereiche"\s*:/;

const ZAHL = String.raw`\s*:\s*-?\d[\d.]*\s*[,}]`;
const TEXT = String.raw`\s*:\s*"(?:[^"\\]|\\.)+"`;
const ECKDATEN: { name: string; muster: RegExp }[] = [
  { name: "Ort", muster: new RegExp(`"ort"${TEXT}`) },
  { name: "Preis", muster: new RegExp(`"preis_eur"${ZAHL}`) },
  { name: "Wohnfläche", muster: new RegExp(`"wohnflaeche_m2"${ZAHL}`) },
  { name: "Grundstück", muster: new RegExp(`"grundstueck_m2"${ZAHL}`) },
  { name: "Zimmer", muster: new RegExp(`"zimmer"${ZAHL}`) },
  { name: "Baujahr", muster: new RegExp(`"baujahr"${ZAHL}`) },
];

const istBereich = (s: string): s is BereichKey => (BEREICH_KEYS as readonly string[]).includes(s);

export function leseBewertungTeil(text: string): BewertungTeil {
  const begonnen: BereichKey[] = [];
  for (const treffer of text.matchAll(BEREICH)) {
    const key = treffer[1]!;
    if (istBereich(key) && !begonnen.includes(key)) begonnen.push(key);
  }
  const zu = NACH_BEREICHEN.test(text);
  // Die Eckdaten stehen vor den Bereichen. Gelesen werden sie erst, wenn sie fertig sind.
  const grenze = text.search(VOR_BEREICHEN);
  const eckdaten = grenze >= 0 ? text.slice(0, grenze) : "";
  return {
    fertig: zu ? begonnen.length : Math.max(0, begonnen.length - 1),
    aktuell: zu ? null : (begonnen.at(-1) ?? null),
    erkannt: ECKDATEN.filter((e) => e.muster.test(eckdaten)).map((e) => e.name),
  };
}

const TITEL = /"titel"\s*:\s*("(?:[^"\\]|\\.)*")/;
const ABSATZ = /"ueberschrift"\s*:/g;

export function leseAnzeigeTeil(text: string): AnzeigeTeil {
  let titelZeichen: number | null = null;
  const titel = TITEL.exec(text);
  if (titel) {
    try {
      titelZeichen = (JSON.parse(titel[1]!) as string).length;
    } catch {
      titelZeichen = null;
    }
  }
  return { titelZeichen, absaetze: [...text.matchAll(ABSATZ)].length };
}
