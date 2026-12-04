import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AUSSCHNITT, rastereSeiten } from "../src/pdf/raster.js";
import { analyseSeiten, fuehreHausdossierZusammen, PdfUnlesbar, seitenPlan, zaehleSeiten } from "../src/pdf/zusammen.js";
import { nimmHandPdf, setzeLetzteSeite, setzeMarktwert } from "../src/vorgang/dossier.js";
import { gibFrei } from "../src/vorgang/freigabe.js";
import { baueApp, bisDossierEntwurf, falscherTreiber, falschesPdf, meldeAn, testPdf } from "./hilfe.js";

// AK46 bis AK48 (ADR 0011): Das Hausdossier ist aus einem Guss. Die Seiten der Marktanalyse stehen als
// beschnittene Bilder im eigenen Rahmen, der Name des Bewertungsdienstes steht nirgends im fertigen Dokument.

const A4: [number, number] = [595.28, 841.89];
const FARBEN: [number, number, number][] = [
  [200, 30, 30],
  [30, 160, 60],
  [30, 60, 200],
  [220, 180, 20],
];
const MARKE = "PriceHubble";

/**
 * Ein Export, wie ihn der Bewertungsdienst liefert, mit erfundenem Inhalt: je Seite eine Farbfläche,
 * eine Zeile Text und unten (287 mm von oben) die Fußzeile mit dem Namen des Dienstes.
 */
async function exportPdf(seiten: number, o: { markeImInhalt?: number } = {}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const schrift = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < seiten; i++) {
    const s = doc.addPage(A4);
    const [r, g, b] = FARBEN[i % FARBEN.length]!;
    s.drawRectangle({ x: 150, y: 300, width: 300, height: 300, color: rgb(r / 255, g / 255, b / 255) });
    s.drawText(`Erfundener Inhalt Seite ${i + 1}`, { x: 60, y: 700, size: 14, font: schrift });
    s.drawText(`Das Bewertungsmodell von ${MARKE} wurde erfolgreich geprueft.`, { x: 60, y: 28, size: 7, font: schrift });
    if (o.markeImInhalt === i + 1) s.drawText(`Quelle: ${MARKE}`, { x: 60, y: 500, size: 10, font: schrift });
  }
  return Buffer.from(await doc.save());
}

/** Farbe eines Punktes im Bild. x und y als Anteil der ungeschnittenen Seite (0 = links oder oben). */
async function farbeBei(bild: Buffer, x: number, y: number): Promise<number[]> {
  const meta = await sharp(bild).metadata();
  const px = Math.round(((x - AUSSCHNITT.links) / (1 - AUSSCHNITT.links - AUSSCHNITT.rechts)) * meta.width!);
  const py = Math.round(((y - AUSSCHNITT.oben) / (1 - AUSSCHNITT.oben - AUSSCHNITT.unten)) * meta.height!);
  const roh = await sharp(bild).extract({ left: px, top: py, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  return [...roh];
}

async function textVon(pdf: Buffer): Promise<string[]> {
  const aufgabe = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 });
  const doc = await aufgabe.promise;
  const seiten: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const inhalt = await (await doc.getPage(n)).getTextContent();
    seiten.push(inhalt.items.map((s) => ("str" in s ? s.str : "")).join(" "));
  }
  await aufgabe.destroy();
  return seiten;
}

