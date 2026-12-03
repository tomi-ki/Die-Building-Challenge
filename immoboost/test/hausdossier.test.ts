import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { BEREICHE } from "../src/domain/bereiche.js";
import { waehleVerkaufskiller } from "../src/domain/hebel.js";
import { kapitalbindung } from "../src/domain/kapitalbindung.js";
import { baueBefund } from "../src/dossier/befund.js";
import { listeMails } from "../src/mail/mailer.js";
import { erstellePlaywrightPdf, PdfNichtBereit } from "../src/pdf/erzeuger.js";
import { fuehreHausdossierZusammen, PdfUnlesbar, seitenPlan, zaehleSeiten } from "../src/pdf/zusammen.js";
import { ladeAnzeigentext, ladeVorgang } from "../src/vorgang/dienst.js";
import { ladeDossier, nimmHandPdf, setzeLetzteSeite, setzeMarktwert } from "../src/vorgang/dossier.js";
import { gibFrei, ladePruefungen, sendeDossier, weiseZurueck } from "../src/vorgang/freigabe.js";
import { ladeNeueAnzeige } from "../src/vorgang/kauf.js";
import {
  baueApp,
  besuche,
  bisDossierEntwurf,
  falschesPdf,
  falscherTreiber,
  formular,
  gleicheGewichte,
  meldeAn,
  testPdf,
  type BauOptionen,
} from "./hilfe.js";

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-hd-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

type Aufbau = ReturnType<typeof baueApp>;

/** Was der Prüfer aus einem von Hand hochgeladenen PriceHubble-PDF abliest. */
const MARKTWERT = { wert: "500.000", unten: "460.000", oben: "540.000" };

const zustand = (a: Aufbau, id: string): string =>
  (a.db.prepare("SELECT zustand FROM vorgang WHERE id = ?").get(id) as { zustand: string }).zustand;

async function start(o: Partial<BauOptionen> = {}) {
  const pdf = falschesPdf();
  const treiber = falscherTreiber();
  const a = baueApp({ ordner, pdf, treiber, ...o });
  const s = await bisDossierEntwurf(a);
  const pruefer = await meldeAn(a.app, "pruefer");
  return { a, pdf, treiber, pruefer, ...s };
}

/** Sendet ein Formular von der Seite des Prüfers aus. */
async function alsPruefer(a: Aufbau, cookies: string, id: string, pfad: string, felder: Record<string, string> = {}) {
  const { token, html } = await besuche(a.app, `/pruefer/${id}`, cookies);
  const stand = /name="stand" value="([^"]+)"/.exec(html)?.[1];
  return a.app.request(`/pruefer/${id}/${pfad}`, {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, ...(stand ? { stand } : {}), ...felder }),
  });
}

describe("Bausteine des Befunds", () => {
  it("rechnet die Kapitalbindung als Untergrenze je Jahr und Monat", () => {
    expect(kapitalbindung(485_000, 4)).toEqual({ prozentPa: 4, preisEur: 485_000, jahrEur: 19_400, monatEur: 1_617 });
    expect(kapitalbindung(null, 4)).toBeNull();
    expect(kapitalbindung(0, 4)).toBeNull();
    expect(kapitalbindung(300_000, 0)).toBeNull();
  });

  it("wählt höchstens drei Verkaufskiller, schwächste zuerst, und nie einen guten Bereich", () => {
    const g = gleicheGewichte();
    const k = (bereich: string, punkte: number, aufwand = "mittel") => ({ bereich, punkte, aufwand }) as never;
    expect(waehleVerkaufskiller([k("titel", 3), k("bildwelt", 4), k("story", 5), k("preis", 2), k("kanal", 9)], g).map((x: { bereich: string }) => x.bereich)).toEqual([
      "preis",
      "titel",
      "bildwelt",
    ]);
    expect(waehleVerkaufskiller([k("titel", 6), k("bildwelt", 7), k("story", 9)], g)).toHaveLength(1);
    expect(waehleVerkaufskiller([k("titel", 8)], g)).toEqual([]);
  });

  it("baut den Befund nur aus gespeicherten Daten: 8 Bereiche, Killer, Marktband, Kapitalbindung, Fragen, Annahmen", async () => {
    const { a, id } = await start();
    const v = ladeVorgang(a.db, id)!;
    const b = baueBefund({
      eckdaten: v.eckdaten,
      bewertung: v.bewertung!,
      neueAnzeige: ladeNeueAnzeige(a.teile, id),
      eingabe: ladeDossier(a.teile, id)!.eingabe,
      gewichte: a.konfig.gewichte,
      kapitalbindungProzentPa: 4,
      text: ladeAnzeigentext(a.db, id)!,
      marktwert: null,
      echtesPdf: false,
      preisAnnahmen: a.konfig.preisempfehlung,
    });
    expect(b.report.bereiche.map((x) => x.bereich)).toEqual(BEREICHE.map((x) => x.key));
    expect(b.verkaufskiller).toHaveLength(3);
    expect(b.verkaufskiller.every((x) => x.punkte < 7)).toBe(true);
    expect(b.verkaufskiller.map((x) => x.punkte)).toEqual([...b.verkaufskiller.map((x) => x.punkte)].sort((x, y) => x - y));
    expect(b.report.preis.marktband?.ort).toBe("Erfurt");
    expect(b.kapital).toMatchObject({ prozentPa: 4, jahrEur: 19_400 });
    expect(b.report.fragen.length).toBeGreaterThan(0);
    expect(b.annahmen.some((z) => z.herkunft === "annahme")).toBe(true);
    expect(b.annahmen.some((z) => z.herkunft === "leer")).toBe(true);
    expect(b.nachher).toMatchObject({ vorher: 48, nachher: 63 });
  });
});

