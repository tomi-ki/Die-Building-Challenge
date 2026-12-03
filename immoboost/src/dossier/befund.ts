import { waehleVerkaufskiller } from "../domain/hebel.js";
import { kapitalbindung, type Kapitalbindung } from "../domain/kapitalbindung.js";
import type { Gewichte } from "../domain/score.js";
import type { Eckdaten, KiBereich } from "../ki/schema.js";
import { annahmenListe, type AnnahmeZeile, type DossierEingabe } from "../ph/felder.js";
import { baueReport, type ReportInhalt } from "../report/report.js";
import type { BewertungAnsicht } from "../vorgang/dienst.js";
import type { NeueAnzeigeDokument } from "../vorgang/kauf.js";

/**
 * Der eigene Befund im Hausdossier (AK14). Er entsteht nur aus dem, was schon gespeichert ist:
 * Bewertung aus dem Gratis-Check, Report, neue Anzeige und die Eingabe für PriceHubble mit ihren
 * Annahmen. Kein weiterer KI-Aufruf, nichts kommt dazu. Reihenfolgen und Zahlen rechnet der Code.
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
  /** Pflichtangaben, die fehlten. Dann hat ein Mensch das Dossier von Hand angelegt. */
  hindernisse: string[];
  /** Score vor und nach der neuen Anzeige. null, wenn es keinen Nachher-Score gibt. */
  nachher: { vorher: number; nachher: number; titel: string } | null;
}

export function baueBefund(p: {
  eckdaten: Eckdaten | null;
  bewertung: BewertungAnsicht;
  neueAnzeige: NeueAnzeigeDokument | null;
  eingabe: DossierEingabe;
  gewichte: Gewichte;
  kapitalbindungProzentPa: number;
}): BefundInhalt {
  const report = baueReport(p.eckdaten, p.bewertung);
  return {
    report,
    verkaufskiller: waehleVerkaufskiller(report.bereiche, p.gewichte),
    kapital: kapitalbindung(p.eckdaten?.preis_eur, p.kapitalbindungProzentPa),
    annahmen: annahmenListe(p.eingabe),
    hindernisse: p.eingabe.hindernisse,
    nachher: p.neueAnzeige?.nachher
      ? { vorher: p.bewertung.score, nachher: p.neueAnzeige.nachher.score, titel: p.neueAnzeige.anzeige.titel }
      : null,
  };
}