describe("AK47 Seiten der Marktanalyse als beschnittene Bilder", () => {
  it("macht aus den gewählten Seiten Bilder in ihrer Reihenfolge, ohne Balken am Rand und ohne die Fußzeile", async () => {
    const r = await rastereSeiten(await exportPdf(4), [2, 3]);
    expect(r.bilder).toHaveLength(2);
    expect(r.markeSichtbar).toEqual([]);
    const mitte = { x: 300 / A4[0], y: (A4[1] - 450) / A4[1] };
    const nah = (ist: number[], soll: number[]): boolean => ist.every((w, i) => Math.abs(w - soll[i]!) <= 12);
    expect(nah(await farbeBei(r.bilder[0]!.daten, mitte.x, mitte.y), FARBEN[1]!)).toBe(true);
    expect(nah(await farbeBei(r.bilder[1]!.daten, mitte.x, mitte.y), FARBEN[2]!)).toBe(true);
    for (const b of r.bilder) {
      // Seitenverhältnis des Ausschnitts: 194 mm breit, 262 mm hoch.
      expect(b.breite / b.hoehe).toBeCloseTo(194 / 262, 2);
      // Der untere Rand des Bildes ist leer: Die Fußzeile des Exports ist abgeschnitten.
      // stats() rechnet auf dem Eingangsbild, deshalb erst ausschneiden, dann messen.
      const streifen = await sharp(b.daten).extract({ left: 0, top: Math.round(b.hoehe * 0.94), width: b.breite, height: Math.floor(b.hoehe * 0.06) }).removeAlpha().png().toBuffer();
      expect(Math.min(...(await sharp(streifen).stats()).channels.map((k) => k.min))).toBeGreaterThan(245);
    }
  });

  it("meldet eine Seite, auf der der Name des Dienstes im sichtbaren Teil steht", async () => {
    const r = await rastereSeiten(await exportPdf(4, { markeImInhalt: 3 }), [2, 3, 4]);
    expect(r.markeSichtbar).toEqual([3]);
  });

  it("meldet ein unlesbares PDF, statt leere Seiten zu liefern", async () => {
    await expect(rastereSeiten(Buffer.from("%PDF-1.7 kaputt " + "x".repeat(200)), [2])).rejects.toBeInstanceOf(PdfUnlesbar);
  });
});

describe("AK48 Die Freigabe hält an, wenn der Name des Dienstes sichtbar bliebe", () => {
  let ordner: string;
  beforeEach(() => {
    ordner = mkdtempSync(path.join(tmpdir(), "immoboost-rahmen-"));
  });
  afterEach(() => {
    rmSync(ordner, { recursive: true, force: true });
  });

  async function entwurfMit(pdf: Buffer) {
    const a = baueApp({ ordner, pdf: falschesPdf(), treiber: falscherTreiber() });
    const { id } = await bisDossierEntwurf(a);
    expect(await nimmHandPdf(a.teile, id, pdf)).toEqual({ ok: true });
    expect(setzeMarktwert(a.teile, id, "Prüfer im Team", { wert: "500.000", unten: "460.000", oben: "540.000" })).toEqual({ ok: true });
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    return { a, id };
  }

  it("gibt ein Dossier frei, dessen Export den Namen nur in der Fußzeile trägt", async () => {
    const { a, id } = await entwurfMit(await exportPdf(5));
    expect((await gibFrei(a.teile, id, "Prüfer im Team")).ok).toBe(true);
    const fertig = readFileSync(path.join(ordner, "dossier", id, "hausdossier.pdf"));
    expect((await textVon(fertig)).join(" ")).not.toMatch(/pricehubble/i);
  });

  it("hält an, wenn der Name im sichtbaren Teil einer Seite steht, und zeigt die Vorschau trotzdem", async () => {
    const { a, id } = await entwurfMit(await exportPdf(5, { markeImInhalt: 3 }));
    expect(await gibFrei(a.teile, id, "Prüfer im Team")).toEqual({ ok: false, grund: "marke_sichtbar" });
    const pruefer = await meldeAn(a.app, "pruefer");
    expect((await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).status).toBe(200);
    expect(existsSync(path.join(ordner, "dossier", id, "hausdossier.pdf"))).toBe(false);
  });
});

