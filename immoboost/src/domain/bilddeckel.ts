// Deckel der Bildwerkstatt (AK34, ADR 0010): höchstens so viele Credits am Tag und so viele KI-Bilder je
// Dossier. Reine Rechnung. Das Buch dazu führt src/vorgang/bildwerkstatt.ts.

export interface DeckelZahlen {
  /** Credits aller Buchungen des Tages, die nicht storniert sind. */
  verbrauchtHeute: number;
  deckelTag: number;
  /** Buchungen dieses Dossiers, die nicht storniert sind. */
  imDossier: number;
  maxJeDossier: number;
}

export interface DeckelStand extends DeckelZahlen {
  tag: string;
  freiHeute: number;
}

export type PlatzErgebnis = { ok: true } | { ok: false; grund: "tagesdeckel" | "dossier_voll" };

/** Der Kalendertag des Rechners als JJJJ-MM-TT. Das Buch zählt je Tag. */
export function tagVon(d: Date): string {
  const zwei = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

/** Credits haben höchstens zwei Nachkommastellen. So rechnet 1,5 + 1,5 + … ohne Rest. */
export const runde = (n: number): number => Math.round(n * 100) / 100;

/** Ist für eine weitere Erzeugung mit so vielen Credits noch Platz? Genau am Deckel ist erlaubt, darüber nicht. */
export function pruefePlatz(s: DeckelZahlen, credits: number): PlatzErgebnis {
  if (s.imDossier >= s.maxJeDossier) return { ok: false, grund: "dossier_voll" };
  if (runde(s.verbrauchtHeute + credits) > s.deckelTag) return { ok: false, grund: "tagesdeckel" };
  return { ok: true };
}
