import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pruefePlatz, tagVon } from "../src/domain/bilddeckel.js";
import { aendereWahl, baueGalerie, VERMERK, type GalerieWahl, type KiBildKern } from "../src/domain/galerie.js";
import { darfWechseln } from "../src/domain/zustand.js";
import { baueBildauftrag, REGELN_AUFWERTEN } from "../src/dossier/bildauftrag.js";
import { ANLEITUNGEN } from "../src/dossier/foto-leitfaden.js";
import { baueVermarktungsplan } from "../src/dossier/vermarktung.js";
import { baueUnterlagen } from "../src/dossier/unterlagen.js";
import {
  aendereGalerie,
  bereiteGalerieVor,
  bucheErzeugung,
  deckelStand,
  entscheide,
  ladeDemoBilder,
  ladeGalerie,
  ladeKiBilder,
  liesBildEin,
  nimmHandBild,
  schliesseBildwerkstatt,
  storniere,
  verwerfeBuchung,
} from "../src/vorgang/bildwerkstatt.js";
import { leseZustand } from "../src/vorgang/dienst.js";
import { kaufeDossier, ladeDossier, starteLauf } from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { baueApp, besuche, bisReport, demo, demoAntwort, falschesPdf, falscherTreiber, formular, meldeAn } from "./hilfe.js";

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-bild-"));
});
afterEach(() => rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

/** Ein einfarbiges Testbild im Seitenverhältnis der Demo-Fotos. */
const testBild = (farbe = "#7a8f6a", breite = 1264, hoehe = 841): Promise<Buffer> =>
  sharp({ create: { width: breite, height: hoehe, channels: 3, background: farbe } }).jpeg().toBuffer();

/** Bis zum bezahlten Hausdossier: Der Vorgang wartet auf die Bildwerkstatt. */
async function bisBildwerkstatt(o: Parameters<typeof baueApp>[0]) {
  const a = baueApp(o);
  const s = await bisReport(a);
  expect((await kaufeAnzeige(a.teile, s.id)).ok).toBe(true);
  expect(kaufeDossier(a.teile, s.id, "")).toEqual({ ok: true });
  return { a, id: s.id, cookies: s.cookies };
}

/** Bucht und liest ein Bild ein, wie die Claude-Session es tut. */
async function liesEin(a: ReturnType<typeof baueApp>, id: string, p: { art: "aufgewertet"; bezug: number } | { art: "vorlage"; motiv: string }, modell = "seedream_5_5"): Promise<number> {
  const b = bucheErzeugung(a.teile, id, modell);
  if (!b.ok) throw new Error(`Buchung abgelehnt: ${b.grund}`);
  const r = await liesBildEin(a.teile, id, { buchung: b.buchung, daten: await testBild("#c9a27a"), ...p });
  if (!r.ok) throw new Error(`Einlesen abgelehnt: ${r.grund}`);
  return r.kiId;
}

const ki = (x: Partial<KiBildKern> & Pick<KiBildKern, "id" | "art">): KiBildKern => ({ bezugBild: null, motiv: null, datei: `ki-${x.id}.jpg`, status: "angenommen", ...x });

describe("AK32 Zustand: Der Lauf startet erst nach der Bildwerkstatt", () => {
  it("erlaubt dossier_bezahlt → bilder_fertig → ph_laeuft und nie den Sprung daran vorbei", () => {
    expect(darfWechseln("dossier_bezahlt", "bilder_fertig")).toBe(true);
    expect(darfWechseln("bilder_fertig", "ph_laeuft")).toBe(true);
    expect(darfWechseln("dossier_bezahlt", "ph_laeuft")).toBe(false);
    expect(darfWechseln("bilder_fertig", "dossier_entwurf")).toBe(false);
  });

  it("startet nach dem Kauf keinen Lauf: Der Vorgang wartet, der Verkäufer sieht einen ehrlichen Schritt ohne Balken", async () => {
    const treiber = falscherTreiber();
    const a = baueApp({ ordner, treiber });
    const s = await bisReport(a);
    await kaufeAnzeige(a.teile, s.id);
    const seite = await besuche(a.app, `/v/${s.id}/dossier-angebot`, s.cookies);
    const kauf = await a.app.request(`/v/${s.id}/dossier-kaufen`, { method: "POST", headers: { cookie: seite.cookies }, body: formular({ _t: seite.token, strasse: "" }) });
    expect(kauf.status).toBe(303);
    await a.ruhe();
    expect(leseZustand(a.db, s.id)).toBe("dossier_bezahlt");
    expect(treiber.auftraege).toHaveLength(0);
    expect(starteLauf(a.teile, s.id)).toEqual({ ok: false, grund: "zustand" });

    const { html } = await besuche(a.app, `/v/${s.id}/dossier`, seite.cookies);
    expect(html).toContain("Wir bereiten Ihre Fotos auf");
    expect(html).toContain("Fotos aufbereiten");
    // Handarbeit: kein Balken, keine Prozentzahl, keine Restzeit.
    expect(html).not.toContain("<progress");
    expect(html).not.toMatch(/noch etwa|gleich fertig/);
    expect(html).not.toContain('data-status="laeuft"');
  });

  it("schreibt mit dem Kauf den Bildauftrag als Datei", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const datei = path.join(ordner, "bildwerkstatt", id, "auftrag.json");
    expect(existsSync(datei)).toBe(true);
    const auftrag = JSON.parse(readFileSync(datei, "utf8")) as { vorgang: string; aufwerten: { nummer: number; eignung: string }[]; vorlagen: { kennung: string }[] };
    expect(auftrag.vorgang).toBe(id);
    expect(auftrag.aufwerten.map((x) => x.nummer)).toEqual([1, 2]);
    expect(auftrag.vorlagen.length).toBeGreaterThan(3);
    expect(ladeDossier(a.teile, id)?.bilderStand).toBe("offen");
  });
});

