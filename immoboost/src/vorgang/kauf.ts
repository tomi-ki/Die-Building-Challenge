import path from "node:path";
import { findeMarktband } from "../anzeige/marktband.js";
import { jetzt } from "../db.js";
import { BEREICH_KEYS, bereichName, type BereichKey } from "../domain/bereiche.js";
import { pausenPlan, PLAN } from "../domain/fortschritt.js";
import { alsPrueftext, ordneBilder, pruefeNeueAnzeige } from "../domain/neue-anzeige.js";
import { istMindestens } from "../domain/zustand.js";
import type { KiBereich, KiNeueAnzeige } from "../ki/schema.js";
import { warte } from "../warte.js";
import { pruefeBelege, rechne, type Belegt } from "./auswertung.js";
import {
  ladeAnzeigentext,
  ladeVorgang,
  leseZustand,
  protokolliereLauf,
  setzeZustand,
  type Abhaengigkeiten,
  type VorgangAnsicht,
} from "./dienst.js";
import { PREIS_ANZEIGE_EUR } from "./kontakt.js";
import { laufSchluessel, legeLaufAn, oeffneSchreiber, registriere, stoppe, type LaufSchreiber } from "./lauf.js";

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

export type KaufErgebnis = { ok: true } | { ok: false; grund: "zustand" | "laeuft" | "ki" | "abgebrochen"; detail?: string };

export type AnzeigeStart = { ok: true; ergebnis: Promise<KaufErgebnis> } | { ok: false; grund: "zustand" | "laeuft" };

export function bucheZahlung(d: Abhaengigkeiten, id: string, stufe: "anzeige" | "expose" | "dossier", betragEur: number): void {
  d.db
    .prepare("INSERT INTO zahlung (vorgang_id, stufe, betrag_eur, simuliert, erstellt_am) VALUES (?, ?, ?, 1, ?)")
    .run(id, stufe, betragEur, jetzt());
  d.log("zahlung_simuliert", { vorgang: id, stufe, betrag_eur: betragEur });
}

