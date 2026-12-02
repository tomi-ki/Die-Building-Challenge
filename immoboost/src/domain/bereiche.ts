// Die 8 Bereiche der Bewertung (Methodik Immo-Wizard). Reihenfolge ist fest.
export const BEREICHE = [
  { key: "titel", name: "Titel & Headline" },
  { key: "bildwelt", name: "Bildwelt" },
  { key: "story", name: "Story & Zielgruppe" },
  { key: "hard_facts", name: "Hard Facts" },
  { key: "preis", name: "Preis-Plausibilität" },
  { key: "vertrauen", name: "Vertrauen & Transparenz" },
  { key: "unterlagen", name: "Unterlagen" },
  { key: "kanal", name: "Kanal & Aktualität" },
] as const;

export type BereichKey = (typeof BEREICHE)[number]["key"];

export const BEREICH_KEYS = BEREICHE.map((b) => b.key) as [BereichKey, ...BereichKey[]];

export function bereichName(key: BereichKey): string {
  return BEREICHE.find((b) => b.key === key)?.name ?? key;
}

export const AUFWAND = ["gering", "mittel", "hoch"] as const;
export type Aufwand = (typeof AUFWAND)[number];