describe("AK46 und AK48 Zusammenführen im einheitlichen Rahmen", () => {
  it("wählt vom Export alle Seiten außer der ersten und, wenn so entschieden, der letzten", () => {
    expect(analyseSeiten(20, true)).toEqual(Array.from({ length: 18 }, (_, i) => i + 2));
    expect(analyseSeiten(20, false)).toEqual(Array.from({ length: 19 }, (_, i) => i + 2));
    expect(analyseSeiten(3, true)).toEqual([2]);
    expect(() => analyseSeiten(2, true)).toThrow(PdfUnlesbar);
  });

  it("rechnet das Inhaltsverzeichnis: Teil 1 beginnt mit der Wert-Seite auf Seite 2", () => {
    expect(seitenPlan({ wert: 1, analyse: 18, befund: 8, leitfaden: 3 })).toEqual({
      gesamt: 31,
      marktwert: { von: 2, bis: 20 },
      befund: { von: 21, bis: 28 },
      leitfaden: { von: 29, bis: 31 },
    });
    expect(seitenPlan({ wert: 1, analyse: 1, befund: 1, leitfaden: 1 })).toEqual({ gesamt: 5, marktwert: { von: 2, bis: 3 }, befund: { von: 4, bis: 4 }, leitfaden: { von: 5, bis: 5 } });
  });

  it("baut ein Dokument aus lauter A4-Seiten mit Fußzeile ab Seite 2, in dem der Name des Dienstes nicht mehr steht", async () => {
    const quelle = await exportPdf(5);
    expect((await textVon(quelle)).join(" ")).toContain(MARKE);
    const raster = await rastereSeiten(quelle, analyseSeiten(5, true));
    const zusammen = await fuehreHausdossierZusammen({
      deckblatt: await testPdf(2),
      wert: await testPdf(1),
      analyse: raster.bilder,
      rahmen: await testPdf(1),
      befund: await testPdf(2),
      leitfaden: await testPdf(1),
      titel: "ImmoBoost-Hausdossier Test",
      fuss: { marktwert: "Teil 1 · Test", befund: "Teil 2 · Test", leitfaden: "Teil 3 · Test" },
    });
    const doc = await PDFDocument.load(zusammen);
    // Deckblatt 1 (nur dessen erste Seite), Wert-Seite 1, Marktanalyse 3 (Seite 2 bis 4 des Exports), Befund 2, Leitfaden 1.
    expect(await zaehleSeiten(zusammen)).toBe(8);
    for (const s of doc.getPages().slice(1)) {
      expect(Math.round(s.getWidth())).toBe(595);
      expect(Math.round(s.getHeight())).toBe(842);
    }
    expect(doc.getTitle()).toBe("ImmoBoost-Hausdossier Test");
    const text = await textVon(zusammen);
    expect(text.join(" ")).not.toMatch(/pricehubble/i);
    expect(text[0]).toBe("");
    expect(text[1]).toContain("Teil 1 · Test");
    expect(text[1]).toContain("Seite 2 von 8");
    expect(text[4]).toContain("Teil 1 · Test");
    expect(text[4]).toContain("Seite 5 von 8");
    expect(text[5]).toContain("Teil 2 · Test");
    expect(text[7]).toContain("Teil 3 · Test");
    expect(text[7]).toContain("Seite 8 von 8");
    // Die Seiten der Marktanalyse tragen je ein Bild.
    for (const n of [2, 3, 4]) expect(doc.getPages()[n]!.node.Resources()?.toString()).toContain("XObject");
  });

  it("zählt Seiten und meldet ein unlesbares PDF", async () => {
    expect(await zaehleSeiten(await testPdf(4))).toBe(4);
    await expect(zaehleSeiten(Buffer.from("kein pdf"))).rejects.toBeInstanceOf(PdfUnlesbar);
  });

  it("baut kein Dossier ohne Seiten der Marktanalyse", async () => {
    const teile = { deckblatt: await testPdf(1), wert: await testPdf(1), rahmen: await testPdf(1), befund: await testPdf(1), leitfaden: await testPdf(1), titel: "x", fuss: { marktwert: "a", befund: "b", leitfaden: "c" } };
    await expect(fuehreHausdossierZusammen({ ...teile, analyse: [] })).rejects.toBeInstanceOf(PdfUnlesbar);
  });
});
