import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ladePreisAnnahmen } from "../src/config.js";
import { empfehlePreis, pruefeMarktwert, type PreisAnnahmen } from "../src/domain/preisempfehlung.js";
import { baueBefund } from "../src/dossier/befund.js";
import { baueUnterlagen, STAND_TEXT } from "../src/dossier/unterlagen.js";
import { baueVermarktungsplan } from "../src/dossier/vermarktung.js";
import { dossierMail } from "../src/mail/vorlagen.js";
import type { MarktbandTreffer } from "../src/ki/pruefer.js";
import type { KiBildInfo } from "../src/ki/schema.js";
import { ladeAnzeigentext, ladeVorgang } from "../src/vorgang/dienst.js";
import { ladeDossier, nimmHandPdf, setzeLetzteSeite, setzeMarktwert } from "../src/vorgang/dossier.js";
import { gibFrei } from "../src/vorgang/freigabe.js";
import { ladeNeueAnzeige } from "../src/vorgang/kauf.js";
import { baueApp, besuche, bisDossierEntwurf, bisReport, demo, demoAntwort, falschesPdf, falscherTreiber, formular, meldeAn, testPdf, WURZEL } from "./hilfe.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-me-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

const ANNAHMEN: PreisAnnahmen = { verhandlungspufferProzent: 5, rundungEur: 1000 };
const ERFURT: MarktbandTreffer = {
  ort: "Erfurt",
  objektart: "Haus zum Kauf",
  eur_m2_p25: 3270,
  eur_m2_median: 3748,
  eur_m2_p75: 4370,
  anzahl: 10,
  stand: "30.11.2026",
  quelle: "Test",
};
const FLAECHE = { m2: 140, herkunft: "anzeige" as const };

async function start() {
  const pdf = falschesPdf();
  const a = baueApp({ ordner, pdf, treiber: falscherTreiber() });
  const s = await bisDossierEntwurf(a);
  const pruefer = await meldeAn(a.app, "pruefer");
  return { a, pdf, pruefer, ...s };
}

type Aufbau = ReturnType<typeof baueApp>;

async function sende(a: Aufbau, cookies: string, id: string, pfad: string, felder: Record<string, string> = {}) {
  const { token, html } = await besuche(a.app, `/pruefer/${id}`, cookies);
  const stand = /name="stand" value="([^"]+)"/.exec(html)?.[1];
  return a.app.request(`/pruefer/${id}/${pfad}`, {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, ...(stand ? { stand } : {}), ...felder }),
  });
}

function befundFuer(a: Aufbau, id: string, o: { echtesPdf?: boolean } = {}) {
  const v = ladeVorgang(a.db, id)!;
  const dossier = ladeDossier(a.teile, id)!;
  return baueBefund({
    eckdaten: v.eckdaten,
    bewertung: v.bewertung!,
    neueAnzeige: ladeNeueAnzeige(a.teile, id),
    eingabe: dossier.eingabe,
    gewichte: a.konfig.gewichte,
    kapitalbindungProzentPa: 4,
    text: ladeAnzeigentext(a.db, id)!,
    marktwert: dossier.marktwert,
    echtesPdf: o.echtesPdf ?? false,
    preisAnnahmen: a.konfig.preisempfehlung,
  });
}

