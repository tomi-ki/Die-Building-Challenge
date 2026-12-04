import { describe, expect, it } from "vitest";
import {
  neueSchritte,
  pausenPlan,
  PLAN,
  prozent,
  restText,
  restzeit,
  SCHRITT_TEXT,
  teilZeile,
  type Schritt,
} from "../src/domain/fortschritt.js";
import { darfLaufWechseln, LAUF_STATUS, UnerlaubterWechsel, wechsleLauf } from "../src/domain/zustand.js";
import { leseAnzeigeTeil, leseBewertungTeil } from "../src/ki/teilstand.js";
import { liveSatz } from "../src/vorgang/stand.js";
import { demoAntwort, demoNeueAnzeige } from "./hilfe.js";

const T0 = Date.parse("2026-12-03T18:00:00.000Z");
const iso = (ms: number): string => new Date(T0 + ms).toISOString();

/** Schritte eines Plans, die ersten n fertig, der nächste läuft seit `seit` ms. */
function stand(plan: readonly string[], fertig: number, o: { teil?: Schritt["teil"]; seit?: number } = {}): Schritt[] {
  const s = neueSchritte(plan);
  for (let i = 0; i < fertig; i++) Object.assign(s[i]!, { status: "fertig", von: iso(0), bis: iso(0) });
  if (fertig < s.length) Object.assign(s[fertig]!, { status: "laeuft", von: iso(-(o.seit ?? 0)), teil: o.teil ?? null });
  return s;
}

describe("AK30 Status eines Laufs", () => {
  it("endet aus 'läuft' genau einmal: fertig, Fehler oder abgebrochen", () => {
    expect(LAUF_STATUS).toEqual(["laeuft", "fertig", "fehler", "abgebrochen"]);
    for (const ende of ["fertig", "fehler", "abgebrochen"] as const) {
      expect(darfLaufWechseln("laeuft", ende)).toBe(true);
      expect(wechsleLauf("laeuft", ende)).toBe(ende);
    }
  });

  it("ändert sich nach dem Ende nie wieder, auch nicht zurück auf 'läuft'", () => {
    for (const von of ["fertig", "fehler", "abgebrochen"] as const) {
      for (const nach of LAUF_STATUS) expect(darfLaufWechseln(von, nach), `${von} -> ${nach}`).toBe(false);
    }
    expect(darfLaufWechseln("laeuft", "laeuft")).toBe(false);
    expect(() => wechsleLauf("abgebrochen", "fertig")).toThrow(UnerlaubterWechsel);
  });
});

describe("AK25 Schritte", () => {
  it("kennt für jeden Schritt jedes Plans einen Namen und eine Zeile in Klartext", () => {
    for (const [name, plan] of Object.entries(PLAN)) {
      expect(new Set(plan).size, name).toBe(plan.length);
      for (const key of plan) {
        expect(SCHRITT_TEXT[key]?.name.length, key).toBeGreaterThan(5);
        expect(SCHRITT_TEXT[key]?.zeile.length, key).toBeGreaterThan(10);
      }
    }
    expect(PLAN.checkLink.map((k) => SCHRITT_TEXT[k]!.name)).toEqual([
      "Link prüfen",
      "Anzeige lesen",
      "Fotos laden",
      "Fotos aufbereiten",
      "8 Bereiche bewerten",
      "Belege prüfen",
      "Punktzahl rechnen",
    ]);
  });

  it("nennt den Teilschritt mit Zähler und Namen", () => {
    expect(teilZeile("bewerten", { fertig: 2, gesamt: 8, name: "Bildwelt" })).toBe("Bereich 3 von 8: Bildwelt");
    expect(teilZeile("bewerten", { fertig: 0, gesamt: 8, name: "Titel & Headline" })).toBe("Bereich 1 von 8: Titel & Headline");
    // Die KI liest und denkt noch nach: Es entsteht noch kein Bereich, also steht dort auch keiner.
    expect(teilZeile("bewerten", { fertig: 0, gesamt: 8, name: null })).toBeNull();
    expect(teilZeile("bewerten", { fertig: 8, gesamt: 8, name: null })).toBe("Alle 8 Bereiche sind bewertet. Die KI schreibt noch Fragen und Bildliste.");
    expect(teilZeile("fotos_laden", { fertig: 2, gesamt: 14, name: null })).toBe("Foto 3 von 14");
    expect(teilZeile("fotos_laden", { fertig: 14, gesamt: 14, name: null })).toBe("14 von 14 Fotos");
    expect(teilZeile("schreiben", { fertig: 2, gesamt: 0, name: null })).toBe("Absatz 3 entsteht");
    expect(teilZeile("belege", null)).toBeNull();
  });
});

