/**
 * Kapitalbindung (Methodik Immo-Wizard): Solange das Haus nicht verkauft ist, liegt der Kaufpreis fest.
 * Gerechnet wird ein Zinssatz pro Jahr auf den Angebotspreis. Das ist eine Untergrenze der Kosten des
 * Wartens, weil laufende Kosten (Heizung, Versicherung, Grundsteuer, Instandhaltung) nicht enthalten sind.
 */
export interface Kapitalbindung {
  prozentPa: number;
  preisEur: number;
  jahrEur: number;
  monatEur: number;
}

export function kapitalbindung(preisEur: number | null | undefined, prozentPa: number): Kapitalbindung | null {
  if (preisEur == null || !Number.isFinite(preisEur) || preisEur <= 0) return null;
  if (!Number.isFinite(prozentPa) || prozentPa <= 0) return null;
  const jahr = (preisEur * prozentPa) / 100;
  return { prozentPa, preisEur, jahrEur: Math.round(jahr), monatEur: Math.round(jahr / 12) };
}
