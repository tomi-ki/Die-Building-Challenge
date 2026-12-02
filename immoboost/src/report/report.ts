import { BEREICHE, type BereichKey } from "../domain/bereiche.js";
import type { MarktbandTreffer } from "../ki/pruefer.js";
import type { Eckdaten, KiBereich, KiFrage } from "../ki/schema.js";
import type { BewertungAnsicht } from "../vorgang/dienst.js";

export interface PreisVergleich {
  eurM2: number | null;
  marktband: MarktbandTreffer | null;
  /** Lage des Preises je m² zum Marktband (25. bis 75. Perzentil). null ohne Vergleich. */
  lage: "unter" | "im" | "ueber" | null;
  /** Abstand zum mittleren Wert in Prozent, gerundet. Negativ = günstiger. */
  zumMedianProzent: number | null;
}

export interface ReportInhalt {
  score: number;
  kurzurteil: string;
  eckdaten: { name: string; wert: string | null }[];
  /** Alle bewerteten Bereiche in fester Reihenfolge. */
  bereiche: KiBereich[];
  nichtBewertet: BereichKey[];
  /** Bereiche ab 7 Punkten, beste zuerst. Gibt es keinen, der relativ stärkste. */
  staerken: KiBereich[];
  /** true, wenn kein Bereich 7 Punkte erreicht und staerken nur den relativ besten zeigt. */
  nurRelativStark: boolean;
  /** Bereiche unter 7 Punkten, schwächste zuerst. */
  luecken: KiBereich[];
  preis: PreisVergleich;
  fragen: KiFrage[];
  grenzen: string[];
}

export const GUT_AB = 7;

const zahl = new Intl.NumberFormat("de-DE");
const ganz = (n: number): string => zahl.format(Math.round(n));

function eckdatenZeilen(e: Eckdaten | null): { name: string; wert: string | null }[] {
  const ort = e ? [e.plz, e.ort].filter(Boolean).join(" ") : "";
  const ausweis =
    e?.energieausweis === "angaben_vorhanden" ? "Angaben vorhanden" : e?.energieausweis === "unklar" ? "unklar" : null;
  return [
    { name: "Objektart", wert: e?.objektart ?? null },
    { name: "Ort", wert: ort || null },
    { name: "Preis", wert: e?.preis_eur != null ? `${ganz(e.preis_eur)} €` : null },
    { name: "Wohnfläche", wert: e?.wohnflaeche_m2 != null ? `${ganz(e.wohnflaeche_m2)} m²` : null },
    { name: "Grundstück", wert: e?.grundstueck_m2 != null ? `${ganz(e.grundstueck_m2)} m²` : null },
    { name: "Zimmer", wert: e?.zimmer != null ? zahl.format(e.zimmer) : null },
    { name: "Baujahr", wert: e?.baujahr != null ? String(e.baujahr) : null },
    { name: "Heizung", wert: e?.heizung ?? null },
    { name: "Angaben aus dem Energieausweis", wert: ausweis },
  ];
}

/** Rechnet den Preis je m² und ordnet ihn ins Marktband ein. Das rechnet der Code, nicht die KI. */
export function vergleichePreis(e: Eckdaten | null, marktband: MarktbandTreffer | null): PreisVergleich {
  const eurM2 =
    e?.preis_eur != null && e.wohnflaeche_m2 != null && e.wohnflaeche_m2 > 0 ? e.preis_eur / e.wohnflaeche_m2 : null;
  if (eurM2 === null || !marktband) return { eurM2, marktband, lage: null, zumMedianProzent: null };
  const lage = eurM2 < marktband.eur_m2_p25 ? "unter" : eurM2 > marktband.eur_m2_p75 ? "ueber" : "im";
  const zumMedianProzent = Math.round(((eurM2 - marktband.eur_m2_median) / marktband.eur_m2_median) * 100);
  return { eurM2, marktband, lage, zumMedianProzent };
}