describe("AK33 Bildauftrag nach festen Regeln", () => {
  const plan = baueVermarktungsplan({
    typ: "Haus",
    eckdaten: demoAntwort.eckdaten,
    text: demo.text,
    bilder: demoAntwort.bilder,
    fragen: [],
    verkaufskiller: [],
    unterlagen: baueUnterlagen({ text: demo.text, typ: "Haus", bilder: demoAntwort.bilder }),
    neueAnzeigeTitel: null,
    kapitalMonatEur: null,
  });
  const auftrag = baueBildauftrag({
    vorgang: "TestVorgang01234567890",
    titel: "Beispiel",
    bilder: demoAntwort.bilder,
    fotos: plan.fotos,
    originale: [
      { nummer: 1, pfad: "C:/x/1.jpg", breite: 1264, hoehe: 841 },
      { nummer: 2, pfad: "C:/x/2.jpg", breite: 1264, hoehe: 841 },
    ],
  });

  it("wertet ein mittleres Foto auf und lässt eine Dublette liegen", () => {
    const [eins, zwei] = auftrag.aufwerten;
    expect(eins).toMatchObject({ nummer: 1, eignung: "aufwerten", seitenverhaeltnis: "3:2" });
    // Der Hinweis des Checks steht als Zitat in der Anweisung, hinter den festen Regeln.
    expect(eins!.anweisung).toContain("„grauer Himmel, Mülltonne im Vordergrund“");
    expect(eins!.anweisung.indexOf(REGELN_AUFWERTEN[0]!)).toBeLessThan(eins!.anweisung.indexOf("grauer Himmel"));
    expect(zwei).toMatchObject({ nummer: 2, eignung: "ungeeignet" });
    expect(zwei!.grund).toMatch(/Dublette/);
  });

  it("nennt zu jedem fehlenden Motiv Beispielbild und Aufnahme-Anleitung", () => {
    const namen = auftrag.vorlagen.map((v) => v.kennung);
    expect(namen).toEqual(expect.arrayContaining(["wohnzimmer", "kueche", "bad", "schlafzimmer", "garten", "terrasse", "garage"]));
    // Die Außenansicht gibt es schon: keine Vorlage.
    expect(namen).not.toContain("aussenansicht");
    for (const v of auftrag.vorlagen) {
      expect(v.anleitung.standpunkt.length).toBeGreaterThan(10);
      expect(v.anleitung.hoehe.length).toBeGreaterThan(5);
      expect(v.anleitung.tageszeit.length).toBeGreaterThan(5);
      expect(v.anleitung.format).toMatch(/Querformat|Scan|PDF/);
      expect(v.anleitung.wegraeumen.length).toBeGreaterThan(5);
    }
    // Der Grundriss ist kein Foto: Er steht auf der Liste, aber ohne Beispielbild.
    expect(auftrag.vorlagen.find((v) => v.kennung === "grundriss")?.beispiel).toBeNull();
    expect(auftrag.vorlagen.find((v) => v.kennung === "wohnzimmer")?.beispiel).toMatch(/neutral/i);
  });

  it("hat für jedes Motiv der Foto-Liste eine Anleitung", () => {
    for (const f of plan.fotos) expect(ANLEITUNGEN[f.kennung], f.name).toBeDefined();
  });
});

