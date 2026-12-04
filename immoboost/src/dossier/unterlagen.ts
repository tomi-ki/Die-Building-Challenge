import type { KiBildInfo } from "../ki/schema.js";
import type { PhTyp } from "../ph/felder.js";

/**
 * Unterlagen-Checkliste im Hausdossier (AK23, ADR 0008). Feste Liste je Objektart, der Stand
 * kommt aus dem gespeicherten Anzeigentext und der Bildliste des Checks. Jeder Treffer trägt
 * ein wörtliches Zitat. "Vorhanden" behauptet die Liste nie: Genannt heißt nur, dass die
 * Anzeige die Unterlage erwähnt.
 */

export type UnterlageKey =
  | "energieausweis"
  | "grundbuch"
  | "grundriss"
  | "flurkarte"
  | "wohnflaeche"
  | "bauunterlagen"
  | "modernisierung"
  | "kosten"
  | "teilungserklaerung"
  | "protokolle"
  | "hausgeld";

export type UnterlageStand = "genannt" | "verneint" | "nicht_genannt";

export const STAND_TEXT: Record<UnterlageStand, string> = {
  genannt: "in der Anzeige genannt",
  verneint: "laut Anzeige noch nicht da",
  nicht_genannt: "nicht genannt",
};

export type UnterlageBeleg = { art: "zitat"; inhalt: string } | { art: "bild"; inhalt: string };

export interface UnterlageZeile {
  key: UnterlageKey;
  name: string;
  /** Wer die Unterlage sehen will und wozu. */
  wofuer: string;
  stand: UnterlageStand;
  beleg: UnterlageBeleg | null;
}

export interface UnterlagenListe {
  /** null = Die Objektart ist unklar. Dann gilt die Liste ohne die Zeilen für Wohnungen. */
  objektart: PhTyp | null;
  zeilen: UnterlageZeile[];
  /** Wie viele Unterlagen die Anzeige nennt (Stand "genannt"). */
  genannt: number;
}

interface Vorlage {
  key: UnterlageKey;
  name: string;
  wofuer: string;
  muster: RegExp;
  /** Zusätzliche Bedingung an den Satz, in dem der Treffer steht. */
  satzMuss?: RegExp;
  nurWohnung?: boolean;
}

const VORLAGEN: Vorlage[] = [
  {
    key: "energieausweis",
    name: "Energieausweis",
    wofuer: "Pflicht bei der Besichtigung, die Bank fragt danach.",
    muster: /Energieausweis|Energiepass|Energie(?:effizienz)?klasse|Endenergie(?:bedarf|verbrauch)|kWh/iu,
  },
  {
    key: "grundbuch",
    name: "Grundbuchauszug",
    wofuer: "Zeigt Eigentümer, Lasten und Rechte. Bank und Notar brauchen ihn.",
    muster: /Grundbuch(?:auszug|auszüge)?(?!\p{L})/iu,
  },
  {
    key: "grundriss",
    name: "Grundriss",
    wofuer: "Käufer planen damit, die Bank prüft damit die Fläche.",
    muster: /Grundriss(?:e|en|es)?(?!\p{L})|Grundrisszeichnung(?:en)?/iu,
  },
  {
    key: "flurkarte",
    name: "Flurkarte",
    wofuer: "Zeigt Lage und Grenzen des Grundstücks. Die Bank verlangt sie.",
    muster: /Flurkarte|Liegenschaftskarte|Katasterkarte|Katasterauszug|Lageplan/iu,
  },
  {
    key: "wohnflaeche",
    name: "Wohnflächenberechnung",
    wofuer: "Belegt die Quadratmeter, auf denen der Preis beruht.",
    muster: /Wohnflächenberechnung|Flächenberechnung|Wohnflächennachweis|Aufmaß/iu,
  },
  {
    key: "bauunterlagen",
    name: "Baubeschreibung oder Baugenehmigung",
    wofuer: "Zeigt, was gebaut und genehmigt wurde, auch bei Anbauten.",
    muster: /Baubeschreibung|Baugenehmigung|Bauakte|Bauunterlagen|Bauzeichnung(?:en)?|Bauplan|Baupläne/iu,
  },
  {
    key: "modernisierung",
    name: "Nachweise zu Modernisierungen",
    wofuer: "Rechnungen und Belege machen aus „saniert“ eine prüfbare Angabe.",
    muster: /(?<!\p{L})(?:Handwerker)?Rechnung(?:en)?(?!\p{L})|(?<!\p{L})Nachweis(?:e|en)?(?!\p{L})|(?<!\p{L})Belege?n?(?!\p{L})/iu,
    satzMuss: /sanier|modernis|renovier|erneuer|Dach|Heizung|Fenster|Fassade|Bad|Elektr/iu,
  },
  {
    key: "kosten",
    name: "Grundsteuer und Nebenkosten",
    wofuer: "Käufer rechnen damit ihre monatliche Belastung.",
    muster: /Grundsteuer(?:bescheid)?|(?<!Kauf)(?<!Erwerbs)Nebenkosten(?:abrechnung)?|Betriebskosten(?:abrechnung)?|Heizkosten(?:abrechnung)?/iu,
  },
  {
    key: "teilungserklaerung",
    name: "Teilungserklärung",
    wofuer: "Regelt, was zur Wohnung gehört und was allen gehört.",
    muster: /Teilungserklärung/iu,
    nurWohnung: true,
  },
  {
    key: "protokolle",
    name: "Protokolle der Eigentümerversammlungen",
    wofuer: "Zeigen geplante Sanierungen und Streit im Haus. Üblich sind die letzten drei Jahre.",
    muster: /Eigentümerversammlung(?:en)?|Versammlungsprotokoll(?:e|en)?|Protokoll(?:e|en)?[ \t]+der[ \t]+(?:Eigentümer|WEG|ETV)\p{L}*/iu,
    nurWohnung: true,
  },
  {
    key: "hausgeld",
    name: "Hausgeld",
    wofuer: "Abrechnung und Wirtschaftsplan zeigen die laufenden Kosten und die Rücklage.",
    muster: /Hausgeld(?:abrechnung)?|Wohngeld(?:abrechnung)?|Wirtschaftsplan/iu,
    nurWohnung: true,
  },
];

