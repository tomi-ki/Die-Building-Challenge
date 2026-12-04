import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { baueObjekt, gliedereAnzeigentext } from "../src/dossier/objekt.js";
import { faerbeUm, rastereSeiten } from "../src/pdf/raster.js";
import { ladeDossier } from "../src/vorgang/dossier.js";
import { baueApp, bisDossierEntwurf, falscherTreiber, falschesPdf, meldeAn } from "./hilfe.js";

// AK49 und AK50 (ADR 0011, Nachtrag vom 04.12.2026): Details, Beschreibung und Galerie stehen als eigene Seiten
// im Dossier, die Seiten des Exports dazu fallen weg. Das Blau des Dienstes wird Petrol, seine Balken verschwinden.

const A4: [number, number] = [595.28, 841.89];
const BLAU = rgb(6 / 255, 106 / 255, 190 / 255);

/** Ein Export mit erfundenem Inhalt: je Seite eine Überschrift, auf Wunsch ein blauer Balken mit weißer Schrift und ein blaues Diagramm. */
async function exportPdf(seiten: { titel: string; balken?: boolean }[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const schrift = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const s of seiten) {
    const seite = doc.addPage(A4);
    if (s.balken) {
      seite.drawRectangle({ x: 0, y: 700, width: A4[0], height: 141.89, color: BLAU });
      seite.drawText(s.titel, { x: 60, y: 750, size: 26, font: schrift, color: rgb(1, 1, 1) });
      seite.drawRectangle({ x: 200, y: 300, width: 60, height: 200, color: BLAU });
    } else {
      seite.drawText(s.titel, { x: 60, y: 760, size: 26, font: schrift, color: rgb(0, 0, 0) });
    }
  }
  return Buffer.from(await doc.save());
}

describe("AK49 Anzeigentext sauber gesetzt", () => {
  it("trennt Überschrift, Angaben und Fließtext und lässt nichts weg", () => {
    const t = gliedereAnzeigentext(
      ["Helles Reihenhaus mit Garten", "", "Preis: 349.000 € VB", "99084 Erfurt", "Wohnfläche: 118 m²", "Zimmer: 5", "", "Wir verkaufen unser Haus. Besichtigung: nur am Wochenende, bitte vorher anrufen und einen Termin ausmachen.", "Der Garten liegt nach Süden."].join("\n"),
    );
    expect(t.titel).toBe("Helles Reihenhaus mit Garten");
    expect(t.angaben).toEqual([
      { name: "Preis", wert: "349.000 € VB" },
      { name: "Wohnfläche", wert: "118 m²" },
      { name: "Zimmer", wert: "5" },
    ]);
    // Ein Satz mit Doppelpunkt ist keine Angabe, eine Zeile ohne Doppelpunkt auch nicht.
    expect(t.absaetze).toEqual(["99084 Erfurt", "Wir verkaufen unser Haus. Besichtigung: nur am Wochenende, bitte vorher anrufen und einen Termin ausmachen.", "Der Garten liegt nach Süden."]);
  });

  it("nimmt einen Text ohne Überschrift, wie er ist", () => {
    const t = gliedereAnzeigentext("Wir verkaufen unser Haus von privat.\nBaujahr: 1996");
    expect(t.titel).toBeNull();
    expect(t.angaben).toEqual([{ name: "Baujahr", wert: "1996" }]);
    expect(t.absaetze).toEqual(["Wir verkaufen unser Haus von privat."]);
    expect(gliedereAnzeigentext("")).toEqual({ titel: null, angaben: [], absaetze: [] });
  });
});