/** Simulierte Zahlung der neuen Anzeige. false, wenn der Vorgang nicht auf "report_fertig" steht. */
export function bezahleAnzeige(d: Abhaengigkeiten, id: string): boolean {
  if (leseZustand(d.db, id) !== "report_fertig") return false;
  d.db.exec("BEGIN");
  try {
    bucheZahlung(d, id, "anzeige", PREIS_ANZEIGE_EUR);
    setzeZustand(d.db, id, "anzeige_bezahlt");
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  return true;
}

/** Simulierter Kauf der neuen Anzeige: Zahlung buchen, dann die Anzeige erzeugen. Wartet auf das Ergebnis. */
export async function kaufeAnzeige(d: Abhaengigkeiten, id: string): Promise<KaufErgebnis> {
  if (!bezahleAnzeige(d, id)) return { ok: false, grund: "zustand" };
  return erzeugeAnzeige(d, id);
}

/**
 * Schreibt die Anzeige neu, prüft sie und misst den Score danach. Läuft nach dem Kauf
 * und noch einmal, wenn der erste Versuch gescheitert ist. Bezahlt wird nur einmal. Wartet auf das Ergebnis.
 */
export async function erzeugeAnzeige(d: Abhaengigkeiten, id: string): Promise<KaufErgebnis> {
  const start = starteAnzeige(d, id);
  return start.ok ? start.ergebnis : start;
}

/**
 * Startet das Schreiben als Lauf im Hintergrund (ADR 0009) und antwortet sofort. Der Lauf meldet jeden
 * Schritt in die Tabelle lauf. Läuft schon einer, startet kein zweiter: Das schützt vor dem doppelten Klick.
 */
export function starteAnzeige(d: Abhaengigkeiten, id: string): AnzeigeStart {
  if (leseZustand(d.db, id) !== "anzeige_bezahlt") return { ok: false, grund: "zustand" };
  const schluessel = laufSchluessel("anzeige", id);
  if (d.laeufe.aktiv.has(schluessel)) return { ok: false, grund: "laeuft" };
  const v = ladeVorgang(d.db, id);
  const original = ladeAnzeigentext(d.db, id);
  if (!v?.bewertung || !v.eckdaten || original === null) return { ok: false, grund: "zustand" };

  const s = oeffneSchreiber(d.db, legeLaufAn(d.db, id, "anzeige", PLAN.anzeige));
  const abbruch = new AbortController();
  const ergebnis = schreibeUndPruefe(d, v, original, s, abbruch.signal).catch((fehler: unknown): KaufErgebnis => {
    if (abbruch.signal.aborted) return { ok: false, grund: "abgebrochen" };
    const detail = String(fehler).split("\n")[0]!.slice(0, 300);
    try {
      s.scheitere(s.laufender() ?? "", "fehler");
      d.log("anzeige_fehler", { vorgang: id, detail });
    } catch {
      // Mehr geht hier nicht. Beim nächsten Start räumt raeumeHaengendeChecksAuf auf.
    }
    return { ok: false, grund: "ki", detail };
  });
  registriere(d.laeufe, schluessel, abbruch, ergebnis);
  return { ok: true, ergebnis };
}

async function schreibeUndPruefe(d: Abhaengigkeiten, v: VorgangAnsicht, original: string, s: LaufSchreiber, signal: AbortSignal): Promise<KaufErgebnis> {
  const id = v.id;
  const bewertung = v.bewertung!;
  const eckdaten = v.eckdaten!;
  const istDemo = v.quelle === "demo";
  // Schaulauf der Demo: nur mit festen Antworten.
  const pause = d.schreiber.name === "attrappe" ? pausenPlan(PLAN.anzeige, d.konfig.demoPauseMs) : {};
  const halte = (key: string): Promise<void> => warte(pause[key] ?? 0, signal);
  const scheitere = (key: string, grund: string, detail: string): KaufErgebnis => {
    s.scheitere(key, grund);
    d.log("anzeige_fehler", { vorgang: id, detail });
    return { ok: false, grund: "ki", detail };
  };
  /** Abbruch durch den Verkäufer: Der Teiltext wird verworfen. Die Zahlung bleibt, er kann neu schreiben lassen. */
  const abgebrochen = (): KaufErgebnis => {
    s.schliesse("abgebrochen");
    d.log("anzeige_abgebrochen", { vorgang: id });
    return { ok: false, grund: "abgebrochen" };
  };

  s.beginne("schreiben");
  const geschrieben = await d.schreiber.schreibe(
    {
      text: original,
      eckdaten,
      bereiche: bewertung.bereiche.map((b) => ({ bereich: b.bereich, punkte: b.punkte, hebel: b.hebel })),
      bilder: bewertung.bilder,
      bildAnzahl: v.bildAnzahl,
      istDemo,
    },
    {
      signal,
      melde: (k) => {
        if (k.art !== "anzeige") return;
        if (k.titelZeichen !== null) s.setzeFakt("schreiben", "Titel", `Titel mit ${k.titelZeichen} Zeichen`);
        if (k.absaetze > 0) s.teil("schreiben", { fertig: k.absaetze - 1, gesamt: 0, name: null });
      },
    },
  );
  // Auch nach einem Abbruch: Was der Aufruf bis dahin gekostet hat, steht im Kostenprotokoll (AK29).
  if (geschrieben.lauf) protokolliereLauf(d, id, "neue_anzeige", geschrieben.lauf);
  if (signal.aborted || (!geschrieben.ok && geschrieben.grund === "abgebrochen")) return abgebrochen();
  // Jemand anderes hat den Lauf beendet (Aufräumen nach einem Neustart): Dann schreibt er nichts mehr.
  if (!s.offen()) return { ok: false, grund: "ki", detail: "Der Lauf wurde von außen beendet." };
  if (!geschrieben.ok) return scheitere("schreiben", geschrieben.grund, geschrieben.detail);
  s.setzeFakt("schreiben", "Titel", `Titel mit ${geschrieben.anzeige.titel.length} Zeichen`);
  s.fakt("schreiben", `${geschrieben.anzeige.absaetze.length} Absätze`);
  s.beende("schreiben");

  s.beginne("gegenpruefen");
  const fehler = pruefeNeueAnzeige(geschrieben.anzeige, { original, bildAnzahl: v.bildAnzahl });
  await halte("gegenpruefen");
  if (signal.aborted) return abgebrochen();
  if (fehler.length > 0) return scheitere("gegenpruefen", "verworfen", fehler.join("; "));
  const anzeige: KiNeueAnzeige = {
    ...geschrieben.anzeige,
    bildreihenfolge: ordneBilder(geschrieben.anzeige.bildreihenfolge, v.bildAnzahl),
  };
  if (anzeige.offene_angaben.length > 0) s.fakt("gegenpruefen", `${anzeige.offene_angaben.length} Lücken zum Ergänzen markiert`);
  s.beende("gegenpruefen");

  // Nachher-Score: dieselbe Prüfung auf dem neuen Text. Die Fotos sind dieselben,
  // deshalb bleibt die Bildwelt wie vorher. Scheitert die Prüfung, gibt es die
  // Anzeige trotzdem, nur ohne Nachher-Score.
  s.beginne("nachher");
  s.teil("nachher", { fertig: 0, gesamt: BEREICH_KEYS.length, name: null });
  const prueftext = alsPrueftext(anzeige, eckdaten);
  const bildwelt = bewertung.bereiche.find((b) => b.bereich === "bildwelt") ?? null;
  let belegt: Belegt | null = null;
  const ohneErgebnis = (grund: string, detail: string): void => {
    d.log("nachher_ohne_ergebnis", { vorgang: id, grund, detail });
    s.fakt("nachher", "Kein verlässliches Ergebnis für den neuen Text. Sie bekommen die Anzeige ohne Punktzahl danach.");
  };
  try {
    const geprueft = await d.pruefer.pruefe(
      { text: prueftext, bilder: [], marktband: findeMarktband(path.join(d.konfig.demoOrdner, "marktband.json"), prueftext), istDemo, zweck: "nachher_check" },
      {
        signal,
        melde: (k) => {
          if (k.art === "bewertung") s.teil("nachher", { fertig: k.fertig, gesamt: BEREICH_KEYS.length, name: k.aktuell ? bereichName(k.aktuell) : null });
        },
      },
    );
    if (geprueft.lauf) protokolliereLauf(d, id, "nachher_check", geprueft.lauf);
    if (signal.aborted || (!geprueft.ok && geprueft.grund === "abgebrochen")) return abgebrochen();
    if (geprueft.ok) {
      const b = pruefeBelege(geprueft.bewertung, { text: prueftext, bildAnzahl: 0, bildweltVonVorher: bildwelt });
      if (b.ok) belegt = b.b;
      else ohneErgebnis(b.grund, b.detail);
    } else {
      ohneErgebnis(geprueft.grund, geprueft.detail);
    }
  } catch (f) {
    if (signal.aborted) return abgebrochen();
    ohneErgebnis("fehler", String(f));
  }
  s.teil("nachher", { fertig: BEREICH_KEYS.length, gesamt: BEREICH_KEYS.length, name: null });
  s.beende("nachher");

  s.beginne("nachher_punktzahl");
  let nachher: Nachher | null = null;
  if (belegt) {
    const r = rechne(belegt, d.konfig.gewichte);
    if (r.ok) nachher = { score: r.a.score, bereiche: r.a.bereiche, nichtBewertet: r.a.nichtBewertet };
    else ohneErgebnis(r.grund, r.detail);
  }
  await halte("nachher_punktzahl");
  if (signal.aborted) return abgebrochen();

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
  s.beende("nachher_punktzahl");
  s.schliesse("fertig");
  d.log("anzeige_fertig", { vorgang: id, score_vorher: bewertung.score, score_nachher: nachher?.score ?? null });
  return { ok: true };
}

/**
 * Der Verkäufer bricht das Schreiben ab (AK29). Der KI-Aufruf endet, der Teiltext wird verworfen.
 * true = Der Lauf steht. Die Zahlung bleibt, der Vorgang steht weiter auf "anzeige_bezahlt".
 */
export async function brichAnzeigeAb(d: Abhaengigkeiten, id: string): Promise<boolean> {
  if (leseZustand(d.db, id) !== "anzeige_bezahlt") return false;
  return (await stoppe(d.laeufe, laufSchluessel("anzeige", id))) === "gestoppt";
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
