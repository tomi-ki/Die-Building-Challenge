import { AUFWAND, BEREICH_KEYS, type Aufwand, type BereichKey } from "./bereiche.js";
import type { Gewichte } from "./score.js";

export interface HebelKandidat {
  bereich: BereichKey;
  punkte: number;
  aufwand: Aufwand;
}

/**
 * Wählt 2-3 Hebel. Die Reihenfolge rechnet der Code, nicht das Sprachmodell:
 * wenigste Punkte zuerst, bei Gleichstand geringster Aufwand, dann höheres
 * Gewicht, dann die feste Reihenfolge der Bereiche.
 * Der dritte Hebel entfällt, wenn sein Bereich schon 8 oder mehr Punkte hat.
 */
export function waehleHebel<T extends HebelKandidat>(kandidaten: T[], g: Gewichte): T[] {
  const sortiert = [...kandidaten].sort(
    (a, b) =>
      a.punkte - b.punkte ||
      AUFWAND.indexOf(a.aufwand) - AUFWAND.indexOf(b.aufwand) ||
      g.gewichte[b.bereich] - g.gewichte[a.bereich] ||
      BEREICH_KEYS.indexOf(a.bereich) - BEREICH_KEYS.indexOf(b.bereich),
  );
  const auswahl = sortiert.slice(0, 3);
  const dritter = auswahl[2];
  if (dritter && dritter.punkte >= 8) auswahl.pop();
  return auswahl;
}