describe("AK22 Preisempfehlung", () => {
  it("liest die Rechenannahmen aus konfig/dossier.json", () => {
    expect(ladePreisAnnahmen()).toEqual(ANNAHMEN);
    const roh = JSON.parse(readFileSync(path.join(WURZEL, "konfig", "dossier.json"), "utf8")) as { preisempfehlung: Record<string, number> };
    expect(roh.preisempfehlung).toEqual({ verhandlungspuffer_prozent: 5, rundung_eur: 1000 });
  });

  it("rechnet aus dem Marktwert des Prüfers: Startpreis mit Puffer, Spanne, Spielraum, Abstand zur Anzeige", () => {
    const r = empfehlePreis({
      echtesPdf: true,
      marktwert: { wertEur: 500_000, untenEur: 460_000, obenEur: 540_000 },
      marktband: ERFURT,
      wohnflaeche: FLAECHE,
      anzeigePreisEur: 485_000,
      annahmen: ANNAHMEN,
    });
    expect(r).toMatchObject({
      ok: true,
      quelle: "pricehubble",
      startpreisEur: 525_000,
      spanneVonEur: 483_000,
      spanneBisEur: 567_000,
      abschlussEur: 500_000,
      spielraumEur: 25_000,
      anzeige: { preisEur: 485_000, abstandProzent: -8, lage: "in" },
    });
  });

  it("rechnet ohne echtes PDF aus dem Marktband je m² mal Wohnfläche und sagt das", () => {
    const r = empfehlePreis({ echtesPdf: false, marktwert: null, marktband: ERFURT, wohnflaeche: FLAECHE, anzeigePreisEur: 485_000, annahmen: ANNAHMEN });
    // 140 m² × 3.748 € = 524.720 €, gerundet 525.000 €. Das Marktband sind Angebotspreise: kein Aufschlag obendrauf.
    expect(r).toMatchObject({
      ok: true,
      quelle: "marktband",
      grundlage: { wertEur: 524_720, untenEur: 457_800, obenEur: 611_800 },
      startpreisEur: 525_000,
      spanneVonEur: 458_000,
      spanneBisEur: 612_000,
      abschlussEur: 500_000,
      spielraumEur: 25_000,
      anzeige: { abstandProzent: -8, lage: "in" },
    });
  });

  it("ordnet den Preis der Anzeige ein: unter, in, über der Spanne, und ohne Preis gar nicht", () => {
    const mit = (preis: number | null) =>
      empfehlePreis({ echtesPdf: false, marktwert: null, marktband: ERFURT, wohnflaeche: FLAECHE, anzeigePreisEur: preis, annahmen: ANNAHMEN });
    expect(mit(400_000)).toMatchObject({ anzeige: { lage: "unter", abstandProzent: -24 } });
    expect(mit(700_000)).toMatchObject({ anzeige: { lage: "ueber", abstandProzent: 33 } });
    expect(mit(null)).toMatchObject({ ok: true, anzeige: null });
  });

  it("erfindet nie eine Zahl: Fehlt die Grundlage, steht dort, was fehlt", () => {
    const basis = { marktband: ERFURT, wohnflaeche: FLAECHE, anzeigePreisEur: 485_000, annahmen: ANNAHMEN };
    // Echtes PDF, aber der Prüfer hat noch nichts eingetragen: kein Ausweichen auf das Marktband.
    expect(empfehlePreis({ ...basis, echtesPdf: true, marktwert: null })).toEqual({ ok: false, quelle: "pricehubble", fehlt: ["marktwert"] });
    expect(empfehlePreis({ ...basis, echtesPdf: false, marktwert: null, marktband: null })).toEqual({ ok: false, quelle: "marktband", fehlt: ["marktband"] });
    expect(empfehlePreis({ ...basis, echtesPdf: false, marktwert: null, marktband: null, wohnflaeche: null })).toEqual({
      ok: false,
      quelle: "marktband",
      fehlt: ["marktband", "wohnflaeche"],
    });
  });

  it("prüft die Eingabe des Prüfers: ganze Euro, unten ≤ Wert ≤ oben", () => {
    expect(pruefeMarktwert({ wert: "512.000", unten: "470000", oben: "548.000 €" })).toEqual({
      ok: true,
      marktwert: { wertEur: 512_000, untenEur: 470_000, obenEur: 548_000 },
    });
    expect(pruefeMarktwert({ wert: "512.000", unten: "520.000", oben: "548.000" })).toEqual({ ok: false, grund: "reihenfolge" });
    expect(pruefeMarktwert({ wert: "560.000", unten: "470.000", oben: "548.000" })).toEqual({ ok: false, grund: "reihenfolge" });
    expect(pruefeMarktwert({ wert: "", unten: "470.000", oben: "548.000" })).toEqual({ ok: false, grund: "zahl" });
    expect(pruefeMarktwert({ wert: "512,5", unten: "470.000", oben: "548.000" })).toEqual({ ok: false, grund: "zahl" });
    expect(pruefeMarktwert({ wert: "512", unten: "470", oben: "548" })).toEqual({ ok: false, grund: "bereich" });
  });

  it("steht im Dossier mit Formel und Kennzeichnung, in der Demo aus dem Marktband", async () => {
    const { a, id, pdf, pruefer } = await start();
    expect((await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).status).toBe(200);
    const html = pdf.dossier();
    expect(html).toContain("Preisempfehlung");
    expect(html).toContain("525.000 €");
    expect(html).toContain("458.000 €");
    expect(html).toContain("612.000 €");
    expect(html).toContain("140 m² × 3.748 €");
    expect(html).toContain("Schätzung, kein Verkehrswertgutachten");
    expect(html).toContain("Rechnung aus dem Marktband");
    expect(html).toContain("8 % unter dem empfohlenen Angebotspreis");
    // In der Demo ist Teil 2 ein Platzhalter: Der Prüfer trägt nichts ein und kann trotzdem freigeben.
    const seite = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(seite).not.toContain(`action="/pruefer/${id}/marktwert"`);
    expect((await sende(a, pruefer, id, "freigeben")).status).toBe(303);
  });

  it("verlangt bei einem echten PriceHubble-PDF die drei Werte vor der Freigabe", async () => {
    const { a, id, pdf, pruefer } = await start();
    expect(await nimmHandPdf(a.teile, id, await testPdf(4))).toEqual({ ok: true });
    expect(await gibFrei(a.teile, id, "x")).toEqual({ ok: false, grund: "marktwert_fehlt" });
    const ohne = await sende(a, pruefer, id, "freigeben");
    expect(ohne.status).toBe(422);
    expect(await ohne.text()).toContain("Marktwert");

    // Die Vorschau gibt es trotzdem. Der Baustein nennt keine Zahl, sondern was fehlt.
    await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    expect(pdf.dossier()).toContain("Es fehlt: der Marktwert");
    expect(pdf.dossier()).not.toContain("525.000 €");

    const seite = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(seite).toContain(`action="/pruefer/${id}/marktwert"`);
    const falsch = await sende(a, pruefer, id, "marktwert", { wert: "500.000", unten: "540.000", oben: "460.000" });
    expect(falsch.status).toBe(422);
    expect(await falsch.text()).toContain("untere Grenze");
    expect(ladeDossier(a.teile, id)!.marktwert).toBeNull();

    expect((await sende(a, pruefer, id, "marktwert", { wert: "500.000", unten: "460.000", oben: "540.000" })).status).toBe(303);
    // AK31: Dazu gehört bei einem echten PDF die Entscheidung zur letzten Seite.
    expect((await sende(a, pruefer, id, "letzte-seite", { wahl: "entfernen" })).status).toBe(303);
    expect(ladeDossier(a.teile, id)!.marktwert).toMatchObject({ wertEur: 500_000, untenEur: 460_000, obenEur: 540_000, durch: "Prüfer im Team" });
    await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    const html = pdf.dossier();
    expect(html).toContain("525.000 €");
    expect(html).toContain("500.000 € × (1 + 5 %)");
    expect(html).toContain("Grundlage ist die Marktwertschätzung für Ihr Objekt");
    expect(html).toContain("Geschätzter Marktwert");
    expect(html).not.toMatch(/pricehubble/i);
    expect(html).not.toContain("Rechnung aus dem Marktband");
    expect((await sende(a, pruefer, id, "freigeben")).status).toBe(303);
  });

  it("lässt die Werte verfallen, wenn ein neues PriceHubble-PDF kommt, und nimmt sie nur beim Entwurf an", async () => {
    const { a, id } = await start();
    // Teil 2 stammt hier von der nachgebauten Seite: Dort gibt es keinen Marktwert einzutragen.
    expect(setzeMarktwert(a.teile, id, "x", { wert: "500.000", unten: "460.000", oben: "540.000" })).toEqual({ ok: false, grund: "nachbau" });
    await nimmHandPdf(a.teile, id, await testPdf(4));
    expect(setzeMarktwert(a.teile, id, "x", { wert: "500.000", unten: "460.000", oben: "540.000" })).toEqual({ ok: true });
    await nimmHandPdf(a.teile, id, await testPdf(5));
    expect(ladeDossier(a.teile, id)!.marktwert).toBeNull();
    expect(setzeMarktwert(a.teile, id, "x", { wert: "500.000", unten: "460.000", oben: "540.000" })).toEqual({ ok: true });
    expect(setzeLetzteSeite(a.teile, id, "x", "entfernen")).toEqual({ ok: true });
    expect((await gibFrei(a.teile, id, "x")).ok).toBe(true);
    expect(setzeMarktwert(a.teile, id, "x", { wert: "1.000.000", unten: "900.000", oben: "1.100.000" })).toEqual({ ok: false, grund: "zustand" });
  });
});

