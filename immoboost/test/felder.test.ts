import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Eckdaten } from "../src/ki/schema.js";
import {
  annahmenListe,
  baueDossierEingabe,
  dossierTitel,
  feldWert,
  istStrasseMitNummer,
  kuerzeBeschreibung,
  BESCHREIBUNG_MAX,
  ladeNaeherungen,
  RAEUME,
  STUFEN,
  TITEL_PRAEFIX,
  type FeldQuelle,
} from "../src/ph/felder.js";
import { demo, demoAntwort, DEMO } from "./hilfe.js";

const naeherung = ladeNaeherungen(path.join(DEMO, "naeherung-adressen.json"));

const quelle = (o: Partial<FeldQuelle> = {}): FeldQuelle => ({
  eckdaten: demoAntwort.eckdaten,
  text: demo.text,
  strasse: "",
  naeherung,
  jahr: 2026,
  ...o,
});

const mitEckdaten = (o: Partial<Eckdaten>): FeldQuelle => quelle({ eckdaten: { ...demoAntwort.eckdaten, ...o } });
const lies = (text: string, eck: Partial<Eckdaten> = {}) => baueDossierEingabe(quelle({ text, eckdaten: { ...demoAntwort.eckdaten, ...eck } }));
const WOHNUNG: Partial<Eckdaten> = { objektart: "Etagenwohnung", titel: "3-Zimmer-Wohnung" };

describe("AK13 Feldabbildung für die Beispiel-Anzeige", () => {
  const e = baueDossierEingabe(quelle());
  const feld = (key: string) => e.felder.find((f) => f.feld === key);

  it("übernimmt, was in der Anzeige steht, mit Herkunft 'anzeige'", () => {
    expect(e.hindernisse).toEqual([]);
    expect(feld("typ")).toMatchObject({ wert: "Haus", herkunft: "anzeige" });
    expect(feld("subtyp")).toMatchObject({ wert: "einfamilienhaus", herkunft: "anzeige" });
    expect(feld("baujahr")).toMatchObject({ wert: 1978, herkunft: "anzeige" });
    expect(feld("wohnflaeche_m2")).toMatchObject({ wert: 140, herkunft: "anzeige" });
    expect(feld("grundstueck_m2")).toMatchObject({ wert: 620, herkunft: "anzeige" });
    expect(feld("zimmer")).toMatchObject({ wert: 5, herkunft: "anzeige" });
    expect(feld("badezimmer")).toMatchObject({ wert: 2, herkunft: "anzeige" });
    expect(feld("garagen")).toMatchObject({ wert: 1, herkunft: "anzeige" });
    expect(feld("aussenparkplaetze")).toMatchObject({ wert: 1, herkunft: "anzeige" });
    expect(feld("angebotspreis_eur")).toMatchObject({ wert: 485000, herkunft: "anzeige" });
    expect(String(feld("beschreibung")?.wert)).toContain("Freistehendes Einfamilienhaus");
  });

  it("markiert die Adresse als Annahme, wenn die Anzeige keine Straße nennt", () => {
    const adresse = feld("adresse")!;
    expect(adresse.herkunft).toBe("annahme");
    expect(adresse.wert).toBe("Nordhäuser Straße 63, 99089 Erfurt");
    expect(adresse.grund).toContain("keine Straße mit Hausnummer");
    expect(adresse.grund).toContain("nur grob");
  });

  it("setzt beim Haus keinen Garten an: Das Formular kennt dort nur die Grundstücksfläche", () => {
    expect(feld("garten_m2")).toBeUndefined();
  });

  it("setzt Qualität und Zustand auf Stufe 2, nie auf die höchste (Qualität hat 4 Stufen, Zustand 3)", () => {
    for (const raum of RAEUME) {
      expect(feld(`qualitaet_${raum}`)).toMatchObject({ wert: 2, herkunft: "annahme", anzeige: "Stufe 2 von 4 (normal)" });
      expect(feld(`zustand_${raum}`)).toMatchObject({ wert: 2, herkunft: "annahme", anzeige: "Stufe 2 von 3 (gepflegt)" });
      expect(Number(feld(`qualitaet_${raum}`)!.wert)).toBeLessThan(STUFEN.qualitaet);
      expect(Number(feld(`zustand_${raum}`)!.wert)).toBeLessThan(STUFEN.zustand);
      expect(feld(`zustand_${raum}`)!.grund).toContain("nie ohne Beleg");
    }
  });

  it("erfindet nichts, wo die Anzeige schweigt, sondern lässt das Feld leer", () => {
    for (const key of ["sanierungsjahre", "energie_label", "modernisierungsjahr", "balkon_terrasse_m2", "heizungsart"]) {
      expect(feld(key)).toMatchObject({ wert: null, herkunft: "leer" });
    }
    // PriceHubble fragt nur zentral oder dezentral. "Gasheizung" sagt das nicht.
    expect(feld("heizungsart")!.grund).toContain("Gasheizung");
  });

  it("gibt jeder Annahme und jedem leeren Feld einen Grund", () => {
    for (const f of e.felder) {
      if (f.herkunft === "annahme" || f.herkunft === "leer") expect(f.grund.length).toBeGreaterThan(20);
      if (f.herkunft === "leer") expect(f.wert).toBeNull();
      else expect(f.wert).not.toBeNull();
    }
  });

  it("fasst gleiche Annahmen in der Liste zusammen, gesetzte Werte zuerst", () => {
    const liste = annahmenListe(e);
    expect(liste.find((z) => z.namen.includes("Qualität Küche"))).toMatchObject({ anzeige: "Stufe 2 von 4 (normal)" });
    expect(liste.find((z) => z.namen.includes("Qualität Küche"))!.namen).toHaveLength(4);
    expect(liste.find((z) => z.namen.includes("Zustand Küche"))!.namen).toHaveLength(4);
    expect(liste.map((z) => z.herkunft)).toEqual(["annahme", "annahme", "annahme", "leer", "leer", "leer", "leer", "leer"]);
    // Nichts aus der Anzeige taucht in der Annahmenliste auf.
    expect(liste.flatMap((z) => z.namen)).not.toContain("Baujahr");
  });
});