describe("AK30 Satz für Vorleseprogramme", () => {
  const teile: Schritt["teil"][] = [
    null,
    { fertig: 0, gesamt: 0, name: null },
    { fertig: 0, gesamt: 8, name: null },
    { fertig: 3, gesamt: 8, name: null },
    { fertig: 3, gesamt: 8, name: "Bildwelt" },
    { fertig: 8, gesamt: 8, name: null },
  ];

  it("nennt für keinen Schritt und keinen Teilstand „null“ oder „undefined“ und setzt nie zwei Punkte", () => {
    for (const [planName, plan] of Object.entries(PLAN)) {
      for (let n = 0; n < plan.length; n++) {
        for (const teil of teile) {
          const satz = liveSatz(stand(plan, n, { teil }), "laeuft");
          const wo = `${planName}/${plan[n]}/${JSON.stringify(teil)}`;
          expect(satz, wo).not.toMatch(/null|undefined|\.\./);
          expect(satz.startsWith(`Schritt ${n + 1} von ${plan.length}: ${SCHRITT_TEXT[plan[n]!]!.name}.`), wo).toBe(true);
          expect(satz.endsWith("."), wo).toBe(true);
        }
      }
    }
  });

  it("endet ohne Teilstand nach dem Namen des Schritts", () => {
    // Die KI liest noch: Es gibt einen Zähler (0 von 8), aber noch keinen Bereich und damit keine Zeile.
    expect(liveSatz(stand(PLAN.checkLink, 4, { teil: { fertig: 0, gesamt: 8, name: null } }), "laeuft")).toBe("Schritt 5 von 7: 8 Bereiche bewerten.");
    expect(liveSatz(stand(PLAN.anzeige, 2, { teil: { fertig: 0, gesamt: 8, name: null } }), "laeuft")).toBe("Schritt 3 von 4: Neue Anzeige in 8 Bereichen bewerten.");
    expect(liveSatz(stand(PLAN.checkLink, 4, { teil: { fertig: 2, gesamt: 8, name: "Bildwelt" } }), "laeuft")).toBe("Schritt 5 von 7: 8 Bereiche bewerten. Bereich 3 von 8: Bildwelt.");
    expect(liveSatz(stand(PLAN.checkLink, 4, { teil: { fertig: 8, gesamt: 8, name: null } }), "laeuft")).toBe(
      "Schritt 5 von 7: 8 Bereiche bewerten. Alle 8 Bereiche sind bewertet. Die KI schreibt noch Fragen und Bildliste.",
    );
    expect(liveSatz(stand(PLAN.checkLink, 7), "fertig")).toBe("Fertig.");
    expect(liveSatz(neueSchritte(PLAN.checkLink), "laeuft")).toBe("Einen Moment bitte.");
  });
});

describe("AK26 Balken", () => {
  it("steht am Anfang auf 0 und erst mit dem letzten fertigen Schritt auf 100", () => {
    expect(prozent(stand(PLAN.checkLink, 0))).toBe(0);
    expect(prozent(stand(PLAN.checkLink, 6))).toBeLessThan(100);
    expect(prozent(stand(PLAN.checkLink, 7))).toBe(100);
  });

  it("rückt nur vor, wenn ein Schritt fertig ist: Zeit allein bewegt ihn nicht", () => {
    const frisch = prozent(stand(PLAN.checkLink, 4, { seit: 0 }));
    const spaeter = prozent(stand(PLAN.checkLink, 4, { seit: 55_000 }));
    expect(spaeter).toBe(frisch);
    expect(prozent(stand(PLAN.checkLink, 5))).toBeGreaterThan(frisch);
  });

  it("zählt Fotos und Bereiche einzeln", () => {
    const werte = Array.from({ length: 9 }, (_, n) => prozent(stand(PLAN.checkLink, 4, { teil: { fertig: n, gesamt: 8, name: null } })));
    for (let n = 1; n < werte.length; n++) expect(werte[n]!, `Bereich ${n}`).toBeGreaterThan(werte[n - 1]!);
    expect(werte[0]).toBe(prozent(stand(PLAN.checkLink, 4)));
    // Acht fertige Bereiche sind noch nicht der fertige Schritt: Die KI schreibt noch Fragen und Bildliste.
    expect(werte[8]!).toBeLessThanOrEqual(prozent(stand(PLAN.checkLink, 5)));
    // Ein Teilstand ohne bekannte Gesamtzahl (Absätze der neuen Anzeige) bewegt den Balken nicht.
    expect(prozent(stand(PLAN.anzeige, 0, { teil: { fertig: 3, gesamt: 0, name: null } }))).toBe(0);
  });

  it("geht nie rückwärts über die Schritte und bleibt zwischen 0 und 100", () => {
    let vorher = -1;
    for (let n = 0; n <= PLAN.dossier.length; n++) {
      const p = prozent(stand(PLAN.dossier, n));
      expect(p).toBeGreaterThanOrEqual(Math.max(vorher, 0));
      expect(p).toBeLessThanOrEqual(100);
      vorher = p;
    }
  });
});