describe("AK49 Eigene Seiten statt Seiten des Exports", () => {
  let ordner: string;
  beforeEach(() => {
    ordner = mkdtempSync(path.join(tmpdir(), "immoboost-objekt-"));
  });
  afterEach(() => {
    rmSync(ordner, { recursive: true, force: true });
  });

  it("lässt die Seiten Details, Beschreibung und Galerie des Exports aus, wenn das Dossier sie selbst zeigt", async () => {
    const pdf = await exportPdf([{ titel: "Deckblatt" }, { titel: "Details zur Immobilie" }, { titel: "Beschreibung der Immobilie" }, { titel: "Galerie" }, { titel: "Erfundene Analyse" }, { titel: "Galerie der Region" }]);
    const alle = await rastereSeiten(pdf, [2, 3, 4, 5, 6]);
    expect(alle.bilder).toHaveLength(5);
    expect(alle.ausgelassen).toEqual([]);
    const r = await rastereSeiten(pdf, [2, 3, 4, 5, 6], { auslassen: ["details", "beschreibung", "galerie"] });
    expect(r.ausgelassen).toEqual([
      { seite: 2, art: "details" },
      { seite: 3, art: "beschreibung" },
      { seite: 4, art: "galerie" },
    ]);
    // Eine Seite, deren Überschrift nur mit „Galerie“ beginnt, bleibt.
    expect(r.bilder).toHaveLength(2);
    // Ohne eigene Galerie bleibt die Galerie des Exports.
    expect((await rastereSeiten(pdf, [2, 3, 4, 5, 6], { auslassen: ["details", "beschreibung"] })).bilder).toHaveLength(3);
  });

  it("baut aus der Eingabe Objektangaben und Stufen je Bereich, Annahmen sind markiert", async () => {
    const a = baueApp({ ordner, pdf: falschesPdf(), treiber: falscherTreiber() });
    const { id } = await bisDossierEntwurf(a);
    const o = baueObjekt(ladeDossier(a.teile, id)!.eingabe, "Haus mit Garten\nZimmer: 5\nRuhige Lage.");
    expect(o.angaben.find((x) => x.name.includes("Wohnfläche"))?.wert).toBe("140 m²");
    expect(o.angaben.every((x) => x.wert !== "leer")).toBe(true);
    expect(o.raeume).toHaveLength(4);
    for (const r of o.raeume) {
      expect(r.qualitaet).toMatchObject({ stufe: 2, von: 4, wort: "normal" });
      expect(r.zustand).toMatchObject({ stufe: 2, von: 3, wort: "gepflegt" });
      expect(r.annahme).toBe(true);
    }
    expect(o.text).toEqual({ titel: "Haus mit Garten", angaben: [{ name: "Zimmer", wert: "5" }], absaetze: ["Ruhige Lage."] });
  });

  it("zeigt im Dossier die Seiten „Ihr Objekt“ und „Galerie“ mit allen Fotos im selben Rahmen", async () => {
    const pdf = falschesPdf();
    const a = baueApp({ ordner, pdf, treiber: falscherTreiber() });
    const { id } = await bisDossierEntwurf(a);
    const pruefer = await meldeAn(a.app, "pruefer");
    expect((await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).status).toBe(200);
    const html = pdf.wert();
    expect(html).toContain("Teil 1 · Ihr Objekt");
    expect(html).toContain("Objektangaben");
    expect(html).toContain("Qualität und Zustand");
    expect(html).toContain("Beschreibung aus Ihrer Anzeige");
    expect(html).toContain('class="anzeige-titel"');
    expect(html).toContain("Teil 1 · Galerie");
    // Die Beispiel-Anzeige hat zwei Fotos. Jedes steht in einem Rahmen mit festem Seitenverhältnis (dossier.css).
    expect(html.split('class="galerie-bild"').length - 1).toBe(2);
    expect(html).not.toMatch(/pricehubble/i);
  });
});

describe("AK50 Das Blau des Dienstes wird Petrol, Balken verschwinden", () => {
  const punkt = async (bild: Buffer, x: number, y: number): Promise<number[]> => {
    const m = await sharp(bild).metadata();
    return [...(await sharp(bild).extract({ left: Math.round(x * m.width!), top: Math.round(y * m.height!), width: 1, height: 1 }).removeAlpha().raw().toBuffer())];
  };

  it("macht einen Balken weiß, seine Schrift Petrol und ein blaues Diagramm Petrol", async () => {
    const r = await rastereSeiten(await exportPdf([{ titel: "Deckblatt" }, { titel: "Erfundene Entwicklung", balken: true }, { titel: "Ende" }]), [2]);
    const bild = r.bilder[0]!.daten;
    // Mitten im früheren Balken, neben der Schrift: weiß.
    expect(await punkt(bild, 0.9, 0.05)).toEqual([255, 255, 255]);
    // Im Diagramm: Petrol.
    const balken = await punkt(bild, (230 / A4[0] - 8 / 210) / (194 / 210), ((A4[1] - 400) / A4[1] - 8 / 297) / (262 / 297));
    expect(balken.map((w, i) => Math.abs(w - [9, 61, 75][i]!) <= 6)).toEqual([true, true, true]);
    // Im ganzen Bild: kein Blau des Dienstes mehr, aber Petrol in der Zeile der Überschrift.
    const { data, info } = await sharp(bild).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let blau = 0;
    let petrolOben = 0;
    for (let i = 0; i < data.length; i += 3) {
      if (data[i]! < 40 && Math.abs(data[i + 1]! - 106) < 25 && data[i + 2]! > 150) blau++;
      const y = Math.floor(i / 3 / info.width);
      if (y < info.height * 0.12 && data[i]! < 40 && data[i + 1]! < 90 && data[i + 2]! < 105) petrolOben++;
    }
    expect(blau).toBe(0);
    expect(petrolOben).toBeGreaterThan(500);
  });

  it("lässt Farben in Ruhe, die nicht das Blau des Dienstes sind", () => {
    // Schwarz, Grau, helles Grau, ein anderes Blau, Rot: je ein Punkt.
    const farben = [0, 0, 0, 128, 128, 128, 240, 240, 240, 30, 60, 200, 200, 30, 30];
    const daten = Buffer.from(farben);
    faerbeUm(daten, 5, 1);
    expect([...daten]).toEqual(farben);
    // Volles Blau und eine helle Mischung mit Weiß werden Petrol in gleicher Stärke. Am Bildrand stünde ein Rest eines Balkens: der wird weiß.
    const blau = Buffer.from([255, 255, 255, 6, 106, 190, 152, 192, 228, 255, 255, 255, 6, 106, 190]);
    faerbeUm(blau, 5, 1);
    expect([...blau.subarray(3, 6)]).toEqual([9, 61, 75]);
    expect(blau[6]!).toBeGreaterThan(140);
    expect(blau[6]!).toBeLessThan(165);
    expect(blau[8]!).toBeLessThan(blau[6]! + 40);
    expect([...blau.subarray(12, 15)]).toEqual([255, 255, 255]);
  });
});
