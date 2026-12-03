import type { Eckdaten, KiBereich, KiBildInfo, KiFrage } from "../ki/schema.js";
import type { PhTyp } from "../ph/felder.js";
import type { UnterlagenListe } from "./unterlagen.js";

/**
 * Vermarktungsplan im Hausdossier (AK24, ADR 0008). Entsteht nach festen Regeln aus den
 * gespeicherten Daten, ohne KI-Aufruf: Zielgruppe aus Eckdaten und Wortmustern (jeder Grund mit
 * Beleg), Foto-Liste aus der Bildliste des Checks, Besichtigung als feste Schrittfolge, Zeitplan
 * aus den Lücken dieser Anzeige. Listen, Reihenfolgen und Zahlen kommen aus dieser Datei.
 */

export type GrundBeleg = { art: "eckdaten"; inhalt: string } | { art: "zitat"; inhalt: string };

export interface Zielgruppe {
  name: string;
  /** Was diese Gruppe sucht, als fester Satz. */
  sucht: string;
  gruende: { text: string; beleg: GrundBeleg }[];
}

export type FotoStand = "vorhanden" | "schwach" | "fehlt";

export const FOTO_STAND_TEXT: Record<FotoStand, string> = {
  vorhanden: "vorhanden",
  schwach: "neu aufnehmen",
  fehlt: "fehlt",
};

export interface FotoMotiv {
  /** Feste Kennung des Motivs. Unter ihr stehen Anleitung und Beispielbild im Foto-Leitfaden (AK38). */
  kennung: string;
  name: string;
  /** Worauf es bei diesem Motiv ankommt. */
  tipp: string;
  stand: FotoStand;
  bilder: { nummer: number; qualitaet: KiBildInfo["qualitaet"]; hinweis: string }[];
}

export interface Woche {
  woche: 1 | 2 | 3 | 4;
  titel: string;
  punkte: string[];
}

export interface Vermarktungsplan {
  /** Höchstens zwei, die mit den meisten belegten Gründen zuerst. */
  zielgruppen: Zielgruppe[];
  /** Gesetzt, wenn keine Regel greift: Dann steht hier, warum. */
  zielgruppeFehlt: string | null;
  fotos: FotoMotiv[];
  /** true = Der Check hatte keine Bilder oder keine Bildliste. Dann sind alle Motive offen. */
  fotosOhneBilder: boolean;
  besichtigung: string[];
  /** Die Fragen der Kaufinteressenten aus dem Check, zum Vorbereiten. */
  besichtigungFragen: string[];
  wochen: Woche[];
}

export interface PlanQuelle {
  typ: PhTyp | null;
  eckdaten: Eckdaten | null;
  text: string;
  bilder: KiBildInfo[];
  fragen: KiFrage[];
  verkaufskiller: KiBereich[];
  unterlagen: UnterlagenListe;
  /** Titel der gekauften neuen Anzeige, wenn es sie gibt. */
  neueAnzeigeTitel: string | null;
  /** Kapitalbindung je Monat aus dem Befund. null ohne Preis. */
  kapitalMonatEur: number | null;
}

// ---- Rechengrößen des Plans. Sie stehen hier und nirgends im Text verstreut. ----
export const PLAN = {
  /** Ab so vielen Zimmern oder so viel Fläche passt ein Objekt für Familien. */
  familieAbZimmer: 4,
  familieAbM2: 110,
  /** Bis zu so vielen Zimmern oder so viel Fläche passt es für Paare und Einzelne. */
  kleinBisZimmer: 3,
  kleinBisM2: 90,
  besichtigungMinuten: 45,
  antwortStunden: 24,
  nachfassenTage: 2,
  /** Unter so vielen Anfragen nach vier Wochen gehört der Preis auf den Prüfstand. */
  wenigAnfragen: 5,
} as const;

const zahl = new Intl.NumberFormat("de-DE");
const MAX_ZITAT = 140;