describe("AK23 Unterlagen-Checkliste", () => {
  const keys = (typ: "Haus" | "Wohnung" | null, text = demo.text) => baueUnterlagen({ text, typ, bilder: [] }).zeilen.map((z) => z.key);

  it("hängt von der Objektart ab: 8 Unterlagen beim Haus, 11 bei der Wohnung", () => {
    expect(keys("Haus")).toEqual(["energieausweis", "grundbuch", "grundriss", "flurkarte", "wohnflaeche", "bauunterlagen", "modernisierung", "kosten"]);
    expect(keys("Wohnung")).toEqual([...keys("Haus"), "teilungserklaerung", "protokolle", "hausgeld"]);
    expect(keys(null)).toEqual(keys("Haus"));
  });

  it("meldet für die Beispiel-Anzeige alles als nicht genannt, ohne Beleg", () => {
    const u = baueUnterlagen({ text: demo.text, typ: "Haus", bilder: demoAntwort.bilder });
    expect(u.zeilen.every((z) => z.stand === "nicht_genannt" && z.beleg === null)).toBe(true);
    expect(u.genannt).toBe(0);
  });

  it("belegt jede genannte Unterlage mit einem wörtlichen Zitat aus der Anzeige", () => {
    const text =
      "Schönes Haus am Stadtrand.\nEnergieausweis liegt vor, Energieklasse D. Einen Grundriss schicken wir gern zu.\nGrundbuchauszug und Flurkarte sind aktuell. Die Rechnungen der Dachsanierung 2015 liegen bei. Grundsteuer 412 € im Jahr.";
    const u = baueUnterlagen({ text, typ: "Haus", bilder: [] });
    const genannt = u.zeilen.filter((z) => z.stand === "genannt");
    expect(genannt.map((z) => z.key)).toEqual(["energieausweis", "grundbuch", "grundriss", "flurkarte", "modernisierung", "kosten"]);
    for (const z of genannt) {
      expect(z.beleg?.art).toBe("zitat");
      expect(text).toContain(z.beleg!.inhalt);
      expect(z.beleg!.inhalt.length).toBeGreaterThan(8);
    }
    expect(u.zeilen.find((z) => z.key === "wohnflaeche")).toMatchObject({ stand: "nicht_genannt", beleg: null });
    expect(u.genannt).toBe(6);
  });

  it("nennt eine Unterlage nicht genannt, nur weil ein ähnliches Wort fällt", () => {
    const u = baueUnterlagen({ text: "Großes Grundstück, guter Grundschnitt, Wohnfläche 120 m². Hausgeld fällt nicht an.", typ: "Haus", bilder: [] });
    expect(u.zeilen.filter((z) => z.stand !== "nicht_genannt")).toEqual([]);
  });

  it("erkennt, wenn die Anzeige selbst sagt, dass eine Unterlage noch fehlt", () => {
    for (const text of ["Der Energieausweis ist in Arbeit.", "Ein Energieausweis liegt noch nicht vor.", "Energieausweis wird nachgereicht", "Leider kein Grundriss vorhanden, Energieausweis beantragt."]) {
      const z = baueUnterlagen({ text, typ: "Haus", bilder: [] }).zeilen.find((x) => x.key === "energieausweis")!;
      expect(z.stand, text).toBe("verneint");
      expect(text).toContain(z.beleg!.inhalt);
    }
    const u = baueUnterlagen({ text: "Leider kein Grundriss vorhanden, Energieausweis beantragt.", typ: "Haus", bilder: [] });
    expect(u.zeilen.find((x) => x.key === "grundriss")!.stand).toBe("verneint");
  });

  it("nimmt einen Grundriss auch aus der Bildliste, mit Bildnummer als Beleg", () => {
    const bilder: KiBildInfo[] = [
      { nummer: 1, motiv: "Außenansicht", qualitaet: "gut", hinweis: "" },
      { nummer: 4, motiv: "Grundriss Erdgeschoss", qualitaet: "mittel", hinweis: "" },
    ];
    const z = baueUnterlagen({ text: demo.text, typ: "Haus", bilder }).zeilen.find((x) => x.key === "grundriss")!;
    expect(z).toMatchObject({ stand: "genannt", beleg: { art: "bild", inhalt: "4" } });
  });

  it("behauptet nie „vorhanden“: Die Stände heißen genannt, noch nicht da, nicht genannt", () => {
    expect(STAND_TEXT).toEqual({ genannt: "in der Anzeige genannt", verneint: "laut Anzeige noch nicht da", nicht_genannt: "nicht genannt" });
  });

  it("steht im Dossier mit allen Zeilen der Objektart", async () => {
    const { a, id, pdf, pruefer } = await start();
    await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    const html = pdf.dossier();
    expect(html).toContain("Unterlagen-Checkliste");
    for (const name of ["Energieausweis", "Grundbuchauszug", "Grundriss", "Flurkarte", "Wohnflächenberechnung", "Baubeschreibung oder Baugenehmigung", "Nachweise zu Modernisierungen", "Grundsteuer und Nebenkosten"]) {
      expect(html).toContain(name);
    }
    expect(html).not.toContain("Teilungserklärung");
    expect(html).toContain("nicht genannt");
    expect(html).toContain("0 von 8");
  });
});

