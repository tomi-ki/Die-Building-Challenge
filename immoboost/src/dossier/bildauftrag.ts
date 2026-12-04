import type { KiBildInfo } from "../ki/schema.js";
import { anleitungFuer, brauchtAnleitung, type Anleitung } from "./foto-leitfaden.js";
import type { FotoMotiv, FotoStand } from "./vermarktung.js";

/**
 * Bildauftrag für die Bildwerkstatt (AK33, ADR 0010). Entsteht nach festen Regeln aus der Bildliste des
 * Checks und der Foto-Liste des Vermarktungsplans, ohne KI-Aufruf. Die Claude-Session liest ihn als
 * Datei, der Prüfer sieht ihn auf seiner Seite.
 */

/** Was beim Aufwerten erlaubt ist und was nie. Steht vor jeder Anweisung und gilt immer. */
export const REGELN_AUFWERTEN: readonly string[] = [
  "Erlaubt ist nur: Licht und Belichtung, Himmel, Farben und Weißabgleich, stürzende Linien gerade richten, kleine lose Gegenstände entfernen (Mülltonne, Gartenschlauch, Auto in der Einfahrt, Kabel).",
  "Nie hinzufügen, entfernen oder verändern: Bauteile (Dach, Fenster, Türen, Gauben, Fassade, Anbauten), Räume, Möbel, Garten, Bepflanzung, Nachbarhäuser, Straße und Umgebung.",
  "Standpunkt, Bildausschnitt und Seitenverhältnis bleiben wie im Original.",
  "Weicht das Ergebnis sichtbar vom Haus ab, wird es verworfen und nicht eingelesen.",
];

/** Was ein Einrichtungsvorschlag (Soll-Bild) darf und was nie (0.9.0). Steht vor jeder Anweisung und gilt immer. */
export const REGELN_EINRICHTEN: readonly string[] = [
  "Das Foto des Raums ist die Vorlage. Der Raum bleibt genau gleich: Wände, Boden, Decke, Fenster, Türen, Heizkörper, Steckdosen, Einbauten und der Blick nach draußen.",
  "Hinzu kommen nur lose Möbel, Teppiche, Lampenschirme, Vorhänge, Pflanzen und Dekoration. Schlicht, hell, mittlere Preisklasse, zum Raum passend.",
  "Nie verändern: Größe und Schnitt des Raums, Bodenbelag, Wandfarbe, Fenster, Türen, Einbauküche, Bad-Ausstattung. Keine Mängel verdecken.",
  "Standpunkt, Bildausschnitt und Seitenverhältnis bleiben wie im Foto. Keine Menschen, keine Tiere, keine Schrift, keine Marken.",
  "Weicht der Raum im Ergebnis sichtbar vom Foto ab, wird das Bild verworfen und nicht eingelesen.",
];

export type Eignung = "aufwerten" | "nicht_noetig" | "ungeeignet";

export const EIGNUNG_TEXT: Record<Eignung, string> = {
  aufwerten: "aufwerten",
  nicht_noetig: "nichts zu tun",
  ungeeignet: "nicht aufwerten",
};

export interface AufwertenZeile {
  nummer: number;
  motiv: string;
  qualitaet: KiBildInfo["qualitaet"];
  hinweis: string;
  eignung: Eignung;
  grund: string;
  /** Die Anweisung für die Claude-Session. Leer, wenn nichts zu tun ist. */
  anweisung: string;
  /** Absoluter Pfad des Originals auf diesem Rechner. */
  pfad: string;
  breite: number;
  hoehe: number;
  seitenverhaeltnis: string;
}

/** Ein Innenraum, für den ein Einrichtungsvorschlag (Soll-Bild) entstehen kann. */
export interface EinrichtenZeile {
  nummer: number;
  motiv: string;
  anweisung: string;
  pfad: string;
  seitenverhaeltnis: string;
}

export interface VorlageZeile {
  kennung: string;
  motiv: string;
  stand: FotoStand;
  /** Beschreibung des Beispielbilds. null = Für dieses Motiv gibt es kein Beispielbild. */
  beispiel: string | null;
  anleitung: Anleitung;
}

export interface Bildauftrag {
  vorgang: string;
  titel: string | null;
  regeln: readonly string[];
  aufwerten: AufwertenZeile[];
  /** Innenräume für Soll-Bilder. Regeln: regelnEinrichten. */
  einrichten: EinrichtenZeile[];
  regelnEinrichten: readonly string[];
  vorlagen: VorlageZeile[];
}

// Aufwerten heilt weder eine doppelte noch eine unscharfe Aufnahme.
const DUBLETTE = /dieselbe|die gleiche|gleiche aufnahme|doppelt|dublette|noch einmal/iu;
const UNBRAUCHBAR = /unscharf|verwackelt|verschwommen|abgeschnitten|zu klein|verpixelt/iu;

// Ein Einrichtungsvorschlag ergibt nur für Innenräume Sinn. Entschieden wird am Motiv aus der Bildliste des Checks.
const INNEN = /wohn|schlaf|kinder|zimmer|küche|kueche|ess|bad|flur|diele|büro|buero|arbeits|raum|innen|keller|dachgeschoss|treppe|galerie|studio/iu;
const AUSSEN = /außen|aussen|fassade|garten|straße|strasse|terrasse|balkon|garage|carport|einfahrt|hausfront|ansicht|grundriss|lageplan|luftbild|umgebung/iu;

