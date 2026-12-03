import path from "node:path";
import { findeMarktband } from "../anzeige/marktband.js";
import { jetzt } from "../db.js";
import type { BereichKey } from "../domain/bereiche.js";
import { alsPrueftext, ordneBilder, pruefeNeueAnzeige } from "../domain/neue-anzeige.js";
import { istMindestens } from "../domain/zustand.js";
import type { KiBereich, KiNeueAnzeige } from "../ki/schema.js";
import { werteAus } from "./auswertung.js";
import {
  ladeAnzeigentext,
  ladeVorgang,
  leseZustand,
  protokolliereLauf,
  setzeZustand,
  type Abhaengigkeiten,
} from "./dienst.js";
import { PREIS_ANZEIGE_EUR } from "./kontakt.js";

export interface Nachher {
  score: number;
  bereiche: KiBereich[];
  nichtBewertet: BereichKey[];
}

/** Die gekaufte neue Anzeige, wie sie in der Tabelle dokument liegt. */
export interface NeueAnzeigeDokument {
  anzeige: KiNeueAnzeige;
  /** Der Text, auf dem der Nachher-Score beruht. */
  prueftext: string;
  /** null, wenn die Nachher-Prüfung kein verlässliches Ergebnis geliefert hat. */
  nachher: Nachher | null;
  schreiber: string;
}

export type KaufErgebnis = { ok: true } | { ok: false; grund: "zustand" | "laeuft" | "ki"; detail?: string };

// Schützt vor doppeltem Erzeugen, wenn jemand den Knopf zweimal drückt.
const inArbeit = new Set<string>();

export function bucheZahlung(d: Abhaengigkeiten, id: string, stufe: "anzeige" | "expose" | "dossier", betragEur: number): void {
  d.db
    .prepare("INSERT INTO zahlung (vorgang_id, stufe, betrag_eur, simuliert, erstellt_am) VALUES (?, ?, ?, 1, ?)")
    .run(id, stufe, betragEur, jetzt());
  d.log("zahlung_simuliert", { vorgang: id, stufe, betrag_eur: betragEur });
}

