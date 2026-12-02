import { describe, expect, it } from "vitest";
import { filtereBildliste, filtereFragen } from "../src/domain/belege.js";
import { istMindestens } from "../src/domain/zustand.js";
import type { MarktbandTreffer } from "../src/ki/pruefer.js";
import { baueReport, preisSaetze, vergleichePreis } from "../src/report/report.js";
import { werteAus } from "../src/vorgang/auswertung.js";
import type { BewertungAnsicht } from "../src/vorgang/dienst.js";
import { demo, demoAntwort, gleicheGewichte } from "./hilfe.js";

const band: MarktbandTreffer = {
  ort: "Erfurt",
  objektart: "Haus zum Kauf",
  eur_m2_p25: 3270,
  eur_m2_median: 3748,
  eur_m2_p75: 4370,
  anzahl: 10,
  stand: "30.11.2026",
  quelle: "eigene Erhebung",
};

function demoAnsicht(aendere?: (a: BewertungAnsicht) => void): BewertungAnsicht {
  const r = werteAus(demoAntwort, { text: demo.text, bildAnzahl: demo.bilder.length, gewichte: gleicheGewichte() });
  if (!r.ok) throw new Error("Demo-Antwort ungültig");
  const a: BewertungAnsicht = {
    ...structuredClone(r.a),
    kurzurteil: demoAntwort.kurzurteil,
    marktband: band,
    pruefer: "claude",
    erstelltAm: "2026-12-03T00:00:00.000Z",
  };
  aendere?.(a);
  return a;
}

describe("Preisvergleich", () => {
  const e = demoAntwort.eckdaten;

  it("rechnet den Preis je m² und ordnet ihn ins Marktband ein", () => {
    const p = vergleichePreis(e, band);
    expect(Math.round(p.eurM2!)).toBe(3464);
    expect(p.lage).toBe("im");
    expect(p.zumMedianProzent).toBe(-8);
    expect(preisSaetze(p).at(-1)).toBe("Ihr Preis liegt in diesem Band, 8 % unter dem mittleren Wert.");
  });

  it("erkennt Preise unter und über dem Band", () => {
    expect(vergleichePreis({ ...e, preis_eur: 420_000 }, band).lage).toBe("unter");
    const teuer = vergleichePreis({ ...e, preis_eur: 700_000 }, band);
    expect(teuer.lage).toBe("ueber");
    expect(preisSaetze(teuer).at(-1)).toBe("Ihr Preis liegt über diesem Band, 33 % über dem mittleren Wert.");
  });

  it("behauptet nichts, wenn Preis, Fläche oder Marktband fehlen", () => {
    expect(preisSaetze(vergleichePreis({ ...e, wohnflaeche_m2: null }, band))).toEqual([
      "Preis oder Wohnfläche fehlen in der Anzeige. Ohne beide Angaben lässt sich kein Preis je m² rechnen.",
    ]);
    const ohneBand = vergleichePreis(e, null);
    expect(ohneBand.lage).toBeNull();
    expect(preisSaetze(ohneBand)).toEqual([
      "Ihr Preis entspricht 3.464 € je m² Wohnfläche.",
      "Für diesen Ort ist kein Marktvergleich hinterlegt.",
    ]);
  });
});

describe("Report", () => {
  it("teilt die Bereiche in Stärken ab 7 Punkten und Lücken, Hebel zuerst", () => {
    const r = baueReport(demoAntwort.eckdaten, demoAnsicht());
    expect(r.staerken.map((b) => b.bereich)).toEqual(["preis"]);
    expect(r.nurRelativStark).toBe(false);
    expect(r.luecken.map((b) => b.bereich)).toEqual(["titel", "unterlagen", "bildwelt", "vertrauen", "story", "kanal", "hard_facts"]);
    expect(r.bereiche).toHaveLength(8);
    expect(r.fragen).toHaveLength(6);
    expect(r.eckdaten.find((z) => z.name === "Angaben aus dem Energieausweis")?.wert).toBeNull();
    expect(r.eckdaten.find((z) => z.name === "Preis")?.wert).toBe("485.000 €");
  });

  it("nennt den relativ stärksten Bereich, wenn keiner 7 Punkte erreicht, und zählt ihn nicht doppelt", () => {
    const r = baueReport(
      demoAntwort.eckdaten,
      demoAnsicht((a) => {
        a.bereiche.find((b) => b.bereich === "preis")!.punkte = 6;
      }),
    );
    expect(r.nurRelativStark).toBe(true);
    expect(r.staerken).toHaveLength(1);
    expect(r.staerken[0]!.punkte).toBe(6);
    expect(r.luecken).toHaveLength(7);
    expect(r.luecken).not.toContain(r.staerken[0]);
  });

  it("schreibt nicht bewertete Bereiche und die Demo-Antwort in die Grenzen", () => {
    const r = baueReport(
      demoAntwort.eckdaten,
      demoAnsicht((a) => {
        a.nichtBewertet = ["bildwelt"];
        a.bereiche = a.bereiche.filter((b) => b.bereich !== "bildwelt");
        a.pruefer = "attrappe";
      }),
    );
    expect(r.grenzen[0]).toContain("festen Beispielantwort");
    expect(r.grenzen[1]).toContain("Nicht bewertet: Bildwelt.");
    expect(r.bereiche).toHaveLength(7);
  });
});

describe("Fragen und Bildliste", () => {
  const k = { text: demo.text, bildAnzahl: 8 };

  it("behält nur Fragen mit gültigem Beleg, höchstens sechs, keine doppelt", () => {
    const fragen = [
      ...demoAntwort.fragen,
      { frage: "Wie hoch ist die Grundsteuer im Jahr?", beleg: { art: "zitat" as const, inhalt: "Grundsteuer 412 € im Jahr" } },
      { frage: "Gibt es ein Foto der Küche?", beleg: { art: "motiv_fehlt" as const, inhalt: "Küche" } },
      { frage: "Kurz?", beleg: { art: "fehlt" as const, inhalt: "Keller" } },
    ];
    expect(filtereFragen(fragen, k)).toEqual(demoAntwort.fragen);
    expect(filtereFragen([...demoAntwort.fragen, ...demoAntwort.fragen], k)).toHaveLength(6);
    const erfunden = [{ frage: "Warum ist das Dach undicht?", beleg: { art: "zitat" as const, inhalt: "Das Dach ist undicht" } }];
    expect(filtereFragen(erfunden, k)).toEqual([]);
  });

  it("behält je Bildnummer einen Eintrag und nur Nummern, die es gibt", () => {
    const liste = [
      { nummer: 2, motiv: "Garten" },
      { nummer: 1, motiv: "Außenansicht" },
      { nummer: 2, motiv: "doppelt" },
      { nummer: 9, motiv: "gibt es nicht" },
      { nummer: 3, motiv: "" },
    ];
    expect(filtereBildliste(liste, 3)).toEqual([
      { nummer: 1, motiv: "Außenansicht" },
      { nummer: 2, motiv: "Garten" },
    ]);
  });
});

describe("Stufen der Treppe", () => {
  it("vergleicht Zustände in der Reihenfolge der Treppe", () => {
    expect(istMindestens("report_fertig", "report_fertig")).toBe(true);
    expect(istMindestens("anzeige_fertig", "report_fertig")).toBe(true);
    expect(istMindestens("mail_offen", "report_fertig")).toBe(false);
    expect(istMindestens("bestaetigt", "report_fertig")).toBe(false);
    expect(istMindestens("kein_ergebnis", "geprueft")).toBe(false);
    expect(istMindestens("kein_ergebnis", "eingegeben")).toBe(false);
  });
});