describe("AK13 Adresse", () => {
  it("nimmt die Straße des Verkäufers und markiert sie als seine Angabe", () => {
    const e = baueDossierEingabe(quelle({ strasse: " Am Hang 12 " }));
    expect(e.felder.find((f) => f.feld === "adresse")).toMatchObject({ wert: "Am Hang 12, 99089 Erfurt", herkunft: "verkaeufer" });
    expect(annahmenListe(e).flatMap((z) => z.namen)).not.toContain("Adresse");
  });

  it("erkennt Straße mit Hausnummer und lehnt alles andere ab", () => {
    for (const gut of ["Am Hang 12", "Lindenstr. 4a", "Straße des Friedens 101", "Karl-Marx-Allee 7 b"]) {
      expect(istStrasseMitNummer(gut)).toBe(true);
    }
    for (const schlecht of ["", "Am Hang", "12", "99089 Erfurt", "Am Hang 12, 99089 Erfurt", "<script>1", "Am Hang\n12", "Am Hang\t12", "Am Hang 12\na"]) {
      expect(istStrasseMitNummer(schlecht)).toBe(false);
    }
  });

  it("rät keine Adresse, wenn für die Postleitzahl keine Näherung hinterlegt ist", () => {
    const e = baueDossierEingabe(mitEckdaten({ plz: "01067", ort: "Dresden" }));
    expect(feldWert(e, "adresse")).toBeNull();
    expect(e.hindernisse.join(" ")).toContain("keine Näherung hinterlegt");
  });

  it("nimmt Postleitzahl und Ort nur in sauberer Form in die Adresse", () => {
    const kaputt = baueDossierEingabe(quelle({ strasse: "Am Hang 12", eckdaten: { ...demoAntwort.eckdaten, plz: "99089\nX" } }));
    expect(feldWert(kaputt, "adresse")).toBeNull();
    // Die kaputte Postleitzahl gilt als nicht genannt. Der Verkäufer kann sie nachtragen (fehlt: "ort").
    expect(kaputt.hindernisse.join(" ")).toContain("Adresse unvollständig");
    expect(kaputt.fehlt).toEqual(["ort"]);
    const ort = baueDossierEingabe(quelle({ strasse: "Am Hang 12", eckdaten: { ...demoAntwort.eckdaten, ort: "Erfurt\n\tNord" } }));
    expect(feldWert(ort, "adresse")).toBe("Am Hang 12, 99089 Erfurt Nord");
  });
});

