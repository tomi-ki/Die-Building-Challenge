import { filtereBereiche, filtereBildliste, filtereFragen, MAX_VERWORFEN } from "../domain/belege.js";
import type { BereichKey } from "../domain/bereiche.js";
import { waehleHebel } from "../domain/hebel.js";
import { berechneScore, type Gewichte } from "../domain/score.js";
import { pruefeForm, type KiBereich, type KiBewertung, type KiBildInfo, type KiFrage } from "../ki/schema.js";

export interface Auswertung {
  score: number;
  /** Nur Bereiche mit gültigem Beleg, in der Reihenfolge der KI-Antwort. */
  bereiche: KiBereich[];
  nichtBewertet: BereichKey[];
  hebel: BereichKey[];
  fragen: KiFrage[];
  bilder: KiBildInfo[];
}

export type AuswertungErgebnis =
  | { ok: true; a: Auswertung }
  | { ok: false; grund: "ungueltig" | "zu_wenig_belege"; detail: string };

export interface AuswertungKontext {
  text: string;
  bildAnzahl: number;
  gewichte: Gewichte;
  /**
   * Nachher-Prüfung der neuen Anzeige: Die Fotos sind dieselben, deshalb wird die
   * Bildwelt nicht neu bewertet, sondern von vorher übernommen.
   */
  bildweltVonVorher?: KiBereich | null;
}

/**
 * Macht aus der KI-Antwort ein Ergebnis oder keins. Kein halber Bericht:
 * Bereiche ohne gültigen Beleg fallen weg, unter 6 bewerteten Bereichen gibt es kein Ergebnis.
 */
export function werteAus(bewertung: KiBewertung, k: AuswertungKontext): AuswertungErgebnis {
  const formfehler = pruefeForm(bewertung);
  if (formfehler.length > 0) return { ok: false, grund: "ungueltig", detail: formfehler.join("; ") };

  // Ohne Bilder kann die Bildwelt nicht bewertet werden. Der Bereich fällt dann aus der Rechnung.
  const ohneBilder = k.bildAnzahl === 0;
  const kandidaten = bewertung.bereiche.filter((b) => !(ohneBilder && b.bereich === "bildwelt"));
  const { gueltig, verworfen } = filtereBereiche(kandidaten, { text: k.text, bildAnzahl: k.bildAnzahl });
  const nichtBewertet: BereichKey[] = [...verworfen];
  if (ohneBilder) {
    if (k.bildweltVonVorher) gueltig.push(k.bildweltVonVorher);
    else nichtBewertet.push("bildwelt");
  }
  // Ein Score erscheint nur, wenn mindestens 6 der 8 Bereiche bewertet sind.
  if (nichtBewertet.length > MAX_VERWORFEN) {
    return { ok: false, grund: "zu_wenig_belege", detail: `Nicht bewertbar: ${nichtBewertet.join(", ")}` };
  }
  const score = berechneScore(gueltig, k.gewichte);
  if (score === null) return { ok: false, grund: "ungueltig", detail: "Kein Bereich bewertbar." };
  return {
    ok: true,
    a: {
      score,
      bereiche: gueltig,
      nichtBewertet,
      hebel: waehleHebel(gueltig, k.gewichte).map((h) => h.bereich),
      fragen: filtereFragen(bewertung.fragen, { text: k.text, bildAnzahl: k.bildAnzahl }),
      bilder: filtereBildliste(bewertung.bilder, k.bildAnzahl),
    },
  };
}
