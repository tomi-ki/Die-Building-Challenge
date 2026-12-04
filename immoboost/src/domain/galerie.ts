// Galerie des Hausdossiers (AK36, ADR 0010). Reine Regel ohne Datenbank: Diese Datei ist die einzige
// Stelle, die entscheidet, welche Bilder zum PriceHubble-Upload gehen. Sie kennt zwei Quellen: die Fotos
// der Anzeige und angenommene aufgewertete Fassungen genau dieser Fotos. Eine Vorlage (frei erzeugtes
// Beispielbild) kommt hier nie durch, gleich was die Seite oder die gespeicherte Auswahl sagt. Dasselbe gilt
// für einen Einrichtungsvorschlag (Soll-Bild, 0.9.0): Er zeigt Möbel, die es im Haus nicht gibt.
//
// Ist und Soll (0.9.0): "aufgewertet" ist die Ist-Fassung eines Fotos. Sie entsteht entweder auf diesem
// Rechner (nur heller und kontrastreicher, ohne KI) oder mit einem Bildmodell. "einrichtung" ist das
// Soll-Bild: derselbe Raum vom selben Standpunkt mit einem Einrichtungsvorschlag.

export type KiBildArt = "aufgewertet" | "vorlage" | "einrichtung";
export type KiBildStatus = "offen" | "angenommen" | "verworfen";

/** Der Vermerk, den jedes KI-Bild im Dossier trägt. */
export const VERMERK: Record<KiBildArt, string> = {
  aufgewertet: "KI-aufgewertet",
  vorlage: "Beispielbild, kein Foto Ihres Hauses",
  einrichtung: "Einrichtungsvorschlag, mit KI erstellt",
};

/** Kennung der Fassung, die ohne KI auf diesem Rechner entsteht (src/bild/aufhellen.ts). */
export const AUFHELLEN_MODELL = "lokal_aufgehellt";
export const AUFHELLEN_NAME = "Aufgehellt, ohne KI";
export const VERMERK_AUFGEHELLT = "Foto, nur aufgehellt";

/** true = Diese Fassung ist nur aufgehellt. Sie ist kein KI-Bild und trägt keinen KI-Vermerk. */
export const istNurAufgehellt = (k: { art: KiBildArt; modell?: string }): boolean => k.art === "aufgewertet" && k.modell === AUFHELLEN_MODELL;

/** Der Vermerk eines Bildes: Eine nur aufgehellte Fassung heißt nicht „KI-aufgewertet“. */
export const vermerkFuer = (k: { art: KiBildArt; modell?: string }): string => (istNurAufgehellt(k) ? VERMERK_AUFGEHELLT : VERMERK[k.art]);

export interface OriginalFoto {
  nummer: number;
  datei: string;
}

/** Was die Regel von einem KI-Bild wissen muss. */
export interface KiBildKern {
  id: number;
  art: KiBildArt;
  /** Nummer des Originalfotos. Bei "aufgewertet" und "einrichtung". */
  bezugBild: number | null;
  /** Kennung des Modells. Daran erkennt die Regel die nur aufgehellte Fassung. */
  modell?: string;
  /** Kennung des Motivs. Nur bei "vorlage". */
  motiv: string | null;
  datei: string;
  status: KiBildStatus;
}

/** Die Auswahl des Prüfers: Reihenfolge der Originalfotos und was nicht in die Galerie geht. */
export interface GalerieWahl {
  reihenfolge: number[];
  ohne: number[];
}

export interface GalerieEintrag {
  /** Nummer des Originalfotos, zu dem der Eintrag gehört. */
  nummer: number;
  quelle: "original" | "aufgewertet";
  kiId: number | null;
  datei: string;
  /** true = Die Fassung ist nur aufgehellt (ohne KI). Dann kommt kein KI-Vermerk ins Bild. */
  nurAufgehellt: boolean;
}