describe("AK13 Pflichtangaben werden nie geraten", () => {
  it("meldet fehlendes Baujahr, fehlende Wohnfläche und fehlende Grundstücksfläche als Hindernis", () => {
    const e = baueDossierEingabe(mitEckdaten({ baujahr: null, wohnflaeche_m2: null, grundstueck_m2: null }));
    expect(feldWert(e, "baujahr")).toBeNull();
    expect(feldWert(e, "wohnflaeche_m2")).toBeNull();
    expect(feldWert(e, "grundstueck_m2")).toBeNull();
    expect(e.hindernisse.map((h) => h.split(" ")[0])).toEqual(["Baujahr", "Wohnfläche", "Grundstücksfläche"]);
  });

  it("verlangt die Grundstücksfläche nur beim Haus", () => {
    const e = lies("3-Zimmer-Wohnung mit Balkon.", { ...WOHNUNG, grundstueck_m2: null });
    expect(e.hindernisse).toEqual([]);
    expect(e.felder.some((f) => f.feld === "grundstueck_m2")).toBe(false);
  });

  it("verwirft ein Baujahr in der Zukunft", () => {
    expect(baueDossierEingabe(mitEckdaten({ baujahr: 2031 })).hindernisse.join(" ")).toContain("Baujahr fehlt");
  });

  it("legt Mehrfamilienhäuser und unklare Objektarten nicht automatisch an", () => {
    const mfh = baueDossierEingabe(mitEckdaten({ objektart: "Mehrfamilienhaus", titel: "MFH mit 6 Einheiten" }));
    expect(mfh.hindernisse.join(" ")).toContain("Mehrfamilienhäuser");
    const unklar = baueDossierEingabe(
      quelle({ eckdaten: { ...demoAntwort.eckdaten, objektart: null, titel: null }, text: "Schönes Objekt in guter Lage." }),
    );
    expect(unklar.hindernisse.join(" ")).toContain("Objektart unklar");
  });
});