/** Der Teilsatz um einen Treffer als wörtliches Zitat. */
function zitat(text: string, muster: RegExp): string | null {
  const t = muster.exec(text);
  if (!t) return null;
  const grenze = (c: string, danach: string): boolean => c === "\n" || c === "\r" || c === "!" || c === "?" || c === ";" || (c === "." && (danach === "" || /\s/.test(danach)));
  let a = t.index;
  while (a > 0 && !grenze(text[a - 1]!, text[a] ?? "")) a--;
  let b = t.index + t[0].length;
  while (b < text.length && !grenze(text[b]!, text[b + 1] ?? "")) b++;
  let aus = text.slice(a, b).trim();
  if (aus.length > MAX_ZITAT) {
    let x = Math.max(a, t.index - 50);
    let y = Math.min(b, t.index + t[0].length + 50);
    while (x > a && !/\s/.test(text[x - 1]!)) x--;
    while (y < b && !/\s/.test(text[y]!)) y++;
    aus = text.slice(x, y).trim();
  }
  return aus.length >= 3 ? aus : null;
}

interface Regel {
  name: string;
  sucht: string;
  /** Wie viele Gründe es mindestens braucht, damit die Gruppe genannt wird. */
  mindestens: number;
  gruende: (q: PlanQuelle) => Zielgruppe["gruende"];
}

const ausText = (q: PlanQuelle, text: string, muster: RegExp): Zielgruppe["gruende"] => {
  const z = zitat(q.text, muster);
  return z ? [{ text, beleg: { art: "zitat", inhalt: z } }] : [];
};
const KEIN = "(?<!kein )(?<!keine )(?<!keinen )(?<!ohne )";

const REGELN: Regel[] = [
  {
    name: "Familien mit Kindern",
    sucht: "Platz für mehrere Kinderzimmer, Garten und kurze Wege zu Schule und Einkauf.",
    mindestens: 2,
    gruende: (q) => {
      const e = q.eckdaten;
      const g: Zielgruppe["gruende"] = [];
      if (e?.zimmer != null && e.zimmer >= PLAN.familieAbZimmer) {
        g.push({ text: `Genug Zimmer für Kinder und Arbeitszimmer (ab ${PLAN.familieAbZimmer} Zimmern).`, beleg: { art: "eckdaten", inhalt: `${zahl.format(e.zimmer)} Zimmer` } });
      }
      if (e?.wohnflaeche_m2 != null && e.wohnflaeche_m2 >= PLAN.familieAbM2) {
        g.push({ text: `Genug Wohnfläche für eine Familie (ab ${PLAN.familieAbM2} m²).`, beleg: { art: "eckdaten", inhalt: `${zahl.format(e.wohnflaeche_m2)} m² Wohnfläche` } });
      }
      g.push(...ausText(q, "Garten zum Spielen.", new RegExp(`${KEIN}(?<!\\p{L})Garten(?!\\p{L})`, "iu")));
      g.push(...ausText(q, "Schule oder Kita in der Nähe.", /(?<!\p{L})(?:Grundschule|Schule|Schulen|Kita|Kindergarten|Kindergärten|Spielplatz)(?!\p{L})/iu));
      return g;
    },
  },
  {
    name: "Paare und Einzelpersonen",
    sucht: "Überschaubare Fläche, wenig Pflegeaufwand, gute Anbindung.",
    mindestens: 1,
    gruende: (q) => {
      const e = q.eckdaten;
      const g: Zielgruppe["gruende"] = [];
      if (e?.zimmer != null && e.zimmer > 0 && e.zimmer <= PLAN.kleinBisZimmer) {
        g.push({ text: `Überschaubare Zimmerzahl (bis ${PLAN.kleinBisZimmer} Zimmer).`, beleg: { art: "eckdaten", inhalt: `${zahl.format(e.zimmer)} Zimmer` } });
      } else if (e?.zimmer == null && e?.wohnflaeche_m2 != null && e.wohnflaeche_m2 <= PLAN.kleinBisM2) {
        g.push({ text: `Überschaubare Wohnfläche (bis ${PLAN.kleinBisM2} m²).`, beleg: { art: "eckdaten", inhalt: `${zahl.format(e.wohnflaeche_m2)} m² Wohnfläche` } });
      }
      return g;
    },
  },
  {
    name: "Kapitalanleger",
    sucht: "Verlässliche Miete, klare Zahlen zu Einnahmen und Kosten.",
    mindestens: 1,
    gruende: (q) => ausText(q, "Die Anzeige nennt eine Vermietung oder Rendite.", /(?<!un)(?<!nicht )(?<!\p{L})(?:vermietet|Mieteinnahmen?|Mietrendite|Rendite|Kapitalanlage|Jahreskaltmiete|Kaltmiete)(?!\p{L})/iu),
  },
  {
    name: "Käufer, die ohne Stufen wohnen wollen",
    sucht: "Wohnen auf einer Ebene, kurze Wege, wenig Treppen.",
    mindestens: 1,
    gruende: (q) => ausText(q, "Die Anzeige nennt Wohnen ohne Stufen.", /(?<!nicht )(?<!\p{L})(?:barrierefrei|barrierearm|ebenerdig|stufenlos|altersgerecht|seniorengerecht|Bungalow|Aufzug|Fahrstuhl)(?!\p{L})/iu),
  },
  {
    name: "Käufer, die selbst sanieren",
    sucht: "Substanz und Lage, einen Preis mit Luft für die Arbeiten und ehrliche Angaben zum Zustand.",
    mindestens: 1,
    gruende: (q) => ausText(q, "Die Anzeige nennt Sanierungsbedarf.", /(?<!\p{L})(?:sanierungsbedürftig|renovierungsbedürftig|modernisierungsbedürftig|Sanierungsbedarf|Renovierungsbedarf|Handwerkerhaus|Handwerkerobjekt|für Handwerker)(?!\p{L})/iu),
  },
  {
    name: "Pendler",
    sucht: "Schnelle Verbindung zur Arbeit mit Bahn oder Auto.",
    mindestens: 1,
    gruende: (q) => ausText(q, "Die Anzeige nennt eine Verkehrsanbindung.", /(?<!\p{L})(?:Bahnhof|S-Bahn|U-Bahn|Straßenbahn|Stadtbahn|Bushaltestelle|Autobahn|Autobahnanschluss|ÖPNV)(?!\p{L})/iu),
  },
];

