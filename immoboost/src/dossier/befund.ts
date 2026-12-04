import { waehleVerkaufskiller } from "../domain/hebel.js";
import { kapitalbindung, type Kapitalbindung } from "../domain/kapitalbindung.js";
import { empfehlePreis, type Marktwert, type PreisAnnahmen, type Preisempfehlung, type Wohnflaeche } from "../domain/preisempfehlung.js";
import type { Gewichte } from "../domain/score.js";
import type { Eckdaten, KiBereich } from "../ki/schema.js";
import { annahmenListe, type AnnahmeZeile, type DossierEingabe, type PhFeld, type PhTyp } from "../ph/felder.js";
import { baueReport, type ReportInhalt } from "../report/report.js";
import type { BewertungAnsicht } from "../vorgang/dienst.js";
import type { NeueAnzeigeDokument } from "../vorgang/kauf.js";
import { baueUnterlagen, type UnterlagenListe } from "./unterlagen.js";
import { baueVermarktungsplan, type Vermarktungsplan } from "./vermarktung.js";

/**
 * Der eigene Befund im Hausdossier (AK14, AK22 bis AK24). Er entsteht nur aus dem, was schon
 * gespeichert ist: Bewertung aus dem Gratis-Check, Report, neue Anzeige, Anzeigentext, die Eingabe
 * für PriceHubble mit ihren Annahmen und der Marktwert, den der Prüfer aus dem PriceHubble-PDF
 * einträgt. Kein weiterer KI-Aufruf, nichts kommt dazu. Reihenfolgen und Zahlen rechnet der Code.
 */
export interface BefundInhalt {
  /** Eckdaten, alle bewerteten Bereiche, Preisvergleich mit Marktband, Fragen, Grenzen. */
  report: ReportInhalt;
  /** Höchstens drei, schwächster Bereich zuerst. */
  verkaufskiller: KiBereich[];
  /** null, wenn in der Anzeige kein Preis steht. */
  kapital: Kapitalbindung | null;
  /** Gesetzte Annahmen zuerst, bewusst leere Felder danach. */
  annahmen: AnnahmeZeile[];
  /** Was der Verkäufer beim Kauf selbst eingetragen hat, weil es in der Anzeige fehlt. */
  vomVerkaeufer: PhFeld[];
  /** Pflichtangaben, die fehlten. Dann hat ein Mensch das Dossier von Hand angelegt. */
  hindernisse: string[];
  /** Score vor und nach der neuen Anzeige. null, wenn es keinen Nachher-Score gibt. */
  nachher: { vorher: number; nachher: number; titel: string } | null;
  /** AK22: empfohlener Angebotspreis oder die Liste dessen, was dafür fehlt. */
  preis: Preisempfehlung;
  /** AK23: Unterlagen je Objektart mit Stand und Beleg. */
  unterlagen: UnterlagenListe;
  /** AK24: Zielgruppe, Foto-Liste, Besichtigung, vier Wochen. */
  vermarktung: Vermarktungsplan;
}

/** Die Wohnfläche, mit der gerechnet wird: aus der Anzeige oder vom Verkäufer eingetragen, nie geraten. */
function wohnflaecheAus(e: DossierEingabe): Wohnflaeche | null {
  const f = e.felder.find((x) => x.feld === "wohnflaeche_m2");
  if (!f || typeof f.wert !== "number" || !(f.wert > 0)) return null;
  if (f.herkunft !== "anzeige" && f.herkunft !== "verkaeufer") return null;
  return { m2: f.wert, herkunft: f.herkunft };
}

function typAus(e: DossierEingabe): PhTyp | null {
  const wert = e.felder.find((x) => x.feld === "typ")?.wert;
  return wert === "Haus" || wert === "Wohnung" ? wert : null;
}

export function baueBefund(p: {
  eckdaten: Eckdaten | null;
  bewertung: BewertungAnsicht;
  neueAnzeige: NeueAnzeigeDokument | null;
  eingabe: DossierEingabe;
  gewichte: Gewichte;
  kapitalbindungProzentPa: number;
  /** Der gespeicherte Originaltext der Anzeige. Quelle der Zitate in Checkliste und Plan. */
  text: string;
  /** Vom Prüfer aus dem PriceHubble-PDF eingetragen. null = nicht eingetragen. */
  marktwert: Marktwert | null;
  /** true = Teil 2 ist ein echtes PriceHubble-PDF, kein Platzhalter der nachgebauten Seite. */
  echtesPdf: boolean;
  preisAnnahmen: PreisAnnahmen;
}): BefundInhalt {
  const report = baueReport(p.eckdaten, p.bewertung);
  const verkaufskiller = waehleVerkaufskiller(report.bereiche, p.gewichte);
  const kapital = kapitalbindung(p.eckdaten?.preis_eur, p.kapitalbindungProzentPa);
  const typ = typAus(p.eingabe);
  const unterlagen = baueUnterlagen({ text: p.text, typ, bilder: p.bewertung.bilder });
  return {
    report,
    verkaufskiller,
    kapital,
    annahmen: annahmenListe(p.eingabe),
    vomVerkaeufer: p.eingabe.felder.filter((f) => f.herkunft === "verkaeufer"),
    hindernisse: p.eingabe.hindernisse,
    nachher: p.neueAnzeige?.nachher
      ? { vorher: p.bewertung.score, nachher: p.neueAnzeige.nachher.score, titel: p.neueAnzeige.anzeige.titel }
      : null,
    preis: empfehlePreis({
      echtesPdf: p.echtesPdf,
      marktwert: p.marktwert,
      marktband: p.bewertung.marktband,
      wohnflaeche: wohnflaecheAus(p.eingabe),
      anzeigePreisEur: p.eckdaten?.preis_eur ?? null,
      annahmen: p.preisAnnahmen,
    }),
    unterlagen,
    vermarktung: baueVermarktungsplan({
      typ,
      eckdaten: p.eckdaten,
      text: p.text,
      bilder: p.bewertung.bilder,
      fragen: report.fragen,
      verkaufskiller,
      unterlagen,
      neueAnzeigeTitel: p.neueAnzeige?.anzeige.titel ?? null,
      kapitalMonatEur: kapital?.monatEur ?? null,
    }),
  };
}
