import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hellerUndKlarer } from "../src/bild/aufhellen.js";
import { AUFHELLEN_MODELL, baueGalerie, istNurAufgehellt, VERMERK, VERMERK_AUFGEHELLT, vermerkFuer, type KiBildKern } from "../src/domain/galerie.js";
import { baueBildauftrag, istInnenraum, REGELN_EINRICHTEN } from "../src/dossier/bildauftrag.js";
import { liesPhWerte, werteAusSeite } from "../src/pdf/ph-werte.js";
import { bereiteGalerieVor, bucheErzeugung, deckelStand, entscheide, hellAlleAuf, ladeDossierBilder, ladeGalerie, ladeKiBilder, liesBildEin, schliesseBildwerkstatt } from "../src/vorgang/bildwerkstatt.js";
import { kaufeDossier } from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { baueApp, besuche, bisReport, formular, meldeAn } from "./hilfe.js";

// 0.9.0: Ist und Soll in der Bildwerkstatt (Nachtrag zu ADR 0010) und Werte aus dem PriceHubble-PDF.

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-istsoll-"));
});
afterEach(() => rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const testBild = (farbe = "#6b6f72", breite = 1264, hoehe = 841): Promise<Buffer> =>
  sharp({ create: { width: breite, height: hoehe, channels: 3, background: farbe } }).jpeg().toBuffer();

async function bisBildwerkstatt() {
  const a = baueApp({ ordner });
  const s = await bisReport(a);
  expect((await kaufeAnzeige(a.teile, s.id)).ok).toBe(true);
  expect(kaufeDossier(a.teile, s.id, "")).toEqual({ ok: true });
  return { a, id: s.id };
}

const ki = (x: Partial<KiBildKern> & Pick<KiBildKern, "id" | "art">): KiBildKern => ({ bezugBild: null, motiv: null, datei: `ki-${x.id}.jpg`, status: "angenommen", ...x });

describe("Ist: Aufhellen ohne KI", () => {
  it("macht ein dunkles Foto heller, ohne Größe oder Seitenverhältnis zu ändern", async () => {
    // Verlauf von fast schwarz nach mittelgrau: ein zu dunkles Foto.
    const roh = Buffer.alloc(300 * 200 * 3);
    for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) roh.fill(20 + Math.round((x / 300) * 90), (y * 300 + x) * 3, (y * 300 + x) * 3 + 3);
    const dunkel = await sharp(roh, { raw: { width: 300, height: 200, channels: 3 } }).jpeg().toBuffer();
    const hell = await hellerUndKlarer(dunkel);
    expect([hell.breite, hell.hoehe]).toEqual([300, 200]);
    const mittel = async (b: Buffer) => (await sharp(b).stats()).channels[0]!.mean;
    expect(await mittel(hell.daten)).toBeGreaterThan((await mittel(dunkel)) + 20);
  });

  it("legt je Foto der Anzeige eine Fassung an, ohne Buchung und ohne den Deckel zu berühren, und nur einmal", async () => {
    const { a, id } = await bisBildwerkstatt();
    const vorher = deckelStand(a.teile, id);
    const r = await hellAlleAuf(a.teile, id);
    expect(r).toEqual({ ok: true, anzahl: 2 });
    const bilder = ladeKiBilder(a.teile, id);
    expect(bilder.map((k) => [k.art, k.herkunft, k.modell, k.credits, k.bezugBild, k.status])).toEqual([
      ["aufgewertet", "lokal", AUFHELLEN_MODELL, 0, 1, "offen"],
      ["aufgewertet", "lokal", AUFHELLEN_MODELL, 0, 2, "offen"],
    ]);
    expect(deckelStand(a.teile, id)).toEqual(vorher);
    expect(await hellAlleAuf(a.teile, id)).toEqual({ ok: true, anzahl: 0 });
  });

  it("geht angenommen in die Galerie, ohne KI-Vermerk im Bild", async () => {
    const { a, id } = await bisBildwerkstatt();
    await hellAlleAuf(a.teile, id);
    const [erstes, zweites] = ladeKiBilder(a.teile, id);
    entscheide(a.teile, id, erstes!.id, "Prüferin", "angenommen");
    entscheide(a.teile, id, zweites!.id, "Prüferin", "verworfen");
    expect(ladeGalerie(a.teile, id).map((e) => [e.nummer, e.quelle, e.nurAufgehellt])).toEqual([
      [1, "aufgewertet", true],
      [2, "original", false],
    ]);
    expect((await schliesseBildwerkstatt(a.teile, id, "Prüferin", "freigegeben")).ok).toBe(true);
    const pfade = await bereiteGalerieVor(a.teile, id);
    expect(pfade.map((p) => path.basename(p))).toEqual(["01-foto-1-aufgehellt.jpg", "02-foto-2.jpg"]);
    // Die hochgeladene Datei ist die gespeicherte Fassung, Byte für Byte: Es ist kein Vermerk hineingezeichnet.
    const gespeichert = readFileSync(path.join(ordner, "bildwerkstatt", id, "ki", erstes!.datei));
    expect(readFileSync(pfade[0]!).equals(gespeichert)).toBe(true);
  });

  it("heißt nie „KI-aufgewertet“", () => {
    const lokal = { art: "aufgewertet" as const, modell: AUFHELLEN_MODELL };
    expect(istNurAufgehellt(lokal)).toBe(true);
    expect(vermerkFuer(lokal)).toBe(VERMERK_AUFGEHELLT);
    expect(vermerkFuer({ art: "aufgewertet", modell: "seedream_5_5" })).toBe(VERMERK.aufgewertet);
    expect(istNurAufgehellt({ art: "einrichtung", modell: AUFHELLEN_MODELL })).toBe(false);
  });
});