const MAX_ZIELGRUPPEN = 2;

function leiteZielgruppenHer(q: PlanQuelle): Zielgruppe[] {
  return REGELN.map((r, rang) => ({ r, rang, gruende: r.gruende(q) }))
    .filter((x) => x.gruende.length >= x.r.mindestens)
    .sort((x, y) => y.gruende.length - x.gruende.length || x.rang - y.rang)
    .slice(0, MAX_ZIELGRUPPEN)
    .map((x) => ({ name: x.r.name, sucht: x.r.sucht, gruende: x.gruende }));
}

interface MotivVorlage {
  kennung: string;
  name: string;
  tipp: string;
  /** Erkennt das Motiv in der Bildliste des Checks. */
  imBild: RegExp;
  /** Nur auf der Liste, wenn die Anzeige das Merkmal nennt. Ohne Muster steht das Motiv immer drauf. */
  wennImText?: RegExp;
  nur?: PhTyp;
}

const nennt = (wort: string): RegExp => new RegExp(`${KEIN}(?<!\\p{L})(?:${wort})(?!\\p{L})`, "iu");

// Die Reihenfolge ist die empfohlene Reihenfolge in der Anzeige.
export const MOTIVE: MotivVorlage[] = [
  { kennung: "aussenansicht", name: "Außenansicht", tipp: "Bei Sonne, ohne Auto und Mülltonne. Das wird das Titelbild.", imBild: /außen|aussen|fassade|hausansicht|straßenansicht|strassenansicht|vorderansicht|frontansicht|eingang/iu },
  { kennung: "wohnzimmer", name: "Wohnzimmer", tipp: "Aufgeräumt, bei Tageslicht, aus der Ecke fotografiert.", imBild: /wohnzimmer|wohnbereich|wohnraum|wohn-/iu },
  { kennung: "kueche", name: "Küche", tipp: "Arbeitsflächen frei, Licht an.", imBild: /küche|kueche/iu },
  { kennung: "bad", name: "Bad", tipp: "Deckel zu, Handtücher weg, Spiegel ohne Fotograf.", imBild: /(?<!\p{L})bad(?!\p{L})|badezimmer|dusche|(?<!\p{L})wc(?!\p{L})/iu },
  { kennung: "schlafzimmer", name: "Schlafzimmer", tipp: "Bett gemacht, persönliche Dinge weg.", imBild: /schlafzimmer|kinderzimmer/iu },
  { kennung: "garten", name: "Garten", tipp: "Gemäht, vom Haus aus und zum Haus hin.", imBild: /garten/iu, wennImText: nennt("Garten") },
  { kennung: "terrasse", name: "Terrasse oder Balkon", tipp: "Mit Möbeln, damit man die Größe sieht.", imBild: /terrasse|balkon|loggia/iu, wennImText: nennt("Terrasse|Balkon|Loggia") },
  { kennung: "garage", name: "Garage oder Stellplatz", tipp: "Ein Bild reicht, Tor offen oder Platz frei.", imBild: /garage|stellplatz|carport/iu, wennImText: nennt("Garage|Doppelgarage|Stellplatz|Stellplätze|Carport|Tiefgarage") },
  { kennung: "treppenhaus", name: "Treppenhaus und Hauseingang", tipp: "Zeigt, wie gepflegt das Haus ist.", imBild: /treppenhaus|hauseingang|hausflur/iu, nur: "Wohnung" },
  { kennung: "grundriss", name: "Grundriss", tipp: "Als letztes Bild, gut lesbar, mit Maßen.", imBild: /grundriss/iu },
];