describe("AK36 Nur echte Fotos in die Galerie", () => {
  const originale = [
    { nummer: 1, datei: "a.jpg" },
    { nummer: 2, datei: "b.jpg" },
    { nummer: 3, datei: "c.jpg" },
  ];

  it("lässt eine Vorlage nie durch, auch nicht angenommen und auch nicht mit Bezug", () => {
    const g = baueGalerie({
      originale,
      mitKi: true,
      wahl: null,
      kiBilder: [ki({ id: 7, art: "vorlage", motiv: "wohnzimmer" }), ki({ id: 8, art: "vorlage", motiv: "kueche", bezugBild: 2 })],
    });
    expect(g.map((x) => x.datei)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(g.every((x) => x.quelle === "original")).toBe(true);
  });

  it("ersetzt ein Original nur durch seine angenommene aufgewertete Fassung", () => {
    const g = baueGalerie({
      originale,
      mitKi: true,
      wahl: null,
      kiBilder: [
        ki({ id: 1, art: "aufgewertet", bezugBild: 1 }),
        ki({ id: 2, art: "aufgewertet", bezugBild: 2, status: "offen" }),
        ki({ id: 3, art: "aufgewertet", bezugBild: 3, status: "verworfen" }),
        // Bezug auf ein Foto, das es nicht gibt: fliegt raus.
        ki({ id: 4, art: "aufgewertet", bezugBild: 9 }),
      ],
    });
    expect(g).toEqual([
      { nummer: 1, quelle: "aufgewertet", kiId: 1, datei: "ki-1.jpg", nurAufgehellt: false },
      { nummer: 2, quelle: "original", kiId: null, datei: "b.jpg", nurAufgehellt: false },
      { nummer: 3, quelle: "original", kiId: null, datei: "c.jpg", nurAufgehellt: false },
    ]);
  });

  it("nimmt ohne Freigabe der Bilder nur Originale", () => {
    const g = baueGalerie({ originale, mitKi: false, wahl: null, kiBilder: [ki({ id: 1, art: "aufgewertet", bezugBild: 1 })] });
    expect(g.map((x) => x.quelle)).toEqual(["original", "original", "original"]);
  });

  it("hält die Reihenfolge des Prüfers: Titelbild zuerst, herausgenommene Fotos fehlen", () => {
    let wahl: GalerieWahl | null = null;
    wahl = aendereWahl(wahl, originale, 3, "titel");
    expect(baueGalerie({ originale, mitKi: true, wahl, kiBilder: [] }).map((x) => x.nummer)).toEqual([3, 1, 2]);
    wahl = aendereWahl(wahl, originale, 2, "hoch");
    expect(wahl.reihenfolge).toEqual([3, 2, 1]);
    wahl = aendereWahl(wahl, originale, 3, "runter");
    expect(wahl.reihenfolge).toEqual([2, 3, 1]);
    wahl = aendereWahl(wahl, originale, 3, "raus");
    expect(baueGalerie({ originale, mitKi: true, wahl, kiBilder: [] }).map((x) => x.nummer)).toEqual([2, 1]);
    wahl = aendereWahl(wahl, originale, 3, "rein");
    expect(baueGalerie({ originale, mitKi: true, wahl, kiBilder: [] }).map((x) => x.nummer)).toEqual([2, 3, 1]);
    // Eine Wahl mit unbekannten oder doppelten Nummern wird bereinigt, fehlende Fotos hängen hinten an.
    expect(baueGalerie({ originale, mitKi: true, wahl: { reihenfolge: [9, 2, 2], ohne: [7] }, kiBilder: [] }).map((x) => x.nummer)).toEqual([2, 1, 3]);
  });

  it("kennt genau drei Vermerke für KI-Bilder", () => {
    expect(VERMERK).toEqual({ aufgewertet: "KI-aufgewertet", vorlage: "Beispielbild, kein Foto Ihres Hauses", einrichtung: "Einrichtungsvorschlag, mit KI erstellt" });
  });

  it("lädt nur Fotos und angenommene aufgewertete Fassungen hoch, nie eine Vorlage", async () => {
    const treiber = falscherTreiber();
    const { a, id } = await bisBildwerkstatt({ ordner, treiber });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    const vorlage = await liesEin(a, id, { art: "vorlage", motiv: "wohnzimmer" });
    expect(entscheide(a.teile, id, besser, "Prüfer", "angenommen")).toEqual({ ok: true });
    expect(entscheide(a.teile, id, vorlage, "Prüfer", "angenommen")).toEqual({ ok: true });
    expect(ladeGalerie(a.teile, id).map((x) => x.quelle)).toEqual(["aufgewertet", "original"]);

    const ende = await schliesseBildwerkstatt(a.teile, id, "Prüfer", "freigegeben");
    expect(ende.ok).toBe(true);
    expect(leseZustand(a.db, id)).toBe("bilder_fertig");
    const lauf = starteLauf(a.teile, id);
    if (!lauf.ok) throw new Error(lauf.grund);
    await lauf.fertig;

    const fotos = treiber.auftraege[0]!.fotos;
    expect(fotos.map((f) => path.basename(f))).toEqual(["01-foto-1-ki-aufgewertet.jpg", "02-foto-2.jpg"]);
    // Die Datei der Vorlage liegt nirgends im Upload-Ordner.
    const vorlageDatei = ladeKiBilder(a.teile, id).find((k) => k.id === vorlage)!.datei;
    expect(fotos.some((f) => f.includes(vorlageDatei))).toBe(false);
    expect(fotos.every((f) => existsSync(f))).toBe(true);
  });

  it("zeichnet den Vermerk in die Upload-Datei der aufgewerteten Fassung", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    entscheide(a.teile, id, besser, "Prüfer", "angenommen");
    await schliesseBildwerkstatt(a.teile, id, "Prüfer", "freigegeben");
    const [erste] = await bereiteGalerieVor(a.teile, id);
    const roh = await sharp(erste!).raw().toBuffer({ resolveWithObject: true });
    // Das Testbild ist einfarbig. Unten links steht jetzt der Vermerk: Dort gibt es dunkle Punkte, oben rechts nicht.
    const hell = (x: number, y: number): number => roh.data[(y * roh.info.width + x) * roh.info.channels]!;
    let dunkel = 0;
    for (let y = roh.info.height - 60; y < roh.info.height - 10; y += 2) for (let x = 10; x < 330; x += 2) if (hell(x, y) < 90) dunkel++;
    expect(dunkel).toBeGreaterThan(200);
    expect(hell(roh.info.width - 20, 20)).toBeGreaterThan(150);
  });

  it("fährt ohne KI-Bilder fort: Dann gehen nur die Fotos der Anzeige hoch", async () => {
    const treiber = falscherTreiber();
    const { a, id } = await bisBildwerkstatt({ ordner, treiber });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    entscheide(a.teile, id, besser, "Prüfer", "angenommen");
    expect((await schliesseBildwerkstatt(a.teile, id, "Prüfer", "ohne_ki")).ok).toBe(true);
    const lauf = starteLauf(a.teile, id);
    if (!lauf.ok) throw new Error(lauf.grund);
    await lauf.fertig;
    expect(treiber.auftraege[0]!.fotos.map((f) => path.basename(f))).toEqual(["01-foto-1.jpg", "02-foto-2.jpg"]);
  });

  it("gibt die Bilder nicht frei, solange über eines nicht entschieden ist, und ändert nach dem Abschluss nichts mehr", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    expect(await schliesseBildwerkstatt(a.teile, id, "Prüfer", "freigegeben")).toEqual({ ok: false, grund: "offen" });
    expect(entscheide(a.teile, id, besser, "Prüfer", "verworfen")).toEqual({ ok: true });
    expect((await schliesseBildwerkstatt(a.teile, id, "Prüfer", "freigegeben")).ok).toBe(true);
    expect(entscheide(a.teile, id, besser, "Prüfer", "angenommen")).toEqual({ ok: false, grund: "zustand" });
    expect(aendereGalerie(a.teile, id, 2, "titel")).toEqual({ ok: false, grund: "zustand" });
    expect(bucheErzeugung(a.teile, id, "seedream_5_5")).toMatchObject({ ok: false, grund: "zustand" });
    expect(await schliesseBildwerkstatt(a.teile, id, "Prüfer", "ohne_ki")).toEqual({ ok: false, grund: "zustand" });
  });

  it("lässt je Originalfoto nur eine angenommene Fassung gelten", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const eins = await liesEin(a, id, { art: "aufgewertet", bezug: 1 }, "seedream_5_5");
    const zwei = await liesEin(a, id, { art: "aufgewertet", bezug: 1 }, "nano_banana_pro");
    entscheide(a.teile, id, eins, "Prüfer", "angenommen");
    entscheide(a.teile, id, zwei, "Prüfer", "angenommen");
    const bilder = ladeKiBilder(a.teile, id);
    expect(bilder.find((k) => k.id === eins)!.status).toBe("verworfen");
    expect(bilder.find((k) => k.id === zwei)!.status).toBe("angenommen");
    expect(ladeGalerie(a.teile, id)[0]).toMatchObject({ nummer: 1, quelle: "aufgewertet", kiId: zwei });
  });
});