/** Ein PDF, dessen Seiten sich an ihrer Größe erkennen lassen: Seite n ist n mal 10 Punkte breit. */
async function markiertesPdf(breiten: number[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (const b of breiten) doc.addPage([b, 500]);
  return Buffer.from(await doc.save());
}

const FUSS = { befund: "Befund · Test", leitfaden: "Leitfaden · Test" };

describe("AK14 und AK31 Zusammenführen mit pdf-lib", () => {
  it("setzt das eigene Deckblatt an die Stelle von Seite 1 des PriceHubble-Reports, lässt dessen letzte Seite weg und hängt Befund und Leitfaden dahinter", async () => {
    const zusammen = await fuehreHausdossierZusammen({
      deckblatt: await markiertesPdf([111, 112]),
      anhang: await markiertesPdf([201, 202, 203, 204, 205]),
      letzteSeiteWeg: true,
      befund: await markiertesPdf([301, 302]),
      leitfaden: await markiertesPdf([401]),
      titel: "ImmoBoost-Hausdossier Test",
      fuss: FUSS,
    });
    expect(zusammen.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const doc = await PDFDocument.load(zusammen);
    // Seite 1 ist das Deckblatt (nur dessen erste Seite). Vom PriceHubble-Report fehlen Seite 1 (201) und die
    // letzte Seite (205): Auf beiden steht im echten Export der Ansprechpartner des Kontos. Alle Seiten dazwischen bleiben.
    expect(doc.getPages().map((s) => Math.round(s.getWidth()))).toEqual([111, 202, 203, 204, 301, 302, 401]);
    expect(doc.getTitle()).toBe("ImmoBoost-Hausdossier Test");
    expect(await zaehleSeiten(zusammen)).toBe(7);
  });

  it("enthält aus einem Export mit 20 Seiten weder dessen erste noch dessen letzte Seite, und alle 18 dazwischen in ihrer Reihenfolge", async () => {
    // Der Export besteht hier nur aus leeren Seiten, die sich an ihrer Breite erkennen lassen. Keine echten Inhalte.
    const breiten = Array.from({ length: 20 }, (_, i) => 201 + i);
    const zusammen = await fuehreHausdossierZusammen({
      deckblatt: await markiertesPdf([111]),
      anhang: await markiertesPdf(breiten),
      letzteSeiteWeg: true,
      befund: await markiertesPdf([301, 302]),
      leitfaden: await markiertesPdf([401]),
      titel: "x",
      fuss: FUSS,
    });
    const seiten = (await PDFDocument.load(zusammen)).getPages().map((s) => Math.round(s.getWidth()));
    expect(seiten).not.toContain(201);
    expect(seiten).not.toContain(220);
    expect(seiten.slice(1, 19)).toEqual(breiten.slice(1, 19));
    // Seite n des Exports steht auf Seite n des Dossiers, der Befund beginnt auf Seite 20.
    expect(seiten[18]).toBe(219);
    expect(seiten[19]).toBe(301);
    expect(seiten).toHaveLength(22);
  });

  it("behält die letzte Seite, wenn der Prüfer so entschieden hat", async () => {
    const zusammen = await fuehreHausdossierZusammen({
      deckblatt: await markiertesPdf([111]),
      anhang: await markiertesPdf([201, 202, 203]),
      letzteSeiteWeg: false,
      befund: await markiertesPdf([301]),
      leitfaden: await markiertesPdf([401]),
      titel: "x",
      fuss: FUSS,
    });
    expect((await PDFDocument.load(zusammen)).getPages().map((s) => Math.round(s.getWidth()))).toEqual([111, 202, 203, 301, 401]);
  });

  it("hält die Freigabe an, bis ein Mensch über die letzte Seite eines echten PriceHubble-PDF entschieden hat", async () => {
    const { a, id, pdf, pruefer } = await start();
    // Platzhalter der nachgebauten Seite: nichts zu entscheiden.
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: false, grund: "nachbau" });
    // Echtes PDF von Hand, 6 Seiten.
    expect(await nimmHandPdf(a.teile, id, await testPdf(6))).toEqual({ ok: true });
    expect(setzeMarktwert(a.teile, id, "Prüfer im Team", MARKTWERT)).toEqual({ ok: true });
    const seite = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(seite).toContain("Letzte Seite des PriceHubble-Reports");
    expect(seite).toContain("Preisstrategie");
    expect(await gibFrei(a.teile, id, "Prüfer im Team")).toEqual({ ok: false, grund: "letzte_seite_fehlt" });
    const zuFrueh = await alsPruefer(a, pruefer, id, "freigeben");
    expect(zuFrueh.status).toBe(422);
    expect(await zuFrueh.text()).toContain("Entscheidung zur letzten Seite");
    // Unentschieden zeigt die Vorschau die letzte Seite nicht: Deckblatt 1, Report 6 ohne erste und letzte, Befund 2, Leitfaden 2.
    const seiten = async (): Promise<number> => (await PDFDocument.load(Buffer.from(await (await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).arrayBuffer()))).getPageCount();
    expect(await seiten()).toBe(9);
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "irgendwas")).toEqual({ ok: false, grund: "wahl" });
    // Der Prüfer sieht: Auf der letzten Seite steht kein Ansprechpartner. Dann bleibt sie.
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "behalten")).toEqual({ ok: true });
    expect(await seiten()).toBe(10);
    expect(pdf.befund()).toContain("Teil 1 (Seite 2 bis 6)");
    expect(pdf.befund()).not.toContain("Seine letzte Seite");
    // Er sieht den Ansprechpartner: Die Seite entfällt, und das Dossier sagt es.
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    expect(await seiten()).toBe(9);
    expect(pdf.befund()).toContain("Teil 1 (Seite 2 bis 5)");
    expect(pdf.befund()).toContain("Seine letzte Seite (Preisstrategie von PriceHubble mit dem Ansprechpartner des PriceHubble-Kontos) ist nicht enthalten");
    // Ein neues PDF verlangt eine neue Entscheidung.
    expect(await nimmHandPdf(a.teile, id, await testPdf(4))).toEqual({ ok: true });
    expect(ladeDossier(a.teile, id)!.letzteSeite).toBeNull();
    expect(setzeMarktwert(a.teile, id, "Prüfer im Team", MARKTWERT)).toEqual({ ok: true });
    expect(await gibFrei(a.teile, id, "Prüfer im Team")).toEqual({ ok: false, grund: "letzte_seite_fehlt" });
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    expect((await gibFrei(a.teile, id, "Prüfer im Team")).ok).toBe(true);
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "behalten")).toEqual({ ok: false, grund: "zustand" });
  });

  it("rechnet das Inhaltsverzeichnis: Die Seiten des PriceHubble-Reports behalten ihre Nummer", () => {
    // Der echte Export hat 20 Seiten: Seite 2 bis 19 bleiben und behalten ihre Nummer, unser Befund beginnt auf Seite 20.
    expect(seitenPlan({ anhang: 20, befund: 12, leitfaden: 3, letzteSeiteWeg: true })).toEqual({
      gesamt: 34,
      marktwert: { von: 2, bis: 19 },
      befund: { von: 20, bis: 31 },
      leitfaden: { von: 32, bis: 34 },
    });
    expect(seitenPlan({ anhang: 3, befund: 1, leitfaden: 1, letzteSeiteWeg: true })).toEqual({ gesamt: 4, marktwert: { von: 2, bis: 2 }, befund: { von: 3, bis: 3 }, leitfaden: { von: 4, bis: 4 } });
    // Bleibt die letzte Seite, endet Teil 1 eine Seite später.
    expect(seitenPlan({ anhang: 20, befund: 12, leitfaden: 3, letzteSeiteWeg: false })).toEqual({
      gesamt: 35,
      marktwert: { von: 2, bis: 20 },
      befund: { von: 21, bis: 32 },
      leitfaden: { von: 33, bis: 35 },
    });
  });

  it("schreibt die durchgehenden Seitenzahlen nur auf die eigenen Seiten", async () => {
    const zusammen = await fuehreHausdossierZusammen({
      deckblatt: await testPdf(1),
      anhang: await testPdf(3),
      letzteSeiteWeg: true,
      befund: await testPdf(2),
      leitfaden: await testPdf(1),
      titel: "x",
      fuss: FUSS,
    });
    const doc = await PDFDocument.load(zusammen);
    // Eine leere Seite hat keinen Inhalt. Die Fußzeile ist der einzige Inhalt der eigenen Seiten.
    const hatInhalt = doc.getPages().map((s) => s.node.Contents() !== undefined);
    expect(hatInhalt).toEqual([false, false, true, true, true]);
  });

  it("baut kein Dossier aus einem PriceHubble-PDF mit weniger als drei Seiten: Ohne Deckblatt und letzte Seite bliebe nichts", async () => {
    const teile = { deckblatt: await testPdf(1), befund: await testPdf(1), leitfaden: await testPdf(1), titel: "x", fuss: FUSS, letzteSeiteWeg: true };
    await expect(fuehreHausdossierZusammen({ ...teile, anhang: await testPdf(1) })).rejects.toBeInstanceOf(PdfUnlesbar);
    await expect(fuehreHausdossierZusammen({ ...teile, anhang: await testPdf(2) })).rejects.toBeInstanceOf(PdfUnlesbar);
    expect((await zaehleSeiten(await fuehreHausdossierZusammen({ ...teile, anhang: await testPdf(3) })))).toBe(4);
    expect(() => seitenPlan({ anhang: 2, befund: 2, leitfaden: 1, letzteSeiteWeg: true })).toThrow(PdfUnlesbar);
  });

  it("meldet ein unlesbares PDF, statt ein halbes Dossier zu bauen", async () => {
    const teile = { deckblatt: await testPdf(1), befund: await testPdf(1), leitfaden: await testPdf(1), titel: "x", fuss: FUSS, letzteSeiteWeg: true };
    await expect(fuehreHausdossierZusammen({ ...teile, anhang: Buffer.from("%PDF-1.7 kaputt " + "x".repeat(200)) })).rejects.toBeInstanceOf(PdfUnlesbar);
    await expect(zaehleSeiten(Buffer.from("kein pdf"))).rejects.toBeInstanceOf(PdfUnlesbar);
  });

  it("nimmt von Hand kein PriceHubble-PDF mit weniger als drei Seiten an", async () => {
    const { a, id } = await start();
    expect(await nimmHandPdf(a.teile, id, await testPdf(1))).toEqual({ ok: false, grund: "zu_kurz" });
    expect(await nimmHandPdf(a.teile, id, await testPdf(2))).toEqual({ ok: false, grund: "zu_kurz" });
    expect(await nimmHandPdf(a.teile, id, await testPdf(3))).toEqual({ ok: true });
  });

  it("baut das Deckblatt mit Objekt, Datum, Auftritt, Hinweis und einem Inhaltsverzeichnis, dessen Seitenzahlen stimmen", async () => {
    const { a, id, pdf, pruefer } = await start();
    const res = await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    // Attrappen im Test: Deckblatt 1 Seite, PriceHubble 3 Seiten ohne die erste und die letzte, Befund 2, Leitfaden 2.
    expect((await PDFDocument.load(Buffer.from(await res.arrayBuffer()))).getPageCount()).toBe(6);
    const deck = pdf.deckblatt();
    expect(deck).toContain("Freistehendes Einfamilienhaus mit Blick auf die Stadt");
    expect(deck).toContain("99089 Erfurt");
    expect(deck).toContain("Die Einschätzung, die sonst ein Makler macht");
    expect(deck).toContain("Marktwertschätzung, kein Verkehrswertgutachten");
    expect(deck).toMatch(/Stand \d{2}\.\d{2}\.\d{4}/);
    const zeile = (teil: string): string => new RegExp(`${teil}[\\s\\S]*?<td>([^<]+)</td>`).exec(deck)?.[1] ?? "";
    expect(zeile("Teil 1: Marktwertschätzung")).toBe("Seite 2");
    expect(zeile("Teil 2: Unsere Einschätzung")).toBe("Seite 3 bis 4");
    expect(zeile("Teil 3: Foto-Leitfaden")).toBe("Seite 5 bis 6");
    // Der Befund nennt dieselben Seiten für Teil 1.
    expect(pdf.befund()).toContain("Teil 1 (Seite 2)");
    // Das Dossier sagt, dass Deckblatt und letzte Seite des Reports fehlen.
    expect(pdf.befund()).toContain("fehlen sein Deckblatt und seine letzte Seite");
    // Reihenfolge der Erzeugung: Das Deckblatt entsteht zuletzt, weil es die Seitenzahlen der anderen braucht.
    expect(pdf.seiten.at(-1)).toBe(deck);
    // Auftritt: nie "ohne Makler".
    expect(pdf.dossier()).not.toMatch(/ohne Makler/i);
  });

  it("baut die Vorschau für den Prüfer: Befund plus PriceHubble-PDF, als Entwurf gekennzeichnet", async () => {
    const { a, id, pdf, pruefer } = await start();
    const res = await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toContain("no-store");
    // Attrappen im Test: Deckblatt 1 Seite, PriceHubble 3 Seiten ohne die erste und die letzte, Befund 2, Leitfaden 2.
    expect((await PDFDocument.load(Buffer.from(await res.arrayBuffer()))).getPageCount()).toBe(6);

    const html = pdf.dossier();
    expect(html).toContain("Marktwertschätzung, kein Verkehrswertgutachten");
    expect(html).toContain("Entwurf");
    expect(html).not.toContain("Geprüft und freigegeben");
    for (const b of BEREICHE) expect(html).toContain(b.name.replace("&", "&amp;"));
    expect(html).toContain("Die drei größten Verkaufshindernisse");
    expect(html).toContain("Marktband");
    expect(html).toContain("Kapitalbindung");
    expect(html).toContain("Untergrenze");
    expect(html).toContain("19.400 €");
    expect(html).toContain("Fragen, die Kaufinteressenten stellen werden");
    expect(html).toContain("Das nehmen wir an");
    expect(html).toContain("Das lassen wir leer");
    expect(html).toContain("Teil 2");
    expect(html).toContain("Teil 3 · Foto-Leitfaden");
    // Der Lauf ging an die nachgebaute Seite: Das Dossier sagt, dass Teil 1 ein Platzhalter ist.
    expect(html).toContain("Platzhalter");
    // Kein Skript und keine fremde Quelle im Druckdokument.
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/(src|href)="https?:/);
    // Vor der Freigabe liegt kein fertiges Dossier auf der Platte.
    expect(existsSync(path.join(ordner, "dossier", id, "hausdossier.pdf"))).toBe(false);
    expect(zustand(a, id)).toBe("dossier_entwurf");
  });

  it("zeigt eine klare Meldung, wenn sich das PriceHubble-PDF nicht lesen lässt", async () => {
    const { a, id, pruefer } = await start();
    const dossier = ladeDossier(a.teile, id)!;
    const datei = path.join(ordner, "dossier", id, dossier.phPdf!);
    const { writeFileSync } = await import("node:fs");
    writeFileSync(datei, "%PDF-1.7 kaputt " + "x".repeat(300));
    const res = await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("lässt sich nicht lesen");
    const frei = await alsPruefer(a, pruefer, id, "freigeben");
    expect(frei.status).toBe(422);
    expect(zustand(a, id)).toBe("dossier_entwurf");
  });
});

