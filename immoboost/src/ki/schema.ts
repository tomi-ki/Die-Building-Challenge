import { z } from "zod";
import { AUFWAND, BEREICH_KEYS } from "../domain/bereiche.js";

// Schema der KI-Antwort. Zahlenbereiche stehen bewusst nicht im Schema,
// sondern werden in pruefeForm() geprüft (strukturierte Ausgabe kennt kein min/max).
export const BelegSchema = z.object({
  art: z.enum(["zitat", "bild", "fehlt", "motiv_fehlt"]),
  inhalt: z.string(),
});

export const BereichSchema = z.object({
  bereich: z.enum(BEREICH_KEYS),
  punkte: z.number(),
  begruendung: z.string(),
  belege: z.array(BelegSchema),
  hebel: z.string(),
  aufwand: z.enum(AUFWAND),
});

export const EckdatenSchema = z.object({
  titel: z.string().nullable(),
  objektart: z.string().nullable(),
  ort: z.string().nullable(),
  plz: z.string().nullable(),
  preis_eur: z.number().nullable(),
  wohnflaeche_m2: z.number().nullable(),
  grundstueck_m2: z.number().nullable(),
  zimmer: z.number().nullable(),
  baujahr: z.number().nullable(),
  heizung: z.string().nullable(),
  energieausweis: z.enum(["angaben_vorhanden", "fehlt", "unklar"]),
});

/** Eine Frage, die ein Kaufinteressent stellen wird, gebunden an eine Stelle der Anzeige. */
export const FrageSchema = z.object({
  frage: z.string(),
  beleg: BelegSchema,
});

/** Was auf einem Bild zu sehen ist. Grundlage für die Bildreihenfolge der neuen Anzeige. */
export const BildInfoSchema = z.object({
  nummer: z.number(),
  motiv: z.string(),
  qualitaet: z.enum(["gut", "mittel", "schwach"]),
  hinweis: z.string(),
});

export const BewertungSchema = z.object({
  eckdaten: EckdatenSchema,
  bereiche: z.array(BereichSchema),
  kurzurteil: z.string(),
  fragen: z.array(FrageSchema),
  bilder: z.array(BildInfoSchema),
});

/** Die neu geschriebene Anzeige (Stufe 15 €). Lücken stehen als [Bitte ergänzen: …] im Text. */
export const NeueAnzeigeSchema = z.object({
  titel: z.string(),
  absaetze: z.array(z.object({ ueberschrift: z.string(), text: z.string() })),
  bildreihenfolge: z.array(z.object({ nummer: z.number(), grund: z.string() })),
  fehlende_motive: z.array(z.string()),
  offene_angaben: z.array(z.string()),
});

export type KiBeleg = z.infer<typeof BelegSchema>;
export type KiBereich = z.infer<typeof BereichSchema>;
export type Eckdaten = z.infer<typeof EckdatenSchema>;
export type KiFrage = z.infer<typeof FrageSchema>;
export type KiBildInfo = z.infer<typeof BildInfoSchema>;
export type KiBewertung = z.infer<typeof BewertungSchema>;
export type KiNeueAnzeige = z.infer<typeof NeueAnzeigeSchema>;

/**
 * Formprüfung nach dem Schema: genau 8 Bereiche, jeder einmal, Punkte ganzzahlig 0-10,
 * Texte nicht leer. Gibt eine Fehlerliste zurück (leer = in Ordnung).
 * Fragen und Bildliste sind Zugaben: Was dort nicht stimmt, wird später gestrichen
 * und macht die Bewertung nicht ungültig.
 */
export function pruefeForm(b: KiBewertung): string[] {
  const fehler: string[] = [];
  const gesehen = new Set<string>();
  for (const x of b.bereiche) {
    if (gesehen.has(x.bereich)) fehler.push(`Bereich doppelt: ${x.bereich}`);
    gesehen.add(x.bereich);
    if (!Number.isInteger(x.punkte) || x.punkte < 0 || x.punkte > 10) {
      fehler.push(`Punkte außerhalb 0-10: ${x.bereich}=${x.punkte}`);
    }
    if (x.begruendung.trim().length < 10) fehler.push(`Begründung fehlt: ${x.bereich}`);
    if (x.hebel.trim().length < 10) fehler.push(`Hebel fehlt: ${x.bereich}`);
  }
  for (const key of BEREICH_KEYS) if (!gesehen.has(key)) fehler.push(`Bereich fehlt: ${key}`);
  if (b.kurzurteil.trim().length < 10) fehler.push("Kurzurteil fehlt");
  return fehler;
}