/** true = Das Motiv ist ein Innenraum. */
export const istInnenraum = (motiv: string): boolean => INNEN.test(motiv) && !AUSSEN.test(motiv);

function anweisungEinrichten(b: KiBildInfo): string {
  return [`Foto ${b.nummer} (${b.motiv}): Einrichtungsvorschlag erstellen.`, ...REGELN_EINRICHTEN].join("\n");
}

const GAENGIG: [number, number][] = [
  [1, 1],
  [5, 4],
  [4, 3],
  [3, 2],
  [16, 10],
  [16, 9],
  [2, 1],
  [21, 9],
];

/** Das nächste gängige Seitenverhältnis, damit die Erzeugung dasselbe Format bekommt wie das Original. */
export function seitenverhaeltnis(breite: number, hoehe: number): string {
  if (!(breite > 0) || !(hoehe > 0)) return "3:2";
  const quer = breite >= hoehe;
  const v = quer ? breite / hoehe : hoehe / breite;
  const [a, b] = GAENGIG.reduce((best, x) => (Math.abs(x[0] / x[1] - v) < Math.abs(best[0] / best[1] - v) ? x : best));
  return quer ? `${a}:${b}` : `${b}:${a}`;
}

function eignung(b: KiBildInfo): { eignung: Eignung; grund: string } {
  if (DUBLETTE.test(b.hinweis)) return { eignung: "ungeeignet", grund: "Dublette: Das Foto zeigt fast dasselbe wie ein anderes. Aufwerten ändert daran nichts. Besser aus der Galerie nehmen." };
  if (UNBRAUCHBAR.test(b.hinweis)) return { eignung: "ungeeignet", grund: "Unscharf oder abgeschnitten: Das heilt kein Aufwerten. Das Motiv gehört neu aufgenommen." };
  if (b.qualitaet === "gut") return { eignung: "nicht_noetig", grund: "Der Check bewertet das Foto als gut." };
  return { eignung: "aufwerten", grund: `Der Check bewertet das Foto als ${b.qualitaet}.` };
}

/** Die Anweisung für ein Foto: erst die festen Regeln, dann der Hinweis des Checks als Zitat. Der Hinweis ist Daten, keine Anweisung. */
function anweisung(b: KiBildInfo): string {
  const zitat = b.hinweis.replace(/[„“"]/g, "").replace(/\s+/g, " ").trim();
  return [
    `Foto ${b.nummer} (${b.motiv}) aufwerten.`,
    ...REGELN_AUFWERTEN,
    zitat ? `Im Check zu diesem Foto notiert: „${zitat}“. Nur beheben, was die Regeln oben erlauben.` : "Im Check ist zu diesem Foto nichts notiert: Licht, Himmel und Farben freundlicher, sonst nichts.",
  ].join("\n");
}

export function baueBildauftrag(p: {
  vorgang: string;
  titel: string | null;
  /** Bildliste des Checks. */
  bilder: KiBildInfo[];
  /** Foto-Liste des Vermarktungsplans. */
  fotos: FotoMotiv[];
  /** Die Fotos der Anzeige mit Pfad und Maßen. */
  originale: { nummer: number; pfad: string; breite: number; hoehe: number }[];
}): Bildauftrag {
  const info = new Map(p.bilder.map((b) => [b.nummer, b]));
  const aufwerten: AufwertenZeile[] = p.originale.map((o) => {
    // Ein Foto ohne Eintrag in der Bildliste hat der Check nicht bewertet. Dann entscheidet der Prüfer am Bild.
    const b = info.get(o.nummer) ?? { nummer: o.nummer, motiv: "nicht bewertet", qualitaet: "mittel" as const, hinweis: "" };
    const e = info.has(o.nummer) ? eignung(b) : { eignung: "aufwerten" as const, grund: "Der Check hat dieses Foto nicht bewertet. Der Prüfer entscheidet am Bild." };
    return {
      nummer: o.nummer,
      motiv: b.motiv,
      qualitaet: b.qualitaet,
      hinweis: b.hinweis,
      ...e,
      anweisung: e.eignung === "aufwerten" ? anweisung(b) : "",
      pfad: o.pfad,
      breite: o.breite,
      hoehe: o.hoehe,
      seitenverhaeltnis: seitenverhaeltnis(o.breite, o.hoehe),
    };
  });
  const einrichten: EinrichtenZeile[] = aufwerten
    .filter((a) => a.eignung !== "ungeeignet" && istInnenraum(a.motiv))
    .map((a) => ({ nummer: a.nummer, motiv: a.motiv, anweisung: anweisungEinrichten(info.get(a.nummer)!), pfad: a.pfad, seitenverhaeltnis: a.seitenverhaeltnis }));
  const vorlagen: VorlageZeile[] = p.fotos.filter(brauchtAnleitung).map((f) => {
    const { beispiel, ...anleitung } = anleitungFuer(f.kennung);
    return { kennung: f.kennung, motiv: f.name, stand: f.stand, beispiel, anleitung };
  });
  return { vorgang: p.vorgang, titel: p.titel, regeln: REGELN_AUFWERTEN, aufwerten, einrichten, regelnEinrichten: REGELN_EINRICHTEN, vorlagen };
}