describe("AK13 Angaben aus dem Text", () => {
  it("liest Objektart und Subtyp aus dem zuerst genannten, eindeutigen Wort", () => {
    expect(feldWert(lies("x", { objektart: "Eigentumswohnung", titel: "Schöne Wohnung im Zweifamilienhaus" }), "typ")).toBe("Wohnung");
    expect(feldWert(lies("x", { objektart: null, titel: "Wohnung im Mehrfamilienhaus" }), "typ")).toBe("Wohnung");
    expect(feldWert(lies("x", { objektart: "Einfamilienhaus mit Einliegerwohnung" }), "typ")).toBe("Haus");
    expect(feldWert(lies("Reihenmittelhaus in ruhiger Lage.", { objektart: "Reihenhaus", titel: "Reihenmittelhaus" }), "subtyp")).toBe("reihenmittelhaus");
    expect(feldWert(lies("Reihenendhaus mit Garage.", { objektart: "Reihenhaus", titel: "Haus" }), "subtyp")).toBe("reiheneckhaus");
    expect(feldWert(lies("DHH am Stadtrand.", { objektart: "Haus", titel: "Haus" }), "subtyp")).toBe("doppelhaushaelfte");
    // "Reihenhaus" allein reicht nicht: Das Formular will Eck oder Mitte.
    expect(lies("Schönes Reihenhaus.", { objektart: "Reihenhaus", titel: "Reihenhaus" }).felder.some((f) => f.feld === "subtyp")).toBe(false);
    expect(lies("3-Zimmer-Wohnung im Einfamilienhaus-Viertel.", WOHNUNG).felder.some((f) => f.feld === "subtyp")).toBe(false);
  });

  it("zählt Badezimmer nur, wenn die Zahl wirklich dazugehört", () => {
    expect(feldWert(lies("2008 Bad komplett saniert."), "badezimmer")).toBeNull();
    expect(feldWert(lies("32105 Bad Salzuflen, ruhige Lage."), "badezimmer")).toBeNull();
    expect(feldWert(lies("Schlafzimmer: 3\nBadezimmer: 2"), "badezimmer")).toBe(2);
    expect(feldWert(lies("Im Haus: 1 Bad und Gäste-WC."), "badezimmer")).toBe(1);
  });

  it("liest ein Modernisierungsjahr nur, wenn es eindeutig dasteht", () => {
    for (const text of [
      "Das Haus ist unsaniert. 1985 wurde der Zaun gesetzt.",
      "Nicht renoviert, Baujahr 1960.",
      "Saniert, 2000 m² Grundstück.",
      "Renoviert. Preis 199000 €.",
      "Baujahr 1978 renoviert",
      "Saniert 1950.",
      "Saniert 2040.",
    ]) {
      expect(feldWert(lies(text), "modernisierungsjahr")).toBeNull();
    }
    expect(feldWert(lies("Dach und Bad 2015 komplett saniert."), "modernisierungsjahr")).toBe(2015);
    expect(feldWert(lies("Kernsaniert im Jahr 2019."), "modernisierungsjahr")).toBe(2019);
  });

  it("verwechselt Etagenheizung nicht mit Etagen", () => {
    expect(feldWert(lies("Baujahr 1995 Etagenheizung"), "etagen")).toBeNull();
    expect(feldWert(lies("Das Haus hat 2 Etagen."), "etagen")).toBe(2);
  });

  it("nimmt bei der Wohnung nur eine Fläche, die zum Garten gehört", () => {
    expect(feldWert(lies("Wohnung mit Garten, Wohnfläche 80 m².", WOHNUNG), "garten_m2")).toBeNull();
    expect(feldWert(lies("Wintergarten 20 m², Kindergarten um die Ecke.", WOHNUNG), "garten_m2")).toBeNull();
    expect(feldWert(lies("Kein Garten, dafür ein Hof.", WOHNUNG), "garten_m2")).toBeNull();
    expect(feldWert(lies("Erdgeschoss, 80 m² Garten zur Alleinnutzung.", WOHNUNG), "garten_m2")).toBe(80);
    expect(feldWert(lies("Gartenanteil ca. 60 m².", WOHNUNG), "garten_m2")).toBe(60);
  });

  it("erfindet keine Garage und keinen Stellplatz aus einer Verneinung oder einer fremden Zahl", () => {
    const ohne = lies("Keine Garage, kein Stellplatz. Parken an der Straße.");
    expect(feldWert(ohne, "garagen")).toBeNull();
    expect(feldWert(ohne, "aussenparkplaetze")).toBeNull();
    expect(feldWert(lies("Zimmer: 5\nStellplatz: vorhanden"), "aussenparkplaetze")).toBe(1);
    expect(feldWert(lies("Tiefgaragenstellplatz kann gemietet werden."), "aussenparkplaetze")).toBeNull();
    expect(feldWert(lies("2 Garagen und 3 Stellplätze."), "garagen")).toBe(2);
    expect(feldWert(lies("2 Garagen und 3 Stellplätze."), "aussenparkplaetze")).toBe(3);
    expect(feldWert(lies("Doppelgarage am Haus."), "garagen")).toBe(2);
  });

  it("setzt die Heizungsart nur, wenn die Anzeige zentral oder dezentral ausdrücklich nennt", () => {
    expect(feldWert(lies("x", { heizung: "Gas-Zentralheizung" }), "heizungsart")).toBe("zentral");
    expect(feldWert(lies("x", { heizung: "Gasetagenheizung" }), "heizungsart")).toBe("dezentral");
    expect(feldWert(lies("Beheizt wird mit Nachtspeicheröfen.", { heizung: null }), "heizungsart")).toBe("dezentral");
    for (const heizung of ["Gasheizung", "Ölheizung, Gasanschluss liegt in der Straße", "Holzvergaser", "Wärmepumpe"]) {
      expect(lies("x", { heizung }).felder.find((f) => f.feld === "heizungsart")).toMatchObject({ wert: null, herkunft: "leer" });
    }
  });

  it("liest die Energieklasse, wenn sie dasteht", () => {
    expect(feldWert(lies("Energieeffizienzklasse C, Bedarfsausweis."), "energie_label")).toBe("C");
    expect(feldWert(lies("Energieklasse: A+"), "energie_label")).toBe("A+");
  });
});