/** Simulierter Kauf der neuen Anzeige: Zahlung buchen, dann die Anzeige erzeugen. */
export async function kaufeAnzeige(d: Abhaengigkeiten, id: string): Promise<KaufErgebnis> {
  if (leseZustand(d.db, id) !== "report_fertig") return { ok: false, grund: "zustand" };
  d.db.exec("BEGIN");
  try {
    bucheZahlung(d, id, "anzeige", PREIS_ANZEIGE_EUR);
    setzeZustand(d.db, id, "anzeige_bezahlt");
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  return erzeugeAnzeige(d, id);
}

/**
 * Schreibt die Anzeige neu, prüft sie und misst den Score danach. Läuft nach dem Kauf
 * und noch einmal, wenn der erste Versuch gescheitert ist. Bezahlt wird nur einmal.
 */
export async function erzeugeAnzeige(d: Abhaengigkeiten, id: string): Promise<KaufErgebnis> {
  if (leseZustand(d.db, id) !== "anzeige_bezahlt") return { ok: false, grund: "zustand" };
  if (inArbeit.has(id)) return { ok: false, grund: "laeuft" };
  inArbeit.add(id);
  try {
    const v = ladeVorgang(d.db, id);
    const original = ladeAnzeigentext(d.db, id);
    if (!v?.bewertung || !v.eckdaten || original === null) return { ok: false, grund: "zustand" };
    const istDemo = v.quelle === "demo";
    const scheitere = (detail: string): KaufErgebnis => {
      d.log("anzeige_fehler", { vorgang: id, detail });
      return { ok: false, grund: "ki", detail };
    };

    const geschrieben = await d.schreiber.schreibe({
      text: original,
      eckdaten: v.eckdaten,
      bereiche: v.bewertung.bereiche.map((b) => ({ bereich: b.bereich, punkte: b.punkte, hebel: b.hebel })),
      bilder: v.bewertung.bilder,
      bildAnzahl: v.bildAnzahl,
      istDemo,
    });
    if (geschrieben.lauf) protokolliereLauf(d, id, "neue_anzeige", geschrieben.lauf);
    if (!geschrieben.ok) return scheitere(geschrieben.detail);
    const fehler = pruefeNeueAnzeige(geschrieben.anzeige, { original, bildAnzahl: v.bildAnzahl });
    if (fehler.length > 0) return scheitere(fehler.join("; "));
    const anzeige: KiNeueAnzeige = {
      ...geschrieben.anzeige,
      bildreihenfolge: ordneBilder(geschrieben.anzeige.bildreihenfolge, v.bildAnzahl),
    };

    // Nachher-Score: dieselbe Prüfung auf dem neuen Text. Die Fotos sind dieselben,
    // deshalb bleibt die Bildwelt wie vorher. Scheitert die Prüfung, gibt es die
    // Anzeige trotzdem, nur ohne Nachher-Score.
    const prueftext = alsPrueftext(anzeige, v.eckdaten);
    let nachher: Nachher | null = null;
    try {
      const geprueft = await d.pruefer.pruefe({
        text: prueftext,
        bilder: [],
        marktband: findeMarktband(path.join(d.konfig.demoOrdner, "marktband.json"), prueftext),
        istDemo,
        zweck: "nachher_check",
      });
      if (geprueft.lauf) protokolliereLauf(d, id, "nachher_check", geprueft.lauf);
      if (geprueft.ok) {
        const r = werteAus(geprueft.bewertung, {
          text: prueftext,
          bildAnzahl: 0,
          gewichte: d.konfig.gewichte,
          bildweltVonVorher: v.bewertung.bereiche.find((b) => b.bereich === "bildwelt") ?? null,
        });
        if (r.ok) nachher = { score: r.a.score, bereiche: r.a.bereiche, nichtBewertet: r.a.nichtBewertet };
        else d.log("nachher_ohne_ergebnis", { vorgang: id, grund: r.grund, detail: r.detail });
      } else {
        d.log("nachher_ohne_ergebnis", { vorgang: id, grund: geprueft.grund, detail: geprueft.detail });
      }
    } catch (f) {
      d.log("nachher_ohne_ergebnis", { vorgang: id, grund: "fehler", detail: String(f) });
    }

    const dokument: NeueAnzeigeDokument = { anzeige, prueftext, nachher, schreiber: d.schreiber.name };
    d.db.exec("BEGIN");
    try {
      d.db
        .prepare("INSERT INTO dokument (vorgang_id, art, inhalt_json, erstellt_am) VALUES (?, 'neue_anzeige', ?, ?)")
        .run(id, JSON.stringify(dokument), jetzt());
      setzeZustand(d.db, id, "anzeige_fertig");
      d.db.exec("COMMIT");
    } catch (f) {
      d.db.exec("ROLLBACK");
      throw f;
    }
    d.log("anzeige_fertig", { vorgang: id, score_vorher: v.bewertung.score, score_nachher: nachher?.score ?? null });
    return { ok: true };
  } finally {
    inArbeit.delete(id);
  }
}

export function ladeNeueAnzeige(d: Pick<Abhaengigkeiten, "db">, id: string): NeueAnzeigeDokument | null {
  const zeile = d.db
    .prepare("SELECT inhalt_json FROM dokument WHERE vorgang_id = ? AND art = 'neue_anzeige'")
    .get(id) as { inhalt_json: string } | undefined;
  return zeile ? (JSON.parse(zeile.inhalt_json) as NeueAnzeigeDokument) : null;
}

/** Das Musterexposé ist frei, wenn es nichts kostet oder schon (simuliert) bezahlt ist. */
export function exposeFrei(d: Pick<Abhaengigkeiten, "db" | "konfig">, id: string): boolean {
  if (d.konfig.exposePreisEur <= 0) return true;
  const zeile = d.db.prepare("SELECT 1 AS da FROM zahlung WHERE vorgang_id = ? AND stufe = 'expose'").get(id);
  return zeile !== undefined;
}

/** Simulierter Kauf des Musterexposés. Nur nötig, wenn der Schalter EXPOSE_PREIS_EUR über 0 steht. */
export function kaufeExpose(d: Abhaengigkeiten, id: string): boolean {
  const zustand = leseZustand(d.db, id);
  if (!zustand || !istMindestens(zustand, "report_fertig")) return false;
  if (!exposeFrei(d, id)) bucheZahlung(d, id, "expose", d.konfig.exposePreisEur);
  return true;
}