describe("AK34 Deckel: erst buchen, dann erzeugen", () => {
  it("rechnet den Platz: Tagesdeckel und Grenze je Dossier", () => {
    const stand = { verbrauchtHeute: 97, deckelTag: 100, imDossier: 3, maxJeDossier: 12 };
    expect(pruefePlatz(stand, 2)).toEqual({ ok: true });
    expect(pruefePlatz(stand, 3)).toEqual({ ok: true });
    expect(pruefePlatz(stand, 3.5)).toEqual({ ok: false, grund: "tagesdeckel" });
    expect(pruefePlatz({ ...stand, imDossier: 12 }, 1)).toEqual({ ok: false, grund: "dossier_voll" });
    expect(tagVon(new Date(2026, 11, 3, 23, 59))).toBe("2026-12-03");
  });

  it("bucht mit dem Preis des Modells und lehnt unbekannte Modelle ab", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const b = bucheErzeugung(a.teile, id, "nano_banana_pro");
    expect(b).toMatchObject({ ok: true, credits: 2 });
    expect(bucheErzeugung(a.teile, id, "seedream_5_5")).toMatchObject({ ok: true, credits: 1.5 });
    expect(bucheErzeugung(a.teile, id, "irgendwas")).toMatchObject({ ok: false, grund: "modell" });
    expect(deckelStand(a.teile, id)).toMatchObject({ verbrauchtHeute: 3.5, deckelTag: 100, freiHeute: 96.5, imDossier: 2, maxJeDossier: 12 });
  });

  it("lehnt die Buchung ab, die den Tag über den Deckel brächte, und zählt am nächsten Tag neu", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    a.teile.konfig.bilder.creditsProTag = 4;
    const heute = new Date(2026, 11, 3, 10, 0);
    expect(bucheErzeugung(a.teile, id, "nano_banana_pro", { jetzt: heute }).ok).toBe(true);
    expect(bucheErzeugung(a.teile, id, "nano_banana_pro", { jetzt: heute }).ok).toBe(true);
    const zuViel = bucheErzeugung(a.teile, id, "seedream_5_5", { jetzt: heute });
    expect(zuViel).toMatchObject({ ok: false, grund: "tagesdeckel" });
    expect(deckelStand(a.teile, id, heute).verbrauchtHeute).toBe(4);
    expect(bucheErzeugung(a.teile, id, "seedream_5_5", { jetzt: new Date(2026, 11, 4, 0, 1) }).ok).toBe(true);
  });

  it("lehnt das 13. KI-Bild eines Dossiers ab", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    for (let i = 0; i < 12; i++) expect(bucheErzeugung(a.teile, id, "seedream_5_5").ok).toBe(true);
    expect(bucheErzeugung(a.teile, id, "seedream_5_5")).toMatchObject({ ok: false, grund: "dossier_voll" });
    // Auch der Hand-Upload kommt an der Grenze nicht vorbei.
    expect(await nimmHandBild(a.teile, id, { daten: await testBild(), art: "vorlage", motiv: "bad", modell: "von Hand", credits: 0 })).toEqual({ ok: false, grund: "dossier_voll" });
  });

  it("liest nichts ein ohne gültige, freie Buchung desselben Vorgangs", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const daten = await testBild();
    expect(await liesBildEin(a.teile, id, { buchung: 999, daten, art: "aufgewertet", bezug: 1 })).toEqual({ ok: false, grund: "buchung" });
    const b = bucheErzeugung(a.teile, id, "seedream_5_5");
    if (!b.ok) throw new Error("Buchung");
    expect((await liesBildEin(a.teile, id, { buchung: b.buchung, daten, art: "aufgewertet", bezug: 1 })).ok).toBe(true);
    // Dieselbe Buchung gilt nur einmal.
    expect(await liesBildEin(a.teile, id, { buchung: b.buchung, daten, art: "aufgewertet", bezug: 1 })).toEqual({ ok: false, grund: "buchung" });
    // Eine Buchung eines anderen Vorgangs gilt hier nicht.
    const s2 = await bisReport(a, { email: "zweite@beispiel.example" });
    await kaufeAnzeige(a.teile, s2.id);
    kaufeDossier(a.teile, s2.id, "");
    const fremd = bucheErzeugung(a.teile, s2.id, "seedream_5_5");
    if (!fremd.ok) throw new Error("Buchung");
    expect(await liesBildEin(a.teile, id, { buchung: fremd.buchung, daten, art: "vorlage", motiv: "bad" })).toEqual({ ok: false, grund: "buchung" });
    expect(ladeKiBilder(a.teile, id)).toHaveLength(1);
  });

  it("prüft Bezug, Motiv und Datei beim Einlesen", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const buche = (): number => {
      const b = bucheErzeugung(a.teile, id, "seedream_5_5");
      if (!b.ok) throw new Error("Buchung");
      return b.buchung;
    };
    const daten = await testBild();
    expect(await liesBildEin(a.teile, id, { buchung: buche(), daten, art: "aufgewertet", bezug: 5 })).toEqual({ ok: false, grund: "bezug" });
    expect(await liesBildEin(a.teile, id, { buchung: buche(), daten, art: "vorlage", motiv: "pool" })).toEqual({ ok: false, grund: "motiv" });
    expect(await liesBildEin(a.teile, id, { buchung: buche(), daten: Buffer.from("kein bild"), art: "vorlage", motiv: "bad" })).toEqual({ ok: false, grund: "bild" });
    // Eine abgelehnte Datei verbraucht die Buchung nicht.
    const b = buche();
    expect(await liesBildEin(a.teile, id, { buchung: b, daten: Buffer.from("kein bild"), art: "vorlage", motiv: "bad" })).toEqual({ ok: false, grund: "bild" });
    expect((await liesBildEin(a.teile, id, { buchung: b, daten, art: "vorlage", motiv: "bad" })).ok).toBe(true);
  });

  it("gibt bei Storno den Platz frei, bei einer verworfenen Erzeugung nicht", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const eins = bucheErzeugung(a.teile, id, "nano_banana_pro");
    const zwei = bucheErzeugung(a.teile, id, "nano_banana_pro");
    if (!eins.ok || !zwei.ok) throw new Error("Buchung");
    expect(storniere(a.teile, eins.buchung, "Higgsfield hat abgebrochen, nichts abgebucht")).toEqual({ ok: true });
    expect(verwerfeBuchung(a.teile, zwei.buchung, "Haus verändert: Gaube fehlt")).toEqual({ ok: true });
    expect(deckelStand(a.teile, id)).toMatchObject({ verbrauchtHeute: 2, imDossier: 1 });
    // Eine erledigte Buchung lässt sich nicht noch einmal ändern.
    expect(storniere(a.teile, zwei.buchung, "x")).toEqual({ ok: false, grund: "status" });
    expect(storniere(a.teile, 999, "x")).toEqual({ ok: false, grund: "unbekannt" });
  });
});