/** Wörter, mit denen eine Anzeige sagt, dass etwas fehlt oder noch kommt. Geprüft wird nur der Teilsatz des Treffers. */
const VERNEINT =
  /(?<!\p{L})(?:kein|keine|keinen|keinem|keiner|ohne|nicht|fehlt|fehlen|in Arbeit|in Vorbereitung|nachgereicht|nachreichen|beantragt|bestellt|folgt|wird (?:noch |gerade |derzeit )?erstellt)(?!\p{L})/iu;

const MAX_ZITAT = 160;

/** Anfang und Ende des Abschnitts um eine Stelle, begrenzt durch Trennzeichen. Punkte in Zahlen ("485.000") trennen nicht. */
function abschnitt(text: string, von: number, bis: number, mitKomma: boolean): [number, number] {
  const istGrenze = (i: number): boolean => {
    const c = text[i]!;
    if (c === "\n" || c === "\r" || c === "!" || c === "?" || c === ";") return true;
    if (mitKomma && c === "," && !/\d/.test(text[i + 1] ?? "")) return true;
    // Ein Punkt beendet den Satz nur vor Leerraum oder am Ende, nicht in "485.000" oder "ca.5".
    return c === "." && (i + 1 >= text.length || /\s/.test(text[i + 1]!)) && !/\d/.test(text[i + 2] ?? "x");
  };
  let a = von;
  while (a > 0 && !istGrenze(a - 1)) a--;
  let b = bis;
  while (b < text.length && !istGrenze(b)) b++;
  return [a, b];
}

/** Der Satz um den Treffer als wörtliches Zitat. Zu lange Sätze werden auf den Teilsatz gekürzt, nie umformuliert. */
function zitatUm(text: string, von: number, bis: number): { zitat: string; teilsatz: string; satz: string } {
  const [sa, sb] = abschnitt(text, von, bis, false);
  const [ta, tb] = abschnitt(text, von, bis, true);
  const satz = text.slice(sa, sb).trim();
  const teilsatz = text.slice(ta, tb).trim();
  let zitat = satz.length <= MAX_ZITAT ? satz : teilsatz;
  if (zitat.length > MAX_ZITAT) {
    // Fenster um den Treffer, an Wortgrenzen geschnitten.
    let a = Math.max(ta, von - 60);
    let b = Math.min(tb, bis + 60);
    while (a > ta && !/\s/.test(text[a - 1]!)) a--;
    while (b < tb && !/\s/.test(text[b]!)) b++;
    zitat = text.slice(a, b).trim();
  }
  return { zitat, teilsatz, satz };
}

function pruefeZeile(v: Vorlage, text: string, bilder: KiBildInfo[]): Pick<UnterlageZeile, "stand" | "beleg"> {
  const muster = new RegExp(v.muster.source, v.muster.flags.includes("g") ? v.muster.flags : `${v.muster.flags}g`);
  let verneint: UnterlageBeleg | null = null;
  for (const treffer of text.matchAll(muster)) {
    const { zitat, teilsatz, satz } = zitatUm(text, treffer.index, treffer.index + treffer[0].length);
    if (v.satzMuss && !v.satzMuss.test(satz)) continue;
    if (zitat.length < 3) continue;
    if (VERNEINT.test(teilsatz)) {
      verneint ??= { art: "zitat", inhalt: zitat };
      continue;
    }
    return { stand: "genannt", beleg: { art: "zitat", inhalt: zitat } };
  }
  // Der Grundriss kann auch als Bild in der Anzeige stehen. Beleg ist dann die Bildnummer aus dem Check.
  if (v.key === "grundriss") {
    const bild = bilder.find((b) => /grundriss/i.test(b.motiv));
    if (bild) return { stand: "genannt", beleg: { art: "bild", inhalt: String(bild.nummer) } };
  }
  return verneint ? { stand: "verneint", beleg: verneint } : { stand: "nicht_genannt", beleg: null };
}

export function baueUnterlagen(p: { text: string; typ: PhTyp | null; bilder: KiBildInfo[] }): UnterlagenListe {
  const zeilen = VORLAGEN.filter((v) => !v.nurWohnung || p.typ === "Wohnung").map((v) => ({
    key: v.key,
    name: v.name,
    wofuer: v.wofuer,
    ...pruefeZeile(v, p.text, p.bilder),
  }));
  return { objektart: p.typ, zeilen, genannt: zeilen.filter((z) => z.stand === "genannt").length };
}