describe("Soll: Einrichtungsvorschlag", () => {
  it("kommt nie in die Galerie, auch nicht angenommen und mit Bezug auf ein Foto", () => {
    const originale = [{ nummer: 1, datei: "1.jpg" }];
    const galerie = baueGalerie({ originale, kiBilder: [ki({ id: 7, art: "einrichtung", bezugBild: 1 })], wahl: null, mitKi: true });
    expect(galerie).toEqual([{ nummer: 1, quelle: "original", kiId: null, datei: "1.jpg", nurAufgehellt: false }]);
  });

  it("erkennt Innenräume am Motiv und schreibt nur für sie eine Anweisung mit den festen Regeln", () => {
    expect(["Wohnzimmer", "Küche mit Essplatz", "Bad", "leerer Innenraum", "Kinderzimmer"].every(istInnenraum)).toBe(true);
    expect(["Außenansicht Straße", "Garten", "Terrasse am Wohnzimmer", "Grundriss", "Garage"].some(istInnenraum)).toBe(false);
    const auftrag = baueBildauftrag({
      vorgang: "v",
      titel: null,
      bilder: [
        { nummer: 1, motiv: "Außenansicht", qualitaet: "mittel", hinweis: "" },
        { nummer: 2, motiv: "Wohnzimmer, leer", qualitaet: "mittel", hinweis: "" },
        { nummer: 3, motiv: "Schlafzimmer", qualitaet: "schwach", hinweis: "unscharf" },
      ],
      fotos: [],
      originale: [1, 2, 3].map((nummer) => ({ nummer, pfad: `/x/${nummer}.jpg`, breite: 1200, hoehe: 800 })),
    });
    // Foto 3 ist unscharf: kein Aufwerten und auch kein Einrichtungsvorschlag.
    expect(auftrag.einrichten.map((e) => e.nummer)).toEqual([2]);
    expect(auftrag.regelnEinrichten).toBe(REGELN_EINRICHTEN);
    for (const regel of REGELN_EINRICHTEN) expect(auftrag.einrichten[0]!.anweisung).toContain(regel);
    expect(auftrag.einrichten[0]!.seitenverhaeltnis).toBe("3:2");
  });

  it("wird gebucht und eingelesen wie jedes KI-Bild und steht nach der Freigabe nur im Foto-Leitfaden", async () => {
    const { a, id } = await bisBildwerkstatt();
    const b = bucheErzeugung(a.teile, id, "nano_banana_pro");
    if (!b.ok) throw new Error(b.grund);
    const r = await liesBildEin(a.teile, id, { buchung: b.buchung, daten: await testBild("#c9a27a"), art: "einrichtung", bezug: 1 });
    if (!r.ok) throw new Error(r.grund);
    expect(deckelStand(a.teile, id).imDossier).toBe(1);
    expect((await liesBildEin(a.teile, id, { buchung: b.buchung, daten: await testBild(), art: "einrichtung", bezug: 99 })).ok).toBe(false);
    entscheide(a.teile, id, r.kiId, "Prüferin", "angenommen");
    expect(ladeGalerie(a.teile, id).every((e) => e.quelle === "original")).toBe(true);
    expect((await schliesseBildwerkstatt(a.teile, id, "Prüferin", "freigegeben")).ok).toBe(true);
    expect((await bereiteGalerieVor(a.teile, id)).map((p) => path.basename(p))).toEqual(["01-foto-1.jpg", "02-foto-2.jpg"]);
    const bilder = await ladeDossierBilder(a.teile, id);
    expect(bilder.einrichtungen.map((e) => [e.nummer, e.ist.startsWith("data:image/jpeg"), e.soll.startsWith("data:image/jpeg")])).toEqual([[1, true, true]]);
    expect(bilder.vergleiche).toEqual([]);
  });

  it("steht auf der Prüfer-Seite unter „Soll“, mit Vermerk, neben dem Knopf zum Aufhellen", async () => {
    const { a, id } = await bisBildwerkstatt();
    const cookie = await meldeAn(a.app, "pruefer");
    const vorher = await besuche(a.app, `/pruefer/${id}/bilder`, cookie);
    expect(vorher.html).toContain("Alle 2 Fotos aufhellen (ohne KI, 0 Credits)");
    const res = await a.app.request(`/pruefer/${id}/bilder/aufhellen`, { method: "POST", headers: { cookie: vorher.cookies }, body: formular({ _t: vorher.token }) });
    expect(res.status).toBe(303);
    const seite = (await besuche(a.app, `/pruefer/${id}/bilder`, vorher.cookies)).html;
    expect(seite).toContain(VERMERK_AUFGEHELLT);
    expect(seite).toContain("auf diesem Rechner gerechnet, ohne KI");
    expect(seite).not.toContain("Fotos aufhellen (ohne KI");
    expect(seite).toContain('data-zoom="foto-1"');
  });
});