describe("AK24 Vermarktungsplan", () => {
  it("leitet die Zielgruppe aus Eckdaten und belegten Merkmalen her, jeder Grund mit Beleg", async () => {
    const { a, id } = await start();
    const plan = befundFuer(a, id).vermarktung;
    expect(plan.zielgruppen.length).toBeGreaterThanOrEqual(1);
    expect(plan.zielgruppen.length).toBeLessThanOrEqual(2);
    expect(plan.zielgruppen[0]!.name).toBe("Familien mit Kindern");
    const gruende = plan.zielgruppen.flatMap((z) => z.gruende);
    expect(gruende.length).toBeGreaterThanOrEqual(3);
    for (const g of gruende) {
      expect(g.text.length).toBeGreaterThan(5);
      if (g.beleg.art === "zitat") expect(demo.text).toContain(g.beleg.inhalt);
      else expect(g.beleg.inhalt.length).toBeGreaterThan(3);
    }
    expect(gruende.some((g) => g.beleg.art === "zitat" && g.beleg.inhalt.includes("Schule"))).toBe(true);
    expect(gruende.some((g) => g.beleg.art === "eckdaten" && g.beleg.inhalt.includes("5 Zimmer"))).toBe(true);
  });

  it("sagt offen, wenn sich keine Zielgruppe herleiten lässt", () => {
    const plan = baueVermarktungsplan({
      typ: null,
      eckdaten: { ...demoAntwort.eckdaten, zimmer: null, wohnflaeche_m2: null, grundstueck_m2: null },
      text: "Objekt zu verkaufen. Preis auf Anfrage.",
      bilder: [],
      fragen: [],
      verkaufskiller: [],
      unterlagen: baueUnterlagen({ text: "", typ: null, bilder: [] }),
      neueAnzeigeTitel: null,
      kapitalMonatEur: null,
    });
    expect(plan.zielgruppen).toEqual([]);
    expect(plan.zielgruppeFehlt).toContain("keine Zielgruppe");
  });

  it("baut die Foto-Liste aus der Bildbewertung: vorhanden mit Bildnummern, neu aufnehmen, fehlt", () => {
    const bilder: KiBildInfo[] = [
      { nummer: 1, motiv: "Außenansicht", qualitaet: "mittel", hinweis: "grauer Himmel" },
      { nummer: 2, motiv: "Außenansicht", qualitaet: "schwach", hinweis: "fast dieselbe Aufnahme" },
      { nummer: 3, motiv: "Badezimmer mit Wanne", qualitaet: "schwach", hinweis: "dunkel" },
    ];
    const plan = baueVermarktungsplan({
      typ: "Haus",
      eckdaten: demoAntwort.eckdaten,
      text: demo.text,
      bilder,
      fragen: [],
      verkaufskiller: [],
      unterlagen: baueUnterlagen({ text: demo.text, typ: "Haus", bilder }),
      neueAnzeigeTitel: null,
      kapitalMonatEur: null,
    });
    const motiv = (name: string) => plan.fotos.find((f) => f.name === name)!;
    expect(motiv("Außenansicht")).toMatchObject({ stand: "vorhanden", bilder: [{ nummer: 1 }, { nummer: 2 }] });
    expect(motiv("Bad")).toMatchObject({ stand: "schwach", bilder: [{ nummer: 3 }] });
    expect(motiv("Küche")).toMatchObject({ stand: "fehlt", bilder: [] });
    expect(motiv("Wohnzimmer").stand).toBe("fehlt");
    // Garten, Terrasse und Garage nennt die Anzeige: Dann gehören sie auf die Liste.
    expect(plan.fotos.map((f) => f.name)).toEqual(expect.arrayContaining(["Garten", "Terrasse oder Balkon", "Garage oder Stellplatz", "Grundriss"]));
    expect(plan.fotosOhneBilder).toBe(false);
  });

  it("enthält den Ablauf der Besichtigung mit den Fragen dieser Anzeige und einen Zeitplan über vier Wochen", async () => {
    const { a, id } = await start();
    const b = befundFuer(a, id);
    const plan = b.vermarktung;
    expect(plan.besichtigung.length).toBeGreaterThanOrEqual(5);
    expect(plan.besichtigungFragen).toEqual(b.report.fragen.map((f) => f.frage));
    expect(plan.wochen.map((w) => w.woche)).toEqual([1, 2, 3, 4]);
    expect(plan.wochen.every((w) => w.punkte.length >= 2)).toBe(true);
    const woche1 = plan.wochen[0]!.punkte.join(" ");
    // Die Aufgaben der ersten Woche kommen aus den Lücken dieser Anzeige.
    for (const k of b.verkaufskiller) expect(woche1).toContain(k.hebel);
    expect(woche1).toContain("Küche");
    expect(woche1).toContain("Energieausweis");
    expect(plan.wochen[3]!.punkte.join(" ")).toContain("1.617 €");
  });

  it("steht im Dossier: Zielgruppe, Foto-Liste, Besichtigung, vier Wochen", async () => {
    const { a, id, pdf, pruefer } = await start();
    await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    const html = pdf.dossier();
    expect(html).toContain("Vermarktungsplan");
    expect(html).toContain("Familien mit Kindern");
    expect(html).toContain("Foto-Liste");
    expect(html).toContain("So läuft eine Besichtigung");
    for (const n of [1, 2, 3, 4]) expect(html).toContain(`Woche ${n}`);
    expect(html).not.toContain("<script");
  });
});

