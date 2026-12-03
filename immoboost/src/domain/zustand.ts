// Zustände eines Vorgangs. Jeder Übergang ist ausdrücklich erlaubt oder verboten.
export const ZUSTAENDE = [
  "eingegeben",
  "kein_ergebnis",
  "geprueft",
  "mail_offen",
  "bestaetigt",
  "report_fertig",
  "anzeige_bezahlt",
  "anzeige_fertig",
  "dossier_bezahlt",
  "bilder_fertig",
  "ph_laeuft",
  "mensch_uebernimmt",
  "dossier_entwurf",
  "freigegeben",
  "gesendet",
] as const;

export type Zustand = (typeof ZUSTAENDE)[number];

const ERLAUBT: Record<Zustand, readonly Zustand[]> = {
  eingegeben: ["geprueft", "kein_ergebnis"],
  kein_ergebnis: [],
  geprueft: ["mail_offen"],
  mail_offen: ["bestaetigt"],
  bestaetigt: ["report_fertig"],
  report_fertig: ["anzeige_bezahlt"],
  anzeige_bezahlt: ["anzeige_fertig"],
  anzeige_fertig: ["dossier_bezahlt"],
  // Nach dem Kauf wartet der Vorgang auf die Bildwerkstatt (ADR 0010). Erst ihr Abschluss gibt den Lauf frei.
  dossier_bezahlt: ["bilder_fertig"],
  bilder_fertig: ["ph_laeuft"],
  ph_laeuft: ["dossier_entwurf", "mensch_uebernimmt"],
  // Der Prüfer lädt das PDF von Hand hoch oder startet den Lauf noch einmal.
  mensch_uebernimmt: ["dossier_entwurf", "ph_laeuft"],
  // Der Prüfer gibt frei oder weist zurück. Nach einer Zurückweisung übernimmt wieder ein Mensch.
  dossier_entwurf: ["freigegeben", "mensch_uebernimmt"],
  freigegeben: ["gesendet"],
  gesendet: [],
};

export function darfWechseln(von: Zustand, nach: Zustand): boolean {
  return ERLAUBT[von].includes(nach);
}

/**
 * Status eines Laufs im Hintergrund (Check, neue Anzeige; ADR 0009). Der Vorgang selbst bekommt dafür
 * keinen neuen Zustand: Ein laufender Check steht auf "eingegeben", eine Anzeige in Arbeit auf
 * "anzeige_bezahlt". Ein Lauf endet genau einmal und ändert sich danach nicht mehr.
 */
export const LAUF_STATUS = ["laeuft", "fertig", "fehler", "abgebrochen"] as const;

export type LaufStatus = (typeof LAUF_STATUS)[number];

export function darfLaufWechseln(von: LaufStatus, nach: LaufStatus): boolean {
  return von === "laeuft" && nach !== "laeuft";
}

export function wechsleLauf(von: LaufStatus, nach: LaufStatus): LaufStatus {
  if (!darfLaufWechseln(von, nach)) throw new UnerlaubterWechsel(von, nach);
  return nach;
}

export function istLaufStatus(s: string): s is LaufStatus {
  return (LAUF_STATUS as readonly string[]).includes(s);
}

export class UnerlaubterWechsel extends Error {
  constructor(von: string, nach: string) {
    super(`Zustandswechsel nicht erlaubt: ${von} -> ${nach}`);
    this.name = "UnerlaubterWechsel";
  }
}

export function wechsle(von: Zustand, nach: Zustand): Zustand {
  if (!darfWechseln(von, nach)) throw new UnerlaubterWechsel(von, nach);
  return nach;
}

export function istZustand(s: string): s is Zustand {
  return (ZUSTAENDE as readonly string[]).includes(s);
}

/**
 * Hat der Vorgang die Stufe erreicht? Die Liste ZUSTAENDE steht in der Reihenfolge
 * der Treppe. "kein_ergebnis" ist eine Sackgasse und erreicht nichts.
 */
export function istMindestens(zustand: Zustand, stufe: Zustand): boolean {
  if (zustand === "kein_ergebnis") return stufe === "kein_ergebnis";
  return ZUSTAENDE.indexOf(zustand) >= ZUSTAENDE.indexOf(stufe);
}