describe("Beschreibung für das Formular", () => {
  it("lässt einen kurzen Text unverändert", () => {
    expect(kuerzeBeschreibung("  Haus am See.\nMit Garten.  ")).toBe("Haus am See.\nMit Garten.");
  });

  it("kürzt einen langen Text am Zeilenende unter die Grenze des Formulars", () => {
    // Am echten Dash (04.12.2026): 2.000 Zeichen lehnt das Formular ab („Der Text ist zu lang“), höchstens 1.999 gehen.
    const lang = Array.from({ length: 60 }, (_, i) => `Zeile ${i + 1}: ${"Text ".repeat(8).trim()}`).join("\n");
    const kurz = kuerzeBeschreibung(lang);
    expect(BESCHREIBUNG_MAX).toBe(1999);
    expect(kurz.length).toBeLessThanOrEqual(BESCHREIBUNG_MAX);
    expect(kurz.length).toBeGreaterThan(BESCHREIBUNG_MAX * 0.6);
    expect(lang.startsWith(kurz)).toBe(true);
    expect(lang[kurz.length]).toBe("\n");
  });

  it("schneidet hart, wenn es weit und breit kein Zeilen- oder Satzende gibt", () => {
    expect(kuerzeBeschreibung("x".repeat(5000)).length).toBe(BESCHREIBUNG_MAX);
  });

  it("legt die gekürzte Fassung in die Eingabe und sagt es", () => {
    const e = lies(`Freistehendes Einfamilienhaus.\n${"Noch ein Satz zur Lage. ".repeat(200)}`);
    const f = e.felder.find((x) => x.feld === "beschreibung")!;
    expect(String(f.wert).length).toBeLessThanOrEqual(BESCHREIBUNG_MAX);
    expect(f.grund).toContain("gekürzt");
  });

  it("lässt die Zeilen des Portals weg und sagt es (AK53)", () => {
    const e = lies("Freistehendes Einfamilienhaus.\nMit Garten.\nAnbieter-Objekt-ID: 360294\nDas Portal ist weder Anbieter noch Vermittler der Immobilie.");
    const f = e.felder.find((x) => x.feld === "beschreibung")!;
    expect(f.wert).toBe("Freistehendes Einfamilienhaus.\nMit Garten.");
    expect(f.grund).toContain("ohne die Zeilen des Portals");
    expect(lies("Freistehendes Einfamilienhaus.").felder.find((x) => x.feld === "beschreibung")!.grund).toContain("unverändert");
  });
});

describe("Titel des Dossiers", () => {
  it("beginnt mit dem Präfix, an dem das Skript sein eigenes Dossier erkennt, und passt in 60 Zeichen", () => {
    const titel = dossierTitel("AbCdEfGh12345678901234");
    expect(titel).toBe(`${TITEL_PRAEFIX} AbCdEfGh`);
    expect(titel.length).toBeLessThanOrEqual(60);
  });
});