/** Die Foto-Liste allein: Sie braucht nur Objektart, Anzeigentext und die Bildliste des Checks. Auch der Bildauftrag nutzt sie (ADR 0010). */
export function baueFotoListe(q: Pick<PlanQuelle, "typ" | "text" | "bilder">): FotoMotiv[] {
  return MOTIVE.filter((m) => (!m.nur || m.nur === q.typ) && (!m.wennImText || m.wennImText.test(q.text))).map((m) => {
    const bilder = q.bilder.filter((b) => m.imBild.test(b.motiv)).map((b) => ({ nummer: b.nummer, qualitaet: b.qualitaet, hinweis: b.hinweis }));
    const stand: FotoStand = bilder.length === 0 ? "fehlt" : bilder.every((b) => b.qualitaet === "schwach") ? "schwach" : "vorhanden";
    return { kennung: m.kennung, name: m.name, tipp: m.tipp, stand, bilder };
  });
}

const BESICHTIGUNG: string[] = [
  "Vor dem Termin: Mappe mit den Unterlagen bereitlegen, lüften, überall Licht an, Auto aus der Einfahrt.",
  `Einzeltermine statt Sammelbesichtigung, je Termin rund ${PLAN.besichtigungMinuten} Minuten einplanen.`,
  "Rundgang in fester Reihenfolge: erst außen, dann die Wohnräume, dann Bad und Küche, zuletzt Keller, Technik und Garten.",
  "Schwächen selbst ansprechen, bevor jemand fragt. Das schafft Vertrauen und spart die zweite Besichtigung.",
  "Auf die Fragen unten vorbereitet sein, mit Jahreszahlen und Belegen statt mit „alles in Ordnung“.",
  "Zum Schluss den weiteren Weg nennen: Unterlagen per E-Mail, Frist für eine Rückmeldung, Finanzierungsbestätigung vor dem Notartermin.",
  `Nach ${PLAN.nachfassenTage} Tagen nachfragen, wenn keine Rückmeldung kommt.`,
];

const liste = (namen: string[]): string => namen.join(", ");

