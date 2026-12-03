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

/** Was die Belegprüfung übrig lässt. Daraus rechnet der zweite Schritt Punktzahl und Hebel. */
export interface Belegt {
  gueltig: KiBereich[];
  nichtBewertet: BereichKey[];
  fragen: KiFrage[];
  bilder: KiBildInfo[];
  /** So viele Belege hat die Prüfung angesehen. Eine Zahl für die Anzeige, kein Urteil. */
  belegeGeprueft: number;
}

export type BelegErgebnis = { ok: true; b: Belegt } | { ok: false; grund: "ungueltig" | "zu_wenig_belege"; detail: string };

/**
 * Macht aus der KI-Antwort ein Ergebnis oder keins. Kein halber Bericht:
 * Bereiche ohne gültigen Beleg fallen weg, unter 6 bewerteten Bereichen gibt es kein Ergebnis.
 * Zwei Schritte, die auch der Fortschritt einzeln zeigt: erst Belege prüfen, dann rechnen.
 */
export function werteAus(bewertung: KiBewertung, k: AuswertungKontext): AuswertungErgebnis {
  const b = pruefeBelege(bewertung, k);
  return b.ok ? rechne(b.b, k.gewichte) : b;
}

/** Schritt 1: Form der Antwort und jeder Beleg gegen Text und Bilder der Anzeige. */
export function pruefeBelege(bewertung: KiBewertung, k: Omit<AuswertungKontext, "gewichte">): BelegErgebnis {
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
  return {
    ok: true,
    b: {
      gueltig,
      nichtBewertet,
      fragen: filtereFragen(bewertung.fragen, { text: k.text, bildAnzahl: k.bildAnzahl }),
      bilder: filtereBildliste(bewertung.bilder, k.bildAnzahl),
      belegeGeprueft: kandidaten.reduce((n, x) => n + x.belege.length, 0) + bewertung.fragen.length,
    },
  };
}

/** Schritt 2: Punktzahl und Reihenfolge der Hebel. Das rechnet der Code, nie die KI. */
export function rechne(b: Belegt, gewichte: Gewichte): AuswertungErgebnis {
  const score = berechneScore(b.gueltig, gewichte);
  if (score === null) return { ok: false, grund: "ungueltig", detail: "Kein Bereich bewertbar." };
  return {
    ok: true,
    a: {
      score,
      bereiche: b.gueltig,
      nichtBewertet: b.nichtBewertet,
      hebel: waehleHebel(b.gueltig, gewichte).map((h) => h.bereich),
      fragen: b.fragen,
      bilder: b.bilder,
    },
  };
}