describe("AK26 Restzeit", () => {
  const erwartet = { link: 100, lesen: 2000, fotos_laden: 6000, fotos_aufbereiten: 2000, bewerten: 40_000, belege: 100, punktzahl: 100 };

  it("zählt die erwartete Dauer aller offenen Schritte zusammen", () => {
    const r = restzeit(stand(PLAN.checkLink, 0), erwartet, T0);
    expect(r).toEqual({ ms: 50_300, ueberzogen: false });
  });

  it("zieht beim laufenden Schritt ab, was schon vergangen ist", () => {
    const r = restzeit(stand(PLAN.checkLink, 4, { seit: 15_000 }), erwartet, T0);
    expect(r).toEqual({ ms: 25_200, ueberzogen: false });
  });

  it("wird nie negativ und meldet, wenn ein Schritt länger dauert als üblich", () => {
    const r = restzeit(stand(PLAN.checkLink, 4, { seit: 90_000 }), erwartet, T0);
    expect(r.ms).toBe(200);
    expect(r.ueberzogen).toBe(true);
    // Knapp über der Erwartung (45 statt 40 Sekunden) ist noch nicht "länger als üblich": Der Satz soll nicht flackern.
    expect(restzeit(stand(PLAN.checkLink, 4, { seit: 45_000 }), erwartet, T0)).toEqual({ ms: 200, ueberzogen: false });
    expect(restzeit(stand(PLAN.checkLink, 4, { seit: 49_500 }), erwartet, T0).ueberzogen).toBe(true);
    expect(restzeit(stand(PLAN.checkLink, 6, { seit: 999_000 }), erwartet, T0).ms).toBe(0);
  });

  it("zählt gleichmäßig herunter und springt nicht, wenn Bereiche fertig werden", () => {
    // Die KI denkt erst nach und schreibt dann schnell. Eine Hochrechnung aus den ersten Bereichen spränge:
    // Deshalb gilt die gemessene Dauer des ganzen Schritts, egal wie viele Bereiche schon fertig sind.
    for (const fertig of [0, 1, 2, 4, 7, 8]) {
      const r = restzeit(stand(PLAN.checkLink, 4, { seit: 30_000, teil: { fertig, gesamt: 8, name: null } }), erwartet, T0);
      expect(r, `${fertig} Bereiche`).toEqual({ ms: 10_200, ueberzogen: false });
    }
  });

  it("ist bei einem fertigen Lauf 0", () => {
    expect(restzeit(stand(PLAN.checkLink, 7), erwartet, T0)).toEqual({ ms: 0, ueberzogen: false });
  });

  it("steht in Worten da, gerundet, nie mit einer negativen Zahl", () => {
    expect(restText({ ms: 21_400, ueberzogen: false })).toBe("noch etwa 20 Sekunden");
    expect(restText({ ms: 12_400, ueberzogen: false })).toBe("noch etwa 10 Sekunden");
    expect(restText({ ms: 48_000, ueberzogen: false })).toBe("noch etwa 50 Sekunden");
    // Die letzten Sekunden zählen einzeln.
    expect(restText({ ms: 7000, ueberzogen: false })).toBe("noch etwa 7 Sekunden");
    expect(restText({ ms: 3000, ueberzogen: false })).toBe("noch etwa 3 Sekunden");
    expect(restText({ ms: 1900, ueberzogen: false })).toBe("gleich fertig");
    expect(restText({ ms: 0, ueberzogen: false })).toBe("gleich fertig");
    expect(restText({ ms: 63_000, ueberzogen: false })).toBe("noch etwa eine Minute");
    expect(restText({ ms: 130_000, ueberzogen: false })).toBe("noch etwa 2 Minuten");
    expect(restText({ ms: 0, ueberzogen: true })).toBe("dauert etwas länger als üblich");
    expect(restText({ ms: 200, ueberzogen: true })).toBe("dauert etwas länger als üblich");
    for (let ms = -5000; ms < 200_000; ms += 1700) expect(restText({ ms, ueberzogen: false })).not.toMatch(/-\d/);
  });
});