describe("AK15 Freigabe durch einen Menschen", () => {
  it("zeigt dem Prüfer Vorschau, Annahmenliste und den Knopf „Freigeben und senden“", async () => {
    const { a, id, pruefer } = await start();
    const html = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(html).toContain(`href="/pruefer/${id}/hausdossier.pdf"`);
    expect(html).toContain("Das nehmen wir an");
    expect(html).toContain(`action="/pruefer/${id}/freigeben"`);
    expect(html).toContain("Freigeben und senden");
    expect(html).toContain(`action="/pruefer/${id}/zurueckweisen"`);
  });

  it("gibt dem Verkäufer vor der Freigabe weder Seite noch PDF noch Mail", async () => {
    const { a, id } = await start();
    expect((await a.app.request(`/v/${id}/hausdossier.pdf`)).status).toBe(403);
    const seite = await (await a.app.request(`/v/${id}/dossier`)).text();
    expect(seite).toContain("liegt zur Prüfung bei uns");
    expect(seite).not.toContain("hausdossier.pdf");
    expect(listeMails(a.db).filter((m) => m.art === "dossier")).toHaveLength(0);
  });

  it("gibt frei und sendet: PDF gespeichert, Mail im Postfach, Verkäufer sieht das Dossier", async () => {
    const { a, id, pdf, pruefer } = await start();
    const res = await alsPruefer(a, pruefer, id, "freigeben");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/pruefer/${id}`);
    expect(zustand(a, id)).toBe("gesendet");

    const dossier = ladeDossier(a.teile, id)!;
    expect(dossier.freigabeDurch).toBe("Prüfer im Team");
    expect(dossier.freigabeAm).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(dossier.gesendetAm).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(ladePruefungen(a.teile, id)).toMatchObject([{ entscheidung: "freigegeben", durch: "Prüfer im Team", grund: null }]);

    const datei = path.join(ordner, "dossier", id, "hausdossier.pdf");
    expect(existsSync(datei)).toBe(true);
    expect((await PDFDocument.load(readFileSync(datei))).getPageCount()).toBe(6);
    const html = pdf.dossier();
    expect(html).toContain("Geprüft und freigegeben am");
    expect(html).not.toContain("Entwurf");

    const mails = listeMails(a.db).filter((m) => m.art === "dossier");
    expect(mails).toHaveLength(1);
    expect(mails[0]!.betreff).toContain("Hausdossier");
    expect(mails[0]!.text).toContain(`/v/${id}/hausdossier.pdf`);
    expect(mails[0]!.text).toContain("kein Verkehrswertgutachten");
    expect(mails[0]!.text).toContain("/abmelden/");

    const seite = await (await a.app.request(`/v/${id}/dossier`)).text();
    expect(seite).toContain("Ihr Hausdossier ist fertig");
    expect(seite).toContain(`href="/v/${id}/hausdossier.pdf"`);
    const verkaeufer = await a.app.request(`/v/${id}/hausdossier.pdf`);
    expect(verkaeufer.status).toBe(200);
    expect(verkaeufer.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await verkaeufer.arrayBuffer()).equals(readFileSync(datei))).toBe(true);

    const danach = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(danach).toContain("Freigegeben am");
    expect(danach).not.toContain(`action="/pruefer/${id}/freigeben"`);
    expect(danach).not.toContain(`action="/pruefer/${id}/hand-upload"`);
  });

  it("gibt nur einmal frei, auch bei zwei Klicks, und nie ohne Token oder ohne Entwurf", async () => {
    const { a, id, pruefer } = await start();
    const { token } = await besuche(a.app, `/pruefer/${id}`, pruefer);
    const ohneToken = await a.app.request(`/pruefer/${id}/freigeben`, { method: "POST", headers: { cookie: pruefer }, body: formular({}) });
    expect(ohneToken.status).toBe(403);
    expect(zustand(a, id)).toBe("dossier_entwurf");

    const sende = () => a.app.request(`/pruefer/${id}/freigeben`, { method: "POST", headers: { cookie: pruefer }, body: formular({ _t: token }) });
    const antworten = await Promise.all([sende(), sende()]);
    expect(antworten.map((r) => r.status).sort()).toEqual([303, 422]);
    expect(listeMails(a.db).filter((m) => m.art === "dossier")).toHaveLength(1);
    expect(ladePruefungen(a.teile, id)).toHaveLength(1);
    expect(await gibFrei(a.teile, id, "x")).toEqual({ ok: false, grund: "zustand" });
  });

  it("gibt nur frei, was der Prüfer gesehen hat: Ein neues PDF aus einem zweiten Fenster macht das Formular ungültig", async () => {
    const { a, id, pruefer } = await start();
    // Der Prüfer öffnet die Seite mit PDF A. Sein Formular trägt den Stand dieses Entwurfs.
    const { token, html } = await besuche(a.app, `/pruefer/${id}`, pruefer);
    const stand = /name="stand" value="([^"]+)"/.exec(html)![1]!;
    // In einem zweiten Fenster kommt PDF B dazu.
    await new Promise((r) => setTimeout(r, 5));
    expect(await nimmHandPdf(a.teile, id, await testPdf(7))).toEqual({ ok: true });
    const alt = await a.app.request(`/pruefer/${id}/freigeben`, { method: "POST", headers: { cookie: pruefer }, body: formular({ _t: token, stand }) });
    expect(alt.status).toBe(422);
    expect(await alt.text()).toContain("hat sich geändert");
    expect(zustand(a, id)).toBe("dossier_entwurf");
    // Mit der neu geladenen Seite geht es, sobald der Marktwert aus dem neuen PDF eingetragen ist (AK22).
    expect(setzeMarktwert(a.teile, id, "Prüfer im Team", MARKTWERT)).toEqual({ ok: true });
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    expect((await alsPruefer(a, pruefer, id, "freigeben")).status).toBe(303);
    expect(zustand(a, id)).toBe("gesendet");
  });

  it("sendet nur einmal, auch wenn „Noch einmal senden“ zweimal gleichzeitig ankommt", async () => {
    const { a, id, pruefer } = await start();
    const echt = a.teile.mailer.sende.bind(a.teile.mailer);
    a.teile.mailer.sende = async () => {
      throw new Error("Versand gestört");
    };
    await alsPruefer(a, pruefer, id, "freigeben");
    expect(zustand(a, id)).toBe("freigegeben");
    // Ein langsamer Versand, wie bei einem echten Mail-Dienst.
    a.teile.mailer.sende = async (m) => {
      await new Promise((r) => setTimeout(r, 15));
      return echt(m);
    };
    const [eins, zwei] = await Promise.all([sendeDossier(a.teile, id), sendeDossier(a.teile, id)]);
    expect([eins.ok, zwei.ok].sort()).toEqual([false, true]);
    expect(zustand(a, id)).toBe("gesendet");
    expect(listeMails(a.db).filter((m) => m.art === "dossier")).toHaveLength(1);
  });

  it("weist zurück: Grund ist Pflicht, der Verkäufer bekommt nichts, ein Mensch übernimmt", async () => {
    const { a, id, pruefer } = await start();
    const ohneGrund = await alsPruefer(a, pruefer, id, "zurueckweisen", { grund: "  " });
    expect(ohneGrund.status).toBe(422);
    expect(zustand(a, id)).toBe("dossier_entwurf");

    const res = await alsPruefer(a, pruefer, id, "zurueckweisen", { grund: "Die Wohnfläche im PDF stimmt nicht mit der Anzeige überein." });
    expect(res.status).toBe(303);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    expect(ladePruefungen(a.teile, id)).toMatchObject([{ entscheidung: "zurueckgewiesen", durch: "Prüfer im Team", grund: "Die Wohnfläche im PDF stimmt nicht mit der Anzeige überein." }]);
    expect(listeMails(a.db).filter((m) => m.art === "dossier")).toHaveLength(0);
    expect((await a.app.request(`/v/${id}/hausdossier.pdf`)).status).toBe(403);

    const verkaeufer = await (await a.app.request(`/v/${id}/dossier`)).text();
    expect(verkaeufer).toContain("Wir überarbeiten Ihr Hausdossier");
    expect(verkaeufer).not.toContain("Wohnfläche im PDF");

    // Der Prüfer sieht den Grund und die zwei Auswege: PDF von Hand oder neuer Lauf.
    const seite = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(seite).toContain("Die Wohnfläche im PDF stimmt nicht");
    expect(seite).toContain(`action="/pruefer/${id}/hand-upload"`);
    expect(seite).toContain(`action="/pruefer/${id}/neu-starten"`);
    expect(weiseZurueck(a.teile, id, "x", "noch einmal zurück")).toEqual({ ok: false, grund: "zustand" });

    // Nach dem neuen PDF von Hand liegt wieder ein Entwurf vor, der freigegeben werden kann.
    const { token } = await besuche(a.app, `/pruefer/${id}`, pruefer);
    const f = formular({ _t: token });
    f.set("pdf", new File([new Uint8Array(await testPdf(4))], "export.pdf", { type: "application/pdf" }));
    expect((await a.app.request(`/pruefer/${id}/hand-upload`, { method: "POST", headers: { cookie: pruefer }, body: f })).status).toBe(303);
    expect(zustand(a, id)).toBe("dossier_entwurf");
    expect(setzeMarktwert(a.teile, id, "Prüfer im Team", MARKTWERT)).toEqual({ ok: true });
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    expect((await alsPruefer(a, pruefer, id, "freigeben")).status).toBe(303);
    expect(zustand(a, id)).toBe("gesendet");
    expect((await PDFDocument.load(readFileSync(path.join(ordner, "dossier", id, "hausdossier.pdf")))).getPageCount()).toBe(7);
  });

  it("bleibt auf „freigegeben“, wenn der Versand scheitert, und sendet auf Knopfdruck nach", async () => {
    const { a, id, pruefer } = await start();
    const echt = a.teile.mailer.sende;
    a.teile.mailer.sende = async () => {
      throw new Error("Versand gestört");
    };
    const res = await alsPruefer(a, pruefer, id, "freigeben");
    expect(res.status).toBe(303);
    expect(zustand(a, id)).toBe("freigegeben");
    const seite = await (await a.app.request(`/pruefer/${id}`, { headers: { cookie: pruefer } })).text();
    expect(seite).toContain(`action="/pruefer/${id}/senden"`);
    // Freigegeben heißt: Der Verkäufer darf es sehen, auch wenn die Mail noch fehlt.
    expect((await a.app.request(`/v/${id}/hausdossier.pdf`)).status).toBe(200);

    a.teile.mailer.sende = echt;
    expect((await alsPruefer(a, pruefer, id, "senden")).status).toBe(303);
    expect(zustand(a, id)).toBe("gesendet");
    expect(listeMails(a.db).filter((m) => m.art === "dossier")).toHaveLength(1);
  });

  it("gibt frei, auch wenn der Verkäufer seine Mail-Einwilligung widerrufen hat: Dossier auf der Seite, keine Mail", async () => {
    const { a, id, pruefer } = await start();
    a.db.prepare("DELETE FROM kontakt WHERE vorgang_id = ?").run(id);
    expect((await alsPruefer(a, pruefer, id, "freigeben")).status).toBe(303);
    expect(zustand(a, id)).toBe("gesendet");
    expect(listeMails(a.db).filter((m) => m.art === "dossier")).toHaveLength(0);
    expect((await a.app.request(`/v/${id}/hausdossier.pdf`)).status).toBe(200);
  });
});

// Echter Lauf mit Chromium und pdf-lib. Fehlt der Browser (npm run einrichten), wird der Test übersprungen.
describe("AK14 mit echtem Browser", () => {
  const pdf = erstellePlaywrightPdf();
  afterAll(() => pdf.schliesse());

  it("erzeugt ein Hausdossier aus Befund und PriceHubble-PDF", async (ctx) => {
    const treiber = falscherTreiber();
    const a = baueApp({ ordner, pdf, treiber });
    const { id } = await bisDossierEntwurf(a);
    const pruefer = await meldeAn(a.app, "pruefer");
    const res = await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    if (res.status === 503) return ctx.skip();
    expect(res.status).toBe(200);
    const daten = Buffer.from(await res.arrayBuffer());
    const seiten = (await PDFDocument.load(daten)).getPageCount();
    // Der Befund hat mehrere Seiten, dahinter die 3 Seiten der PriceHubble-Attrappe.
    expect(seiten).toBeGreaterThanOrEqual(3 + 3);
    expect(daten.length).toBeGreaterThan(20_000);
  }, 90_000);

  it("meldet einen fehlenden Browser als 503", async () => {
    const kaputt = { ausHtml: async () => Promise.reject(new PdfNichtBereit("Test")), schliesse: async () => {} };
    const a = baueApp({ ordner, pdf: kaputt, treiber: falscherTreiber() });
    const { id } = await bisDossierEntwurf(a);
    const pruefer = await meldeAn(a.app, "pruefer");
    expect((await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).status).toBe(503);
    const { token } = await besuche(a.app, `/pruefer/${id}`, pruefer);
    const frei = await a.app.request(`/pruefer/${id}/freigeben`, { method: "POST", headers: { cookie: pruefer }, body: formular({ _t: token }) });
    expect(frei.status).toBe(503);
    expect(zustand(a, id)).toBe("dossier_entwurf");
  });
});