describe("Werte aus dem PriceHubble-PDF", () => {
  const SATZ = ["DerPreisfürdieseImmobiliewirdbasierendaufunsererAnalyseähnlicherImmobilienauf412.300€geschätzt.", "DerPreiswirdwahrscheinlichzwischen389.500€und468.900€liegen."];

  it("liest Marktwert und Spanne, wenn Satz und Dreierzeile dieselben Zahlen nennen", () => {
    expect(werteAusSeite(["MindestpreisIhreImmobilieMaximalpreis", "389.500€412.300€468.900€", ...SATZ])).toEqual({ wertEur: 412300, untenEur: 389500, obenEur: 468900 });
  });

  it("liefert nichts, wenn die Gegenprobe fehlt oder widerspricht", () => {
    expect(werteAusSeite(SATZ)).toBeNull();
    expect(werteAusSeite(["389.500€412.400€468.900€", ...SATZ])).toBeNull();
    expect(werteAusSeite(["389.500€412.300€468.900€"])).toBeNull();
    expect(werteAusSeite(["Vergleichsangebot702.526€", "229.000€629.000€702.526€"])).toBeNull();
  });

  it("findet die Werte in einem PDF auf der letzten Seite, auch gesperrt gesetzt", async () => {
    const doc = await PDFDocument.create();
    const schrift = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([595, 842]).drawText("Vergleichsangebote 702.526 EUR", { x: 50, y: 700, size: 12, font: schrift });
    const seite = doc.addPage([595, 842]);
    const zeile = (text: string, y: number) => seite.drawText(text, { x: 40, y, size: 11, font: schrift });
    zeile("Mindestpreis          Ihre Immobilie          Maximalpreis", 720);
    // WinAnsi kennt das Euro-Zeichen. Gesperrt gesetzt wie im echten Export.
    zeile("3 89 . 50 0 €        4 12 . 30 0 €        468 . 90 0 €", 692);
    zeile("D e r Pre is wird au f 412.300 € g e s ch ä tz t.", 432);
    zeile("D e r Pre is wird wah rs ch e in lich z wis ch e n 389.500 € u n d 468.900 € lie g e n .", 418);
    const werte = await liesPhWerte(Buffer.from(await doc.save()));
    expect(werte).toEqual({ wertEur: 412300, untenEur: 389500, obenEur: 468900, seite: 2 });
  });

  it("liefert nichts zu einem PDF ohne Preisstrategie und wirft nie", async () => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText("Platzhalter der nachgebauten Seite", { x: 50, y: 700, size: 12 });
    expect(await liesPhWerte(Buffer.from(await doc.save()))).toBeNull();
    expect(await liesPhWerte(Buffer.from("kein pdf"))).toBeNull();
  });
});
