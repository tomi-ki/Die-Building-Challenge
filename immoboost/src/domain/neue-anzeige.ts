// Prüfregeln für die neu geschriebene Anzeige. Der Code prüft, das Sprachmodell schreibt nur.

/** Kleinanzeigen lässt nach unserem Stand 65 Zeichen im Titel zu. */
export const MAX_TITEL = 65;
export const MIN_ABSAETZE = 3;
export const MAX_ABSAETZE = 8;

export interface NeueAnzeige {
  titel: string;
  absaetze: { ueberschrift: string; text: string }[];
  bildreihenfolge: { nummer: number; grund: string }[];
  fehlende_motive: string[];
  offene_angaben: string[];
}

const LUECKE = /\[[^\]]*\]/g;

/** Entfernt Lücken wie [Bitte ergänzen: …]. Was darin steht, ist kein Teil der Aussage. */
export function ohneLuecken(s: string): string {
  return s.replace(LUECKE, " ");
}

/**
 * Alle Zahlen eines Textes als Ziffernfolgen. Tausenderpunkte fallen weg ("485.000" wird "485000"),
 * Kommazahlen bleiben ("3,5"). Mit mitLeerzeichen gilt auch ein Leerzeichen als Tausendertrenner.
 */
export function zahlenIn(s: string, mitLeerzeichen = false): string[] {
  const trenner = mitLeerzeichen ? /(\d)[.   ](?=\d{3}(?!\d))/g : /(\d)[.  ](?=\d{3}(?!\d))/g;
  return s.replace(trenner, "$1").match(/\d+(?:,\d+)?/g) ?? [];
}

/**
 * Zahlen im neuen Text, die im Original nicht vorkommen. Eine fremde Zahl heißt:
 * Das Modell hat etwas erfunden (Fläche, Jahr, Entfernung, Preis je m²).
 */
export function findeFremdeZahlen(neu: string, original: string): string[] {
  const erlaubt = new Set([...zahlenIn(original), ...zahlenIn(original, true)]);
  const fremd = new Set<string>();
  for (const z of zahlenIn(ohneLuecken(neu))) if (!erlaubt.has(z)) fremd.add(z);
  return [...fremd];
}

/** Titel und Absätze als ein Text, so wie der Verkäufer sie einstellen würde. */
export function fliesstext(a: Pick<NeueAnzeige, "titel" | "absaetze">): string {
  return [a.titel, ...a.absaetze.map((x) => `${x.ueberschrift}\n${x.text}`)].join("\n\n");
}

/** Formprüfung und Erfindungsprüfung. Gibt eine Fehlerliste zurück (leer = in Ordnung). */
export function pruefeNeueAnzeige(a: NeueAnzeige, k: { original: string; bildAnzahl: number }): string[] {
  const fehler: string[] = [];
  const titel = a.titel.trim();
  if (titel.length < 15) fehler.push("Titel zu kurz");
  if (titel.length > MAX_TITEL) fehler.push(`Titel länger als ${MAX_TITEL} Zeichen (${titel.length})`);
  if (a.absaetze.length < MIN_ABSAETZE || a.absaetze.length > MAX_ABSAETZE) {
    fehler.push(`Anzahl der Absätze außerhalb ${MIN_ABSAETZE}-${MAX_ABSAETZE}: ${a.absaetze.length}`);
  }
  for (const x of a.absaetze) {
    if (x.ueberschrift.trim().length < 3) fehler.push("Absatz ohne Überschrift");
    if (x.text.trim().length < 20) fehler.push(`Absatz zu kurz: ${x.ueberschrift}`);
  }
  const fremd = findeFremdeZahlen(fliesstext(a), k.original);
  if (fremd.length > 0) fehler.push(`Zahlen, die im Original nicht stehen: ${fremd.join(", ")}`);
  if (k.bildAnzahl === 0 && a.bildreihenfolge.length > 0) fehler.push("Bildreihenfolge ohne Bilder");
  return fehler;
}

/**
 * Macht aus der vorgeschlagenen Reihenfolge eine vollständige: ungültige und doppelte
 * Nummern fallen weg, fehlende Bilder kommen in alter Reihenfolge ans Ende.
 */
export function ordneBilder(vorschlag: { nummer: number; grund: string }[], bildAnzahl: number): { nummer: number; grund: string }[] {
  const fertig: { nummer: number; grund: string }[] = [];
  const gesehen = new Set<number>();
  for (const b of vorschlag) {
    if (!Number.isInteger(b.nummer) || b.nummer < 1 || b.nummer > bildAnzahl || gesehen.has(b.nummer)) continue;
    gesehen.add(b.nummer);
    fertig.push({ nummer: b.nummer, grund: b.grund.trim() });
  }
  for (let n = 1; n <= bildAnzahl; n++) if (!gesehen.has(n)) fertig.push({ nummer: n, grund: "" });
  return fertig;
}

const zahl = new Intl.NumberFormat("de-DE");

/**
 * Die neue Anzeige als Text für die Nachher-Prüfung. Preis und Ort stehen bei
 * Kleinanzeigen in eigenen Feldern, deshalb kommen sie als eigene Zeilen dazu.
 */
export function alsPrueftext(
  a: Pick<NeueAnzeige, "titel" | "absaetze">,
  e: { preis_eur: number | null; plz: string | null; ort: string | null },
): string {
  const kopf: string[] = [];
  if (e.preis_eur !== null) kopf.push(`Preis: ${zahl.format(e.preis_eur)} €`);
  const ort = [e.plz, e.ort].filter(Boolean).join(" ");
  if (ort) kopf.push(ort);
  const teile = [a.titel.trim()];
  if (kopf.length > 0) teile.push(kopf.join("\n"));
  for (const x of a.absaetze) teile.push(`${x.ueberschrift.trim()}\n${x.text.trim()}`);
  return teile.join("\n\n");
}