/** Der Preisvergleich als Sätze für den Verkäufer. */
export function preisSaetze(p: PreisVergleich): string[] {
  if (p.eurM2 === null) {
    return ["Preis oder Wohnfläche fehlen in der Anzeige. Ohne beide Angaben lässt sich kein Preis je m² rechnen."];
  }
  const saetze = [`Ihr Preis entspricht ${ganz(p.eurM2)} € je m² Wohnfläche.`];
  if (!p.marktband || p.lage === null || p.zumMedianProzent === null) {
    saetze.push("Für diesen Ort ist kein Marktvergleich hinterlegt.");
    return saetze;
  }
  const m = p.marktband;
  saetze.push(
    `Vergleichbare Angebote in ${m.ort} liegen meist zwischen ${ganz(m.eur_m2_p25)} und ${ganz(m.eur_m2_p75)} € je m², der mittlere Wert ist ${ganz(m.eur_m2_median)} € je m².`,
  );
  const abstand =
    p.zumMedianProzent === 0
      ? "genau beim mittleren Wert"
      : `${Math.abs(p.zumMedianProzent)} % ${p.zumMedianProzent < 0 ? "unter" : "über"} dem mittleren Wert`;
  saetze.push(
    p.lage === "im"
      ? `Ihr Preis liegt in diesem Band, ${abstand}.`
      : p.lage === "unter"
        ? `Ihr Preis liegt unter diesem Band, ${abstand}.`
        : `Ihr Preis liegt über diesem Band, ${abstand}.`,
  );
  return saetze;
}

function grenzen(b: BewertungAnsicht): string[] {
  const liste = [
    "Geprüft wurde nur die Anzeige: Text und Bilder. Das Objekt selbst hat niemand gesehen.",
    "Die Bewertung stammt von einer KI. Jede Aussage ist an eine Stelle Ihrer Anzeige gebunden. Aussagen ohne Beleg wurden gestrichen.",
    "Der Preisvergleich nutzt Angebotspreise aus anderen Anzeigen, keine Kaufpreise. Er ist kein Wertgutachten.",
    "Der Report ist keine Rechtsberatung, auch nicht bei den Hinweisen zum Energieausweis.",
    "Eine bessere Anzeige bringt mehr und passendere Anfragen. Eine Verkaufsgarantie ist das nicht.",
  ];
  if (b.nichtBewertet.length > 0) {
    const namen = b.nichtBewertet.map((k) => BEREICHE.find((x) => x.key === k)?.name ?? k).join(", ");
    liste.unshift(`Nicht bewertet: ${namen}. Dafür gab es in der Anzeige keinen verlässlichen Beleg oder keine Bilder.`);
  }
  if (b.pruefer === "attrappe") {
    liste.unshift("Demo ohne KI-Schlüssel: Dieser Report beruht auf einer festen Beispielantwort, nicht auf einer echten Prüfung.");
  }
  return liste;
}

/** Baut den Report aus der gespeicherten Bewertung. Kein weiterer KI-Aufruf, nichts kommt dazu. */
export function baueReport(eckdaten: Eckdaten | null, b: BewertungAnsicht): ReportInhalt {
  const nachKey = new Map(b.bereiche.map((x) => [x.bereich, x]));
  const bereiche = BEREICHE.map((x) => nachKey.get(x.key)).filter((x): x is KiBereich => x !== undefined);
  const absteigend = [...bereiche].sort((x, y) => y.punkte - x.punkte);
  const starke = absteigend.filter((x) => x.punkte >= GUT_AB);
  const nurRelativStark = starke.length === 0;
  const staerken = nurRelativStark ? absteigend.slice(0, 1) : starke;
  // Reihenfolge der Lücken wie bei den Hebeln: zuerst die gewählten Hebel, dann der Rest nach Punkten.
  const rang = (x: KiBereich): number => {
    const i = b.hebel.indexOf(x.bereich);
    return i === -1 ? b.hebel.length : i;
  };
  const luecken = bereiche
    .filter((x) => x.punkte < GUT_AB && !(nurRelativStark && x === staerken[0]))
    .sort((x, y) => rang(x) - rang(y) || x.punkte - y.punkte);
  return {
    score: b.score,
    kurzurteil: b.kurzurteil,
    eckdaten: eckdatenZeilen(eckdaten),
    bereiche,
    nichtBewertet: b.nichtBewertet,
    staerken,
    nurRelativStark,
    luecken,
    preis: vergleichePreis(eckdaten, b.marktband),
    fragen: b.fragen,
    grenzen: grenzen(b),
  };
}