describe("AK30 Schaulauf der Demo", () => {
  it("verteilt die Pause auf die Schritte und gibt dem KI-Schritt den größten Teil", () => {
    const p = pausenPlan(PLAN.checkLink, 5000);
    const summe = Object.values(p).reduce((a, b) => a + b, 0);
    expect(summe).toBeGreaterThan(4900);
    expect(summe).toBeLessThanOrEqual(5000);
    expect(p.bewerten).toBeGreaterThan(2500);
    for (const key of PLAN.checkLink) expect(p[key], key).toBeGreaterThan(0);
  });

  it("ist bei 0 aus: Dann wartet kein Schritt", () => {
    expect(Object.values(pausenPlan(PLAN.checkLink, 0)).every((ms) => ms === 0)).toBe(true);
  });
});

describe("AK26 Teilstand der KI aus dem gestreamten Text", () => {
  const voll = JSON.stringify(demoAntwort);
  const bis = (marke: string, nr = 1): string => {
    let stelle = -1;
    for (let i = 0; i < nr; i++) stelle = voll.indexOf(marke, stelle + 1);
    return voll.slice(0, stelle);
  };

  it("weiß vor dem ersten Bereich nichts", () => {
    expect(leseBewertungTeil("")).toEqual({ fertig: 0, aktuell: null, erkannt: [] });
    expect(leseBewertungTeil('{"eckdaten":{"titel":"Freistehendes')).toEqual({ fertig: 0, aktuell: null, erkannt: [] });
  });

  it("zählt einen Bereich erst als fertig, wenn der nächste beginnt", () => {
    const erster = demoAntwort.bereiche[0]!.bereich;
    const dritter = demoAntwort.bereiche[2]!.bereich;
    expect(leseBewertungTeil(bis('"begruendung"', 1))).toMatchObject({ fertig: 0, aktuell: erster });
    expect(leseBewertungTeil(bis('"begruendung"', 3))).toMatchObject({ fertig: 2, aktuell: dritter });
    expect(leseBewertungTeil(bis('"begruendung"', 8))).toMatchObject({ fertig: 7, aktuell: demoAntwort.bereiche[7]!.bereich });
  });

  it("zählt alle 8, sobald die Liste der Bereiche zu ist", () => {
    expect(leseBewertungTeil(bis('"fragen"'))).toMatchObject({ fertig: 8, aktuell: null });
    expect(leseBewertungTeil(voll)).toMatchObject({ fertig: 8, aktuell: null });
  });

  it("liest aus den Eckdaten nur, was erkannt ist, ohne Wert und ohne Urteil", () => {
    // Solange die Eckdaten noch entstehen, steht nichts da. Erst wenn die Bereiche beginnen, sind sie fertig.
    expect(leseBewertungTeil(bis('"bereiche"')).erkannt).toEqual([]);
    const t = leseBewertungTeil(`${bis('"bereiche"')}"bereiche":[`);
    expect(t.erkannt).toEqual(["Ort", "Preis", "Wohnfläche", "Grundstück", "Zimmer", "Baujahr"]);
    const ohnePreis = leseBewertungTeil('{"eckdaten":{"titel":"Haus","ort":null,"preis_eur":null,"wohnflaeche_m2":118,"baujahr":null},"bereiche":[');
    expect(ohnePreis.erkannt).toEqual(["Wohnfläche"]);
  });

  it("lässt sich von einem Zitat nicht täuschen, das wie ein Schlüssel aussieht", () => {
    const boese = '{"eckdaten":{"titel":"x"},"bereiche":[{"bereich":"titel","punkte":3,"begruendung":"Im Text steht \\"bereich\\":\\"story\\" und ],\\"kurzurteil\\": als Zitat';
    expect(leseBewertungTeil(boese)).toMatchObject({ fertig: 0, aktuell: "titel" });
  });

  it("gibt nie Punkte, Begründungen oder Hebel heraus", () => {
    const t = leseBewertungTeil(voll);
    expect(Object.keys(t).sort()).toEqual(["aktuell", "erkannt", "fertig"]);
    expect(JSON.stringify(t)).not.toMatch(/punkte|hebel|begruendung|\d von 10/);
  });

  it("liest bei der neuen Anzeige die Länge des Titels und die Zahl der Absätze", () => {
    const text = JSON.stringify(demoNeueAnzeige);
    expect(leseAnzeigeTeil('{"titel":"Einfamilienhaus in Erf')).toEqual({ titelZeichen: null, absaetze: 0 });
    const mitte = leseAnzeigeTeil(text.slice(0, text.indexOf('"ueberschrift"', text.indexOf('"ueberschrift"') + 1) + 15));
    expect(mitte).toEqual({ titelZeichen: demoNeueAnzeige.titel.length, absaetze: 2 });
    expect(leseAnzeigeTeil(text)).toEqual({ titelZeichen: demoNeueAnzeige.titel.length, absaetze: demoNeueAnzeige.absaetze.length });
  });
});