/** Bereinigt eine Auswahl: nur bekannte Nummern, jede einmal, fehlende Fotos hinten an. */
export function ordneWahl(wahl: GalerieWahl | null, originale: OriginalFoto[]): GalerieWahl {
  const bekannt = new Set(originale.map((o) => o.nummer));
  const reihenfolge: number[] = [];
  for (const n of wahl?.reihenfolge ?? []) if (bekannt.has(n) && !reihenfolge.includes(n)) reihenfolge.push(n);
  for (const o of originale) if (!reihenfolge.includes(o.nummer)) reihenfolge.push(o.nummer);
  const ohne = [...new Set((wahl?.ohne ?? []).filter((n) => bekannt.has(n)))];
  return { reihenfolge, ohne };
}

export type GalerieAktion = "hoch" | "runter" | "titel" | "raus" | "rein";

export function istGalerieAktion(s: string): s is GalerieAktion {
  return s === "hoch" || s === "runter" || s === "titel" || s === "raus" || s === "rein";
}

/** Ein Handgriff des Prüfers an der Reihenfolge. Eine unbekannte Nummer ändert nichts. */
export function aendereWahl(wahl: GalerieWahl | null, originale: OriginalFoto[], nummer: number, aktion: GalerieAktion): GalerieWahl {
  const w = ordneWahl(wahl, originale);
  const stelle = w.reihenfolge.indexOf(nummer);
  if (stelle < 0) return w;
  const r = [...w.reihenfolge];
  if (aktion === "titel") {
    r.splice(stelle, 1);
    r.unshift(nummer);
    // Ein Titelbild steht in der Galerie.
    return { reihenfolge: r, ohne: w.ohne.filter((n) => n !== nummer) };
  }
  if (aktion === "hoch" && stelle > 0) [r[stelle - 1], r[stelle]] = [r[stelle]!, r[stelle - 1]!];
  if (aktion === "runter" && stelle < r.length - 1) [r[stelle + 1], r[stelle]] = [r[stelle]!, r[stelle + 1]!];
  if (aktion === "raus") return { reihenfolge: r, ohne: w.ohne.includes(nummer) ? w.ohne : [...w.ohne, nummer] };
  if (aktion === "rein") return { reihenfolge: r, ohne: w.ohne.filter((n) => n !== nummer) };
  return { reihenfolge: r, ohne: w.ohne };
}

/**
 * Die Galerie in der Reihenfolge des Uploads, das Titelbild zuerst. Je Foto der Anzeige höchstens ein
 * Eintrag: das Original oder seine angenommene aufgewertete Fassung, nie beide. mitKi = false heißt:
 * Der Prüfer hat keine KI-Bilder freigegeben, dann kommen nur Originale.
 */
export function baueGalerie(p: { originale: OriginalFoto[]; kiBilder: KiBildKern[]; wahl: GalerieWahl | null; mitKi: boolean }): GalerieEintrag[] {
  const wahl = ordneWahl(p.wahl, p.originale);
  const original = new Map(p.originale.map((o) => [o.nummer, o]));
  // Nur diese eine Art, nur angenommen, nur mit Bezug auf ein vorhandenes Foto. Die neueste Entscheidung gilt.
  const besser = new Map<number, KiBildKern>();
  if (p.mitKi) {
    for (const k of p.kiBilder) {
      if (k.art !== "aufgewertet" || k.status !== "angenommen" || k.bezugBild === null || !original.has(k.bezugBild)) continue;
      const bisher = besser.get(k.bezugBild);
      if (!bisher || k.id > bisher.id) besser.set(k.bezugBild, k);
    }
  }
  const galerie: GalerieEintrag[] = [];
  for (const nummer of wahl.reihenfolge) {
    if (wahl.ohne.includes(nummer)) continue;
    const k = besser.get(nummer);
    galerie.push(
      k
        ? { nummer, quelle: "aufgewertet", kiId: k.id, datei: k.datei, nurAufgehellt: istNurAufgehellt(k) }
        : { nummer, quelle: "original", kiId: null, datei: original.get(nummer)!.datei, nurAufgehellt: false },
    );
  }
  return galerie;
}