describe("AK35 Prüfer-Seite der Bildwerkstatt", () => {
  it("liegt hinter der Prüfer-Anmeldung", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const ohne = await a.app.request(`/pruefer/${id}/bilder`);
    expect(ohne.status).toBe(303);
    expect(ohne.headers.get("location")).toContain("/anmelden");
    const makler = await meldeAn(a.app, "makler");
    expect((await a.app.request(`/pruefer/${id}/bilder`, { headers: { cookie: makler } })).status).toBe(403);
    const bild = await a.app.request(`/pruefer/${id}/bilder/ki/1`);
    expect(bild.status).toBe(303);
  });

  it("zeigt Auftrag, Vergleich, Vorlagen, Deckel und beide Wege zum Abschluss", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    await liesEin(a, id, { art: "vorlage", motiv: "wohnzimmer" });
    const cookie = await meldeAn(a.app, "pruefer");
    const { html, res } = await besuche(a.app, `/pruefer/${id}/bilder`, cookie);
    expect(res.status).toBe(200);
    expect(html).toContain("Bildwerkstatt");
    // Original und aufgewertete Fassung nebeneinander.
    expect(html).toContain(`/v/${id}/bild/1`);
    expect(html).toContain(`/pruefer/${id}/bilder/ki/${besser}`);
    expect(html).toContain("KI-aufgewertet");
    expect(html).toContain("Beispielbild, kein Foto Ihres Hauses");
    expect(html).toContain("Annehmen");
    expect(html).toContain("Verwerfen");
    // Auftrag und Anleitung.
    expect(html).toContain("Dublette");
    expect(html).toContain("Standpunkt");
    // Deckel: zwei Buchungen zu 1,5 Credits.
    expect(html).toContain("3 von 100 Credits");
    expect(html).toContain("2 von 12");
    expect(html).toContain("Bilder freigeben und Lauf starten");
    expect(html).toContain("Ohne KI-Bilder fortfahren");
    expect(html).toContain("von Hand hochladen");
    // Keine Inline-Stile (Content-Security-Policy).
    expect(html).not.toMatch(/ style="/);
    const bild = await a.app.request(`/pruefer/${id}/bilder/ki/${besser}`, { headers: { cookie } });
    expect(bild.status).toBe(200);
    expect(bild.headers.get("content-type")).toBe("image/jpeg");
  });

  it("nimmt an, ordnet, gibt frei und startet damit den Lauf", async () => {
    const treiber = falscherTreiber();
    const { a, id } = await bisBildwerkstatt({ ordner, treiber });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    const cookie = await meldeAn(a.app, "pruefer");
    const seite = await besuche(a.app, `/pruefer/${id}/bilder`, cookie);
    const sende = (pfad: string, felder: Record<string, string>) =>
      a.app.request(`/pruefer/${id}/bilder${pfad}`, { method: "POST", headers: { cookie: seite.cookies }, body: formular({ _t: seite.token, ...felder }) });

    // Ohne Token geht nichts.
    expect((await a.app.request(`/pruefer/${id}/bilder/abschliessen`, { method: "POST", headers: { cookie: seite.cookies }, body: formular({ modus: "ohne_ki" }) })).status).toBe(403);
    // Freigeben mit einem offenen Bild: Meldung, kein Lauf.
    const zuFrueh = await sende("/abschliessen", { modus: "freigegeben" });
    expect(zuFrueh.status).toBe(422);
    expect(await zuFrueh.text()).toContain("noch nicht entschieden");

    expect((await sende(`/${besser}/entscheiden`, { entscheidung: "angenommen" })).status).toBe(303);
    expect((await sende("/galerie", { nummer: "2", aktion: "titel" })).status).toBe(303);
    expect(ladeGalerie(a.teile, id).map((x) => `${x.nummer}:${x.quelle}`)).toEqual(["2:original", "1:aufgewertet"]);

    const ende = await sende("/abschliessen", { modus: "freigegeben" });
    expect(ende.status).toBe(303);
    await a.ruhe();
    expect(treiber.auftraege).toHaveLength(1);
    expect(treiber.auftraege[0]!.fotos.map((f) => path.basename(f))).toEqual(["01-foto-2.jpg", "02-foto-1-ki-aufgewertet.jpg"]);
    expect(leseZustand(a.db, id)).toBe("dossier_entwurf");
    expect(ladeDossier(a.teile, id)).toMatchObject({ bilderStand: "freigegeben", bilderDurch: "Prüfer im Team" });
    // Danach ist die Seite nur noch zum Lesen da.
    const danach = await besuche(a.app, `/pruefer/${id}/bilder`, cookie);
    expect(danach.html).not.toContain("Bilder freigeben und Lauf starten");
    expect((await sende(`/${besser}/entscheiden`, { entscheidung: "verworfen" })).status).toBe(422);
  });

  it("nimmt ein Bild von Hand an, als Ausweg ohne Claude-Session", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const cookie = await meldeAn(a.app, "pruefer");
    const seite = await besuche(a.app, `/pruefer/${id}/bilder`, cookie);
    const f = formular({ _t: seite.token, art: "aufgewertet", bezug: "1", motiv: "", modell: "Nano Banana Pro, von Hand", credits: "2" });
    f.set("bild", new File([new Uint8Array(await testBild())], "besser.jpg", { type: "image/jpeg" }));
    const res = await a.app.request(`/pruefer/${id}/bilder/hand-upload`, { method: "POST", headers: { cookie: seite.cookies }, body: f });
    expect(res.status).toBe(303);
    const [bild] = ladeKiBilder(a.teile, id);
    expect(bild).toMatchObject({ art: "aufgewertet", bezugBild: 1, herkunft: "hand", status: "offen", credits: 2 });
    expect(deckelStand(a.teile, id)).toMatchObject({ verbrauchtHeute: 2, imDossier: 1 });
    // Kein Bild, kein Eintrag.
    const leer = formular({ _t: seite.token, art: "vorlage", bezug: "", motiv: "bad", modell: "x", credits: "0" });
    leer.set("bild", new File([new Uint8Array(Buffer.from("kein bild"))], "x.jpg", { type: "image/jpeg" }));
    expect((await a.app.request(`/pruefer/${id}/bilder/hand-upload`, { method: "POST", headers: { cookie: seite.cookies }, body: leer })).status).toBe(422);
  });
});