function baueWochen(q: PlanQuelle, fotos: FotoMotiv[]): Woche[] {
  const unterlagenOffen = q.unterlagen.zeilen.filter((z) => z.stand !== "genannt").map((z) => z.name);
  const fotosFehlen = fotos.filter((f) => f.stand === "fehlt").map((f) => f.name);
  const fotosNeu = fotos.filter((f) => f.stand === "schwach").map((f) => f.name);

  const woche1: string[] = q.verkaufskiller.map((k) => k.hebel);
  if (fotosFehlen.length > 0) woche1.push(`Fotos ergänzen: ${liste(fotosFehlen)}.`);
  if (fotosNeu.length > 0) woche1.push(`Fotos neu aufnehmen: ${liste(fotosNeu)}.`);
  if (unterlagenOffen.length > 0) woche1.push(`Unterlagen besorgen und in eine Mappe legen: ${liste(unterlagenOffen)}.`);
  if (woche1.length < 2) woche1.push("Anzeige, Fotos und Unterlagen noch einmal gegenlesen lassen, am besten von jemandem, der das Haus nicht kennt.");
  if (woche1.length < 2) woche1.push("Zwei feste Besichtigungstermine für die kommende Woche festlegen.");

  const woche2: string[] = [
    q.neueAnzeigeTitel
      ? `Die überarbeitete Anzeige neu einstellen, mit dem neuen Titel „${q.neueAnzeigeTitel}“ und den neuen Fotos.`
      : "Die überarbeitete Anzeige mit den neuen Fotos neu einstellen, statt die alte zu ändern.",
    `Jede Anfrage innerhalb von ${PLAN.antwortStunden} Stunden beantworten.`,
    "Interessenten nach Finanzierung und Zeitplan fragen, bevor Sie einen Termin vergeben.",
    "Besichtigungen auf zwei feste Tage legen.",
  ];
  const woche3: string[] = [
    "Besichtigungen nach dem Ablauf oben führen.",
    "Nach jedem Termin notieren: Was wurde gefragt, was hat gefehlt, was hat gestört?",
    `Nach ${PLAN.nachfassenTage} Tagen bei jedem Interessenten nachfragen.`,
  ];
  const woche4: string[] = [
    "Bilanz ziehen: Anfragen, Besichtigungen und Angebote zählen.",
    `Weniger als ${PLAN.wenigAnfragen} Anfragen in vier Wochen: erst Titel und Titelbild prüfen, dann den Preis mit der Preisempfehlung in diesem Dossier vergleichen.`,
    "Viele Besichtigungen ohne Angebot: Die Notizen aus Woche 3 zeigen, woran es liegt.",
  ];
  if (q.kapitalMonatEur != null) {
    woche4.push(`Zur Einordnung: Jeder weitere Monat ohne Verkauf bindet mindestens ${zahl.format(q.kapitalMonatEur)} € Kapital (siehe Kapitalbindung).`);
  }
  return [
    { woche: 1, titel: "Vorbereiten", punkte: woche1 },
    { woche: 2, titel: "Neu einstellen und Anfragen sortieren", punkte: woche2 },
    { woche: 3, titel: "Besichtigen und nachfassen", punkte: woche3 },
    { woche: 4, titel: "Bilanz ziehen", punkte: woche4 },
  ];
}

export function baueVermarktungsplan(q: PlanQuelle): Vermarktungsplan {
  const zielgruppen = leiteZielgruppenHer(q);
  const fotos = baueFotoListe(q);
  return {
    zielgruppen,
    zielgruppeFehlt:
      zielgruppen.length === 0
        ? "Aus dieser Anzeige lässt sich keine Zielgruppe herleiten: Zimmerzahl und Wohnfläche fehlen oder passen zu keiner Regel, und der Text nennt kein Merkmal wie Garten, Schule, Vermietung oder Anbindung."
        : null,
    fotos,
    fotosOhneBilder: q.bilder.length === 0,
    besichtigung: BESICHTIGUNG,
    besichtigungFragen: q.fragen.map((f) => f.frage),
    wochen: baueWochen(q, fotos),
  };
}