describe("Auftritt: die Einschätzung, die sonst ein Makler macht", () => {
  const ZEILE = "Einschätzung, die sonst ein Makler macht";

  it("steht auf Deckblatt und im Inhaltsverzeichnis mit den drei neuen Bausteinen", async () => {
    const { a, id, pdf, pruefer } = await start();
    await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    const html = pdf.dossier();
    expect(html).toContain(ZEILE);
    const inhalt = /<table class="inhalt">[\s\S]*?<\/table>/.exec(html)![0];
    for (const wort of ["Preisempfehlung", "Unterlagen-Checkliste", "Vermarktungsplan"]) expect(inhalt).toContain(wort);
    expect(html.toLowerCase()).not.toContain("ohne makler");
  });

  it("steht auf Startseite, Musterexposé, Angebotsseite und in der Mail, nie „ohne Makler“", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a);
    await kaufeAnzeige(a.teile, s.id);
    const seiten = await Promise.all(["/", `/v/${s.id}/expose`, `/v/${s.id}/dossier-angebot`].map(async (p) => (await a.app.request(p)).text()));
    for (const html of seiten) {
      expect(html).toContain(ZEILE);
      expect(html.toLowerCase()).not.toContain("ohne makler");
    }
    for (const wort of ["Preisempfehlung", "Unterlagen-Checkliste", "Vermarktungsplan"]) expect(seiten[2]).toContain(wort);
    const mail = dossierMail({ basisUrl: "http://x", id: s.id, titel: null, abmeldeLink: "http://x/abmelden/1", weitergabeLink: null });
    expect(mail.text).toContain(ZEILE);
    expect(mail.text).toContain("Preisempfehlung");
    expect(mail.text.toLowerCase()).not.toContain("ohne makler");
  });
});