describe("AK38 Foto-Leitfaden im Dossier", () => {
  /** Bis zum Entwurf des Dossiers, mit oder ohne KI-Bilder, und dann die Vorschau des Prüfers. */
  async function bisVorschau(modus: "freigegeben" | "ohne_ki") {
    const pdf = falschesPdf();
    const { a, id } = await bisBildwerkstatt({ ordner, pdf, treiber: falscherTreiber() });
    const besser = await liesEin(a, id, { art: "aufgewertet", bezug: 1 });
    const wohnen = await liesEin(a, id, { art: "vorlage", motiv: "wohnzimmer" });
    const kueche = await liesEin(a, id, { art: "vorlage", motiv: "kueche" });
    entscheide(a.teile, id, besser, "Prüfer", "angenommen");
    entscheide(a.teile, id, wohnen, "Prüfer", "angenommen");
    entscheide(a.teile, id, kueche, "Prüfer", "verworfen");
    expect((await schliesseBildwerkstatt(a.teile, id, "Prüfer", modus)).ok).toBe(true);
    const lauf = starteLauf(a.teile, id);
    if (!lauf.ok) throw new Error(lauf.grund);
    await lauf.fertig;
    const cookie = await meldeAn(a.app, "pruefer");
    const res = await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie } });
    expect(res.status).toBe(200);
    return { pdf };
  }
  const zaehle = (html: string, stueck: string): number => html.split(stueck).length - 1;

  it("zeigt Vorher und Nachher je aufgewertetem Foto, dann die fehlenden Motive mit Beispielbild, Vermerk und Anleitung", async () => {
    const { pdf } = await bisVorschau("freigegeben");
    const l = pdf.leitfaden();
    expect(l).toContain("Vorher und Nachher");
    expect(l.indexOf("Vorher und Nachher")).toBeLessThan(l.indexOf("So nehmen Sie die fehlenden Motive auf"));
    // Ein Paar aus Original und Fassung, dazu genau ein angenommenes Beispielbild. Das verworfene fehlt.
    expect(zaehle(l, 'src="data:image/jpeg;base64,')).toBe(3);
    expect(zaehle(l, '<span class="lf-vermerk">KI-aufgewertet</span>')).toBe(1);
    expect(zaehle(l, '<span class="lf-vermerk">Beispielbild, kein Foto Ihres Hauses</span>')).toBe(1);
    // Jedes fehlende Motiv hat seine Anleitung, auch ohne Beispielbild.
    for (const motiv of ["Wohnzimmer", "Küche", "Bad", "Schlafzimmer", "Garten", "Grundriss"]) expect(l).toContain(motiv);
    expect(zaehle(l, "<dt>Standpunkt</dt>")).toBeGreaterThanOrEqual(8);
    for (const wort of ["Höhe", "Tageszeit", "Format", "Vorher wegräumen"]) expect(l).toContain(`<dt>${wort}</dt>`);
    // Das Druckdokument lädt nichts nach.
    expect(l).not.toContain("<script");
    expect(l).not.toMatch(/(src|href)="https?:/);
    // Das Deckblatt zeigt das Titelbild der Galerie und sagt, woran man KI-Bilder erkennt.
    const deck = pdf.deckblatt();
    expect(zaehle(deck, 'src="data:image/jpeg;base64,')).toBe(1);
    expect(deck).toContain("KI-aufgewertet");
    expect(deck).toContain("zeigen nicht Ihr Haus");
  });

  it("zeigt ohne KI-Bilder nur die Anleitungen", async () => {
    const { pdf } = await bisVorschau("ohne_ki");
    const l = pdf.leitfaden();
    expect(l).toContain("So nehmen Sie die fehlenden Motive auf");
    expect(zaehle(l, "<dt>Standpunkt</dt>")).toBeGreaterThanOrEqual(8);
    // Das Logo im Druckkopf ist das einzige Bild. Fotos stehen im Leitfaden in einem Rahmen.
    expect(l).not.toContain('class="lf-rahmen"');
    expect(l).not.toContain('class="lf-vermerk"');
    expect(l).not.toContain("Vorher und Nachher");
    // Das Titelbild ist dann das Original, ohne Vermerk.
    const deck = pdf.deckblatt();
    expect(zaehle(deck, 'src="data:image/jpeg;base64,')).toBe(1);
    expect(deck).not.toContain("KI-aufgewertet");
  });
});

describe("AK39 Demo-Bilder der Beispiel-Anzeige", () => {
  it("lädt den festen Satz aus dem Repo ohne Credits und nur einmal", async () => {
    const { a, id } = await bisBildwerkstatt({ ordner });
    const r = await ladeDemoBilder(a.teile, id);
    if (!r.ok) throw new Error(r.grund);
    expect(r.anzahl).toBeGreaterThanOrEqual(2);
    const bilder = ladeKiBilder(a.teile, id);
    expect(bilder).toHaveLength(r.anzahl);
    expect(bilder.every((k) => k.herkunft === "demo" && k.status === "offen")).toBe(true);
    expect(bilder.some((k) => k.art === "aufgewertet" && k.bezugBild === 1)).toBe(true);
    expect(bilder.some((k) => k.art === "vorlage")).toBe(true);
    expect(deckelStand(a.teile, id)).toMatchObject({ verbrauchtHeute: 0, imDossier: r.anzahl });
    expect(await ladeDemoBilder(a.teile, id)).toEqual({ ok: false, grund: "schon_da" });
  });
});
