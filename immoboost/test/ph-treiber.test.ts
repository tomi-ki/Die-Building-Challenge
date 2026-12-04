import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, type TestContext } from "vitest";
import { BESCHREIBUNG_MAX, baueDossierEingabe, dossierTitel, ladeNaeherungen, type DossierEingabe } from "../src/ph/felder.js";
import { erstelleNachbau, PRIVATES_DOSSIER, type NachbauOptionen, type NachbauZustand } from "../src/ph/nachbau.js";
import {
  erstellePlaywrightTreiber,
  gleicherWert,
  passtZurAdresse,
  type PhErgebnis,
  type PhSchritt,
  type TreiberOptionen,
} from "../src/ph/treiber.js";
import { demo, demoAntwort, DEMO } from "./hilfe.js";

// Echter Browser gegen die nachgebaute Formularseite. Das echte Dash berührt kein Test.
// Fehlt Chromium (npm run einrichten), werden die Tests übersprungen.

const TITEL = dossierTitel("TestVorgang01234567890");
const RAUM_KENNUNGEN = ["kitchen", "bathroom", "flooring", "windows"];
const FOTOS = demo.bilder.slice(0, 3).map((b) => path.join(DEMO, "bilder", b.datei));

const eingabe = (): DossierEingabe =>
  baueDossierEingabe({
    eckdaten: demoAntwort.eckdaten,
    text: demo.text,
    strasse: "",
    naeherung: ladeNaeherungen(path.join(DEMO, "naeherung-adressen.json")),
    jahr: 2026,
  });

let ordner: string;
let server: ServerType | null = null;

beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-ph-"));
});
afterEach(async () => {
  await new Promise<void>((fertig) => (server ? server.close(() => fertig()) : fertig()));
  server = null;
  rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

async function starteNachbau(o: NachbauOptionen = {}): Promise<{ zustand: NachbauZustand; basisUrl: string }> {
  const nachbau = erstelleNachbau({ exportSperreMs: 300, ...o });
  const port = await new Promise<number>((fertig) => {
    server = serve({ fetch: nachbau.app.fetch, hostname: "127.0.0.1", port: 0 }, (info: AddressInfo) => fertig(info.port));
  });
  return { zustand: nachbau.zustand, basisUrl: `http://127.0.0.1:${port}` };
}

interface Lauf {
  ergebnis: PhErgebnis;
  schritte: PhSchritt[];
  pdf: string;
  protokoll: string;
}

async function laufe(
  ctx: TestContext,
  basisUrl: string,
  o: { optionen?: Partial<TreiberOptionen>; titel?: string; eingabe?: DossierEingabe; vorhandenesDossier?: string; fotos?: string[] } = {},
): Promise<Lauf> {
  const treiber = erstellePlaywrightTreiber({
    ziel: "nachbau",
    basisUrl,
    profilOrdner: path.join(ordner, "profil"),
    sichtbar: false,
    trocken: false,
    anmeldeWarteMs: 6000,
    exportWarteMs: 10_000,
    schrittWarteMs: 8000,
    ...o.optionen,
  });
  const schritte: PhSchritt[] = [];
  const pdf = path.join(ordner, "dossier", "pricehubble.pdf");
  const protokoll = path.join(ordner, "protokoll");
  const ergebnis = await treiber.fuehreAus(
    { titel: o.titel ?? TITEL, eingabe: o.eingabe ?? eingabe(), fotos: o.fotos ?? FOTOS, protokollOrdner: protokoll, pdfZiel: pdf, vorhandenesDossier: o.vorhandenesDossier },
    (s) => schritte.push(s),
  );
  if (!ergebnis.ok && ergebnis.grund === "browser") ctx.skip();
  return { ergebnis, schritte, pdf, protokoll };
}

const eigene = (z: NachbauZustand) => [...z.dossiers.values()].filter((d) => !d.privat);

describe("AK29 Abbruch des Laufs", () => {
  /** Lässt den Lauf laufen und bricht ab, sobald der genannte Schritt gemeldet ist. */
  async function laufeMitAbbruchBei(ctx: TestContext, basisUrl: string, schritt: string) {
    const treiber = erstellePlaywrightTreiber({
      ziel: "nachbau",
      basisUrl,
      profilOrdner: path.join(ordner, "profil"),
      sichtbar: false,
      trocken: false,
      anmeldeWarteMs: 6000,
      exportWarteMs: 10_000,
      schrittWarteMs: 8000,
    });
    const abbruch = new AbortController();
    const schritte: PhSchritt[] = [];
    let abgebrochenUm = 0;
    const pdf = path.join(ordner, "dossier", "pricehubble.pdf");
    const ergebnis = await treiber.fuehreAus(
      { titel: TITEL, eingabe: eingabe(), fotos: FOTOS, protokollOrdner: path.join(ordner, "protokoll"), pdfZiel: pdf },
      (s) => {
        schritte.push(s);
        if (s.name === schritt && abgebrochenUm === 0) {
          abgebrochenUm = Date.now();
          abbruch.abort();
        }
      },
      abbruch.signal,
    );
    if (!ergebnis.ok && ergebnis.grund === "browser") ctx.skip();
    return { ergebnis, schritte, pdf, dauerNachAbbruch: Date.now() - abgebrochenUm };
  }

  it("schließt den Browser binnen 2 Sekunden, solange nichts angelegt ist: Im Dash liegt danach kein Dossier", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const { ergebnis, schritte, pdf, dauerNachAbbruch } = await laufeMitAbbruchBei(ctx, basisUrl, "formular_offen");
    expect(ergebnis).toMatchObject({ ok: false, grund: "abgebrochen", dossierUrl: null });
    expect(dauerNachAbbruch).toBeLessThan(2000);
    expect(schritte.map((s) => s.name)).not.toContain("anlegen_klick");
    expect(schritte.at(-1)).toMatchObject({ name: "abbruch", ok: false });
    expect(eigene(zustand)).toHaveLength(0);
    expect(existsSync(pdf)).toBe(false);
  });

  it("nimmt ab dem Klick auf „Dossier anlegen“ keinen Abbruch mehr an und bringt das Dossier zu Ende", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const { ergebnis, schritte, pdf } = await laufeMitAbbruchBei(ctx, basisUrl, "anlegen_klick");
    expect(ergebnis).toMatchObject({ ok: true });
    expect(schritte.map((s) => s.name)).toContain("export");
    expect(eigene(zustand)).toHaveLength(1);
    expect(existsSync(pdf)).toBe(true);
    // Ein ganzer Lauf mit echtem Browser: Die Standardfrist von 5 s reicht dafür unter Last nicht (gemessen 04.12.2026: 5,0 s).
  }, 30_000);

  it("startet keinen Browser, wenn der Abbruch schon vor dem Start da ist", async () => {
    const { zustand, basisUrl } = await starteNachbau();
    const treiber = erstellePlaywrightTreiber({ ziel: "nachbau", basisUrl, profilOrdner: path.join(ordner, "profil"), sichtbar: false, trocken: false, anmeldeWarteMs: 6000, exportWarteMs: 10_000 });
    const abbruch = new AbortController();
    abbruch.abort();
    const schritte: PhSchritt[] = [];
    const ergebnis = await treiber.fuehreAus(
      { titel: TITEL, eingabe: eingabe(), fotos: FOTOS, protokollOrdner: path.join(ordner, "protokoll"), pdfZiel: path.join(ordner, "x.pdf") },
      (s) => schritte.push(s),
      abbruch.signal,
    );
    expect(ergebnis).toMatchObject({ ok: false, grund: "abgebrochen" });
    expect(schritte).toHaveLength(0);
    expect(existsSync(path.join(ordner, "profil"))).toBe(false);
    expect(eigene(zustand)).toHaveLength(0);
  });
});

describe("AK12 PriceHubble-Lauf gegen die nachgebaute Seite", () => {
  it("legt das Dossier an, lädt die Fotos hoch und speichert das PDF", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const { ergebnis, schritte, pdf, protokoll } = await laufe(ctx, basisUrl);

    // Die nachgebaute Formularseite trägt den Rahmen der Umfrage wie das echte Dash (Lauf 19, 03.12.2026).
    // Der Lauf gelingt trotzdem, und das Protokoll sagt, dass die Umfrage unbeantwortet blieb.
    expect(ergebnis).toMatchObject({ ok: true });
    expect(ergebnis.ok && ergebnis.hinweise).toEqual([
      "Ein Umfrage-Fenster lag über der Seite. Das Skript hat es nicht beantwortet und nur die Klicks daran vorbeigelassen.",
    ]);
    const [d] = eigene(zustand);
    expect(eigene(zustand)).toHaveLength(1);
    expect(d!.titel).toBe(TITEL);
    // Die Feldnamen sind die Kennungen des echten Formulars.
    expect(d!.felder).toMatchObject({
      address: "Nordhäuser Straße 63, 99089 Erfurt, Deutschland",
      propertyType: "Haus",
      propertySubtype: "Einfamilienhaus",
      dealType: "Verkauf",
      buildingYear: "1978",
      livingArea: "140",
      landArea: "620",
      numberOfRooms: "5",
      numberOfBathrooms: "2",
      numberOfIndoorParkingSpaces: "1",
      numberOfOutdoorParkingSpaces: "1",
      askingSalePrice: "485000",
    });
    expect(d!.felder.description).toContain("Freistehendes Einfamilienhaus");
    // Was die Anzeige nicht hergibt und wir nicht annehmen, bleibt leer.
    for (const leer of ["renovationYear", "energyLabel", "heatingType", "heatingRenovationYear", "balconyArea", "numberOfFloorsInBuilding", "gardenArea"]) {
      expect(d!.felder[leer]).toBeUndefined();
    }
    // Qualität Stufe 2 von 4, Zustand Stufe 2 von 3.
    for (const raum of RAUM_KENNUNGEN) {
      expect(d!.felder[`${raum}Standard`]).toBe("normal");
      expect(d!.felder[`${raum}Condition`]).toBe("well_maintained");
    }
    expect(d!.fotos).toBe(FOTOS.length);
    // Der Treiber übergibt die Fotos in der Reihenfolge der Anzeige: Bild 1 steht oben und ist das Titelbild.
    expect(d!.fotoNamen).toEqual(FOTOS.map((f) => path.basename(f)));

    expect(readFileSync(pdf).subarray(0, 5).toString()).toBe("%PDF-");
    if (ergebnis.ok) expect(ergebnis.dossierUrl).toBe(`${basisUrl}/dossier/${d!.id}/overview`);

    expect(schritte.map((s) => s.name)).toEqual([
      "formular_offen", "adresse", "angaben", "sterne", "fotos", "anlegen_klick", "angelegt", "export",
    ]);
    expect(schritte[1]!.text).toContain("Gewählte Adresse: „Nordhäuser Straße, 63, 99089, Erfurt, Deutschland“");
    for (const s of schritte) {
      expect(s.ok).toBe(true);
      // Kein Bild vom Klick selbst und keines von der Vorschau: Dort steht der Kontaktblock des Konto-Inhabers.
      if (s.name === "anlegen_klick" || s.name === "export") {
        expect(s.screenshot).toBeNull();
        continue;
      }
      expect(s.screenshot).not.toBeNull();
      expect(existsSync(path.join(protokoll, s.screenshot!))).toBe(true);
    }
  }, 90_000);

  it("öffnet nur das Formular und das eigene Dossier, nie die Liste oder ein fremdes Dossier", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    await laufe(ctx, basisUrl);
    const [d] = eigene(zustand);
    const seiten = zustand.aufrufe.filter((a) => !/\.(css|js|svg)$/.test(a));
    expect(seiten).toEqual([
      "GET /dossier/create",
      "POST /dossier",
      `GET /dossier/${d!.id}/overview`,
      `GET /page-builder/${d!.id}/preview`,
      `GET /dossier/${d!.id}/export.pdf`,
    ]);
    expect(zustand.aufrufe.join(" ")).not.toContain(PRIVATES_DOSSIER);
    expect(zustand.dossiers.get(PRIVATES_DOSSIER)!.felder).toEqual({ adresse: "Musterweg 3, 00000 Musterstadt" });
  }, 90_000);

  it("wartet auf die Anmeldung durch den Menschen, tippt nichts und fotografiert die Anmeldeseite nicht", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ angemeldet: false, anmeldeseiteLaedtNeu: true });
    // Der Mensch meldet sich nach gut einer Sekunde an.
    setTimeout(() => (zustand.angemeldet = true), 1300);
    const { ergebnis, schritte } = await laufe(ctx, basisUrl, { optionen: { anmeldeWarteMs: 20_000 } });

    expect(ergebnis.ok).toBe(true);
    expect(schritte[0]).toMatchObject({ name: "anmeldung", screenshot: null });
    expect(schritte[0]!.text).toContain("tippt kein Passwort");
    expect(schritte[1]!.name).toBe("formular_offen");
    // Das Skript hat das Anmeldeformular nie abgeschickt.
    expect(zustand.aufrufe).not.toContain("POST /login");
    expect(eigene(zustand)).toHaveLength(1);
  }, 90_000);

  it("gibt auf, wenn sich niemand anmeldet, und hinterlässt kein Bild", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ angemeldet: false });
    const { ergebnis, schritte, pdf } = await laufe(ctx, basisUrl, { optionen: { anmeldeWarteMs: 1500 } });

    expect(ergebnis).toMatchObject({ ok: false, grund: "anmeldung", dossierUrl: null });
    expect(schritte.every((s) => s.screenshot === null)).toBe(true);
    expect(zustand.aufrufe).not.toContain("POST /login");
    expect(eigene(zustand)).toHaveLength(0);
    expect(existsSync(pdf)).toBe(false);
  }, 60_000);

  it("hält bei einer Sperre sofort an und versucht es nicht noch einmal", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    zustand.sperre = true;
    const { ergebnis } = await laufe(ctx, basisUrl);

    expect(ergebnis).toMatchObject({ ok: false, grund: "sperre" });
    expect(zustand.aufrufe.filter((a) => a === "GET /dossier/create")).toHaveLength(1);
    expect(eigene(zustand)).toHaveLength(0);
  }, 60_000);

  it("bricht ab, wenn die Adresse keine Hausnummer hat", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const e = eingabe();
    e.felder.find((f) => f.feld === "adresse")!.wert = "99089 Erfurt";
    const { ergebnis } = await laufe(ctx, basisUrl, { eingabe: e });

    expect(ergebnis).toMatchObject({ ok: false, grund: "adresse" });
    if (!ergebnis.ok) expect(ergebnis.detail).toContain("nicht spezifisch genug");
    expect(eigene(zustand)).toHaveLength(0);
  }, 60_000);

  it("füllt im Probelauf das Formular aus und legt nichts an", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const { ergebnis, schritte, protokoll } = await laufe(ctx, basisUrl, { optionen: { trocken: true } });

    expect(ergebnis).toMatchObject({ ok: false, grund: "trockenlauf", dossierUrl: null });
    expect(zustand.aufrufe).not.toContain("POST /dossier");
    expect(eigene(zustand)).toHaveLength(0);
    const letzter = schritte.at(-1)!;
    expect(letzter.name).toBe("trockenlauf");
    expect(existsSync(path.join(protokoll, letzter.screenshot!))).toBe(true);
  }, 60_000);

  it("setzt nie die höchste Stufe, auch wenn die Eingabe sie verlangt", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const e = eingabe();
    e.felder.find((f) => f.feld === "qualitaet_kueche")!.wert = 4;
    const { ergebnis } = await laufe(ctx, basisUrl, { eingabe: e });

    expect(ergebnis).toMatchObject({ ok: false, grund: "formular" });
    expect(eigene(zustand)).toHaveLength(0);

    // Der Zustand hat nur 3 Stufen. Dort ist schon die 3 die höchste.
    const e2 = eingabe();
    e2.felder.find((f) => f.feld === "zustand_bad")!.wert = 3;
    const zweiter = await laufe(ctx, basisUrl, { eingabe: e2 });
    expect(zweiter.ergebnis).toMatchObject({ ok: false, grund: "formular" });
    expect(eigene(zustand)).toHaveLength(0);
  }, 60_000);

  it("startet gar nicht erst, wenn der Titel nicht das eigene Präfix trägt", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const { ergebnis } = await laufe(ctx, basisUrl, { titel: "Privat: Musterweg 3" });

    expect(ergebnis).toMatchObject({ ok: false, grund: "fehler" });
    expect(zustand.aufrufe).toEqual([]);
  }, 30_000);

it("kürzt eine zu lange Beschreibung aus einer früher gespeicherten Eingabe, bevor sie ins Formular geht", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const alt = eingabe();
    const lang = Array.from({ length: 50 }, (_, i) => `Zeile ${i + 1}: ${"Text ".repeat(7).trim()}`).join("\n");
    expect(lang.length).toBeGreaterThan(1900);
    alt.felder.find((f) => f.feld === "beschreibung")!.wert = lang;
    const { ergebnis } = await laufe(ctx, basisUrl, { eingabe: alt });

    expect(ergebnis.ok).toBe(true);
    // Der Browser schickt Zeilenumbrüche als CRLF. Gezählt wird wie im Editor.
    const text = (eigene(zustand)[0]!.felder.description ?? "").replace(/\r\n/g, "\n");
    expect(text.length).toBeGreaterThan(700);
    expect(text.length).toBeLessThanOrEqual(BESCHREIBUNG_MAX);
    expect(ergebnis.ok && ergebnis.hinweise.join(" ")).toContain("gekürzt");
  }, 60_000);

  it("meldet „abgelehnt“, wenn das Formular den Text nach dem Klick als zu lang zurückweist, und legt nichts an", async (ctx) => {
    // Lauf 23 am echten Dash (04.12.2026): Das Formular blieb mit „Der Text ist zu lang“ offen, das Skript wartete 60 Sekunden ins Leere.
    const { zustand, basisUrl } = await starteNachbau({ textGrenze: 50 });
    const { ergebnis, schritte } = await laufe(ctx, basisUrl);

    expect(ergebnis).toMatchObject({ ok: false, grund: "abgelehnt", dossierUrl: null });
    expect(!ergebnis.ok && ergebnis.detail).toContain("zu lang");
    expect(schritte.map((s) => s.name)).toContain("anlegen_klick");
    expect(eigene(zustand)).toHaveLength(0);
  }, 60_000);

  it("exportiert ein vorhandenes eigenes Dossier, ohne ein zweites anzulegen, und fasst ein fremdes nicht an", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const erster = await laufe(ctx, basisUrl);
    expect(erster.ergebnis.ok).toBe(true);
    const link = erster.ergebnis.ok ? erster.ergebnis.dossierUrl : "";
    zustand.aufrufe.length = 0;

    const zweiter = await laufe(ctx, basisUrl, { vorhandenesDossier: link });
    expect(zweiter.ergebnis).toMatchObject({ ok: true, dossierUrl: link });
    expect(zweiter.schritte.map((s) => s.name)).toEqual(["dossier_offen", "export"]);
    expect(zustand.aufrufe).not.toContain("POST /dossier");
    expect(zustand.aufrufe).not.toContain("GET /dossier/create");
    expect(eigene(zustand)).toHaveLength(1);
    expect(readFileSync(zweiter.pdf).subarray(0, 5).toString()).toBe("%PDF-");

    // Ein fremdes Dossier trägt nicht den eigenen Titel: kein Export, kein Bild.
    zustand.aufrufe.length = 0;
    const fremd = await laufe(ctx, basisUrl, { vorhandenesDossier: `${basisUrl}/dossier/${PRIVATES_DOSSIER}` });
    expect(fremd.ergebnis).toMatchObject({ ok: false, grund: "fremdes_dossier" });
    expect(fremd.schritte.every((s) => s.screenshot === null)).toBe(true);
    expect(zustand.aufrufe.some((a) => a.includes("export.pdf") || a.includes("page-builder"))).toBe(false);
    // Ein Link außerhalb des Dash oder auf die Liste wird gar nicht erst geöffnet.
    zustand.aufrufe.length = 0;
    const liste = await laufe(ctx, basisUrl, { vorhandenesDossier: `${basisUrl}/` });
    expect(liste.ergebnis).toMatchObject({ ok: false, grund: "fehler" });
    expect(zustand.aufrufe).toEqual([]);
  }, 120_000);

  it("klickt keinen Adressvorschlag an, der nicht zur gewünschten Adresse passt", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ adressVorschlag: "Nordhäuser Straße 6, 99089 Erfurt" });
    const { ergebnis } = await laufe(ctx, basisUrl);

    expect(ergebnis).toMatchObject({ ok: false, grund: "adresse" });
    if (!ergebnis.ok) expect(ergebnis.detail).toContain("passt nicht");
    expect(zustand.aufrufe).not.toContain("POST /dossier");
  }, 60_000);

  it("tippt keine Adresse mit Zeilenumbruch: Das wäre die Taste Enter", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const e = eingabe();
    e.felder.find((f) => f.feld === "adresse")!.wert = "Am Hang 12\n, 99089 Erfurt";
    const { ergebnis } = await laufe(ctx, basisUrl, { eingabe: e });

    expect(ergebnis).toMatchObject({ ok: false, grund: "adresse" });
    if (!ergebnis.ok) expect(ergebnis.detail).toContain("Steuerzeichen");
    expect(zustand.aufrufe).not.toContain("POST /dossier");
  }, 60_000);

  it("wählt die Stufe über ihren Wert, auch wenn die Sterne umgekehrt im Dokument stehen", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ sterneUmgekehrt: true });
    const { ergebnis } = await laufe(ctx, basisUrl);

    expect(ergebnis.ok).toBe(true);
    const [d] = eigene(zustand);
    for (const raum of RAUM_KENNUNGEN) {
      expect(d!.felder[`${raum}Standard`]).toBe("normal");
      expect(d!.felder[`${raum}Condition`]).toBe("well_maintained");
    }
  }, 90_000);
});

describe("Prüfungen des Skripts ohne Browser", () => {
  it("erkennt, ob ein Adressvorschlag zur gewünschten Adresse passt", () => {
    const soll = "Nordhäuser Straße 63, 99089 Erfurt";
    expect(passtZurAdresse("Nordhäuser Straße 63, 99089 Erfurt", soll)).toBe(true);
    expect(passtZurAdresse("Nordhäuser Straße 63, Erfurt, Deutschland", soll)).toBe(true);
    expect(passtZurAdresse("Nordhäuser Straße 6, 99089 Erfurt", soll)).toBe(false);
    expect(passtZurAdresse("Nordhäuser Straße 163, 99089 Erfurt", soll)).toBe(false);
    expect(passtZurAdresse("Nordhäuser Straße 63, 99734 Nordhausen", soll)).toBe(false);
    expect(passtZurAdresse("Magdeburger Allee 63, 99089 Erfurt", soll)).toBe(false);
    expect(passtZurAdresse("99089 Erfurt (Ortsmitte)", soll)).toBe(false);
    // So stand es am echten Formular nach der Wahl im Feld, und so nach dem Fehlgriff im ersten Probelauf.
    expect(passtZurAdresse("Nordhäuser Str. 63, 99089 Erfurt-Andreasvorstadt, Deutschland", soll)).toBe(true);
    expect(passtZurAdresse("Nordhauser Str. 6, 58640 Iserlohn, Deutschland", soll)).toBe(false);
    // Der Kartendienst kürzt Straße zu Str.: Das Kennwort ist der Name ohne die Endung.
    expect(passtZurAdresse("Hauptstr. 5, 99089 Erfurt, Deutschland", "Hauptstraße 5, 99089 Erfurt")).toBe(true);
    expect(passtZurAdresse("Lange Str. 5, 99089 Erfurt, Deutschland", "Lange Straße 5, 99089 Erfurt")).toBe(true);
    expect(passtZurAdresse("Kurze Str. 5, 99089 Erfurt, Deutschland", "Lange Straße 5, 99089 Erfurt")).toBe(false);
    // Straßen mit kurzem erstem Wort: Das längste Wort zählt.
    expect(passtZurAdresse("Am Hang 12, 99089 Erfurt", "Am Hang 12, 99089 Erfurt")).toBe(true);
    expect(passtZurAdresse("An der Aue 4a, 99089 Erfurt", "An der Aue 4a, 99089 Erfurt")).toBe(true);
    expect(passtZurAdresse("Am Berg 12, 99089 Erfurt", "Am Hang 12, 99089 Erfurt")).toBe(false);
    // Eine Adresse ohne Straße und Hausnummer passt zu nichts, auch nicht zu sich selbst.
    expect(passtZurAdresse("99089 Erfurt", "99089 Erfurt")).toBe(false);
  });

  it("vergleicht den Inhalt eines Feldes mit dem Sollwert, ohne sich von der Zahlform täuschen zu lassen", () => {
    expect(gleicherWert("485000", 485000)).toBe(true);
    expect(gleicherWert("485.000", 485000)).toBe(true);
    expect(gleicherWert("485,000", 485000)).toBe(true);
    expect(gleicherWert("4,5", 4.5)).toBe(true);
    expect(gleicherWert("45", 4.5)).toBe(false);
    expect(gleicherWert("1405", 140.5)).toBe(false);
    expect(gleicherWert("", 0)).toBe(false);
    expect(gleicherWert("Zeile eins\r\nZeile zwei", "Zeile eins\nZeile zwei")).toBe(true);
    expect(gleicherWert("etwas anderes", "Zeile eins")).toBe(false);
  });
});

describe("AK37 Titelbild zuerst: Reihenfolge der Fotos beim Upload", () => {
  /** Vier Dateien mit Namen wie im Upload-Ordner der Galerie. Die Reihenfolge im Feld ist die der Galerie. */
  const vierFotos = (): string[] =>
    ["01-foto-3-ki-aufgewertet.jpg", "02-foto-1.jpg", "03-foto-4.jpg", "04-foto-2.jpg"].map((name) => {
      const ziel = path.join(ordner, name);
      copyFileSync(path.join(DEMO, "bilder", demo.bilder[0]!.datei), ziel);
      return ziel;
    });
  const namen = (fotos: string[]): string[] => fotos.map((x) => path.basename(x));

  it("übergibt die Fotos einzeln: Das Titelbild kommt zuerst an, die Galerie steht in der gewünschten Reihenfolge", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const fotos = vierFotos();
    const { ergebnis, schritte, pdf } = await laufe(ctx, basisUrl, { fotos });
    expect(ergebnis).toMatchObject({ ok: true });
    const [d] = eigene(zustand);
    expect(d!.fotoNamen).toEqual(namen(fotos));
    expect(d!.fotoNamen[0]).toBe("01-foto-3-ki-aufgewertet.jpg");
    expect(schritte.find((x) => x.name === "fotos")!.text).toContain("einzeln und in der Reihenfolge der Galerie");
    if (ergebnis.ok) expect(ergebnis.hinweise.filter((h) => /Foto|Vorschau/.test(h))).toEqual([]);
    // AK31: Auch der Export der nachgebauten Seite hat ein Deckblatt als Seite 1, eine letzte Seite „Preisstrategie“ und dazwischen mindestens eine Seite.
    expect((await PDFDocument.load(readFileSync(pdf))).getPageCount()).toBeGreaterThanOrEqual(3);
  }, 90_000);

  it("zeigt die Falle der alten Übergabe: In einem Stück kommen die Fotos in anderer Reihenfolge an", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau();
    const fotos = vierFotos();
    // Der Schalter PH_FOTOS=zusammen stellt auf die Übergabe in einem Stück zurück.
    const { ergebnis, schritte } = await laufe(ctx, basisUrl, { fotos, optionen: { fotosEinzeln: false } });
    expect(ergebnis).toMatchObject({ ok: true });
    const [d] = eigene(zustand);
    expect([...d!.fotoNamen].sort()).toEqual(namen(fotos).sort());
    expect(d!.fotoNamen).not.toEqual(namen(fotos));
    expect(d!.fotoNamen[0]).not.toBe("01-foto-3-ki-aufgewertet.jpg");
    expect(schritte.find((x) => x.name === "fotos")!.text).toContain("in einem Stück");
  }, 90_000);

  // Fund aus dem zweiten echten Durchlauf (Lauf 22, 04.12.2026): Am echten Dash kam nach dem Upload kein einziges
  // zusätzliches `img` an. Das Skript zählte nur `img`, hielt die Vorschau für ausgeblieben, wartete 60 s und gab die
  // Fotos in einem Stück ab. Wie das Dash ein Foto zeigt, ist nicht gemessen: Die Tests stellen mehrere Arten nach.
  const fotoDauerMs = (schritte: PhSchritt[]): number =>
    Date.parse(schritte.find((x) => x.name === "fotos")!.zeit) - Date.parse(schritte.find((x) => x.name === "sterne")!.zeit);

  it("erkennt die Vorschau auch ohne img: Kacheln mit Hintergrundbild, einzeln und in der Reihenfolge der Galerie", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ fotoDarstellung: "kachel" });
    const fotos = vierFotos();
    const { ergebnis, schritte } = await laufe(ctx, basisUrl, { fotos });
    expect(ergebnis).toMatchObject({ ok: true });
    const [d] = eigene(zustand);
    expect(d!.fotoNamen).toEqual(namen(fotos));
    const text = schritte.find((x) => x.name === "fotos")!.text;
    expect(text).toContain("einzeln und in der Reihenfolge der Galerie");
    // Das Protokoll nennt, was eintrat (anhängen oder ersetzen) und woran das Skript es erkannt hat.
    expect(text).toContain("Das Formular hängt jede Übergabe an");
    expect(text).toContain("erkannt an: Hintergrundbild");
    if (ergebnis.ok) expect(ergebnis.hinweise.filter((h) => /Foto|Vorschau/.test(h))).toEqual([]);
    expect(fotoDauerMs(schritte)).toBeLessThan(15_000);
  }, 90_000);

  it("erkennt auch an Kacheln, dass das Formular ersetzt, und verliert dann kein Foto", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ fotoDarstellung: "kachel", fotosErsetzen: true });
    const fotos = vierFotos();
    const { ergebnis, schritte } = await laufe(ctx, basisUrl, { fotos });
    expect(ergebnis).toMatchObject({ ok: true });
    const [d] = eigene(zustand);
    expect([...d!.fotoNamen].sort()).toEqual(namen(fotos).sort());
    const text = schritte.find((x) => x.name === "fotos")!.text;
    expect(text).toContain("in einem Stück");
    expect(text).toContain("Das Formular ersetzt die Fotos bei jeder Übergabe");
    if (ergebnis.ok) {
      expect(ergebnis.hinweise.join(" ")).toContain("ersetzt die Fotos bei jeder Übergabe");
      expect(ergebnis.hinweise.join(" ")).not.toContain("keine Vorschau");
    }
  }, 90_000);

  it("erkennt die Vorschau an Zeilen mit dem Dateinamen, ganz ohne Bild", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ fotoDarstellung: "zeile" });
    const fotos = vierFotos();
    const { ergebnis, schritte } = await laufe(ctx, basisUrl, { fotos, optionen: { trocken: true } });
    expect(ergebnis).toMatchObject({ ok: false, grund: "trockenlauf" });
    const text = schritte.find((x) => x.name === "fotos")!.text;
    expect(text).toContain("einzeln und in der Reihenfolge der Galerie");
    expect(text).toContain("erkannt an: Dateiname");
    expect(eigene(zustand)).toHaveLength(0);
  }, 60_000);

  it("zeigt das Formular gar keine Vorschau, gibt das Skript schnell auf, sagt es und legt den Aufbau des Foto-Bereichs ab", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ fotoDarstellung: "keine" });
    const fotos = vierFotos();
    const { ergebnis, schritte, protokoll } = await laufe(ctx, basisUrl, { fotos });
    expect(ergebnis).toMatchObject({ ok: true });
    // Im echten Lauf dauerte dieser Fall 60 s (12 s auf das erste Foto, 48 s auf alle), ohne Nutzen.
    expect(fotoDauerMs(schritte)).toBeLessThan(20_000);
    const text = schritte.find((x) => x.name === "fotos")!.text;
    expect(text).toContain("in einem Stück");
    expect(text).toContain("Ob das Formular anhängt oder ersetzt, war nicht zu erkennen");
    const hinweise = ergebnis.ok ? ergebnis.hinweise.join(" ") : "";
    expect(hinweise).toContain("keine Vorschau zu erkennen");
    expect(hinweise).toContain("fotos-bereich.json");
    // Kein Foto geht verloren. Das erste kann doppelt ankommen, wenn das Formular anhängt: Der Hinweis sagt es.
    const [d] = eigene(zustand);
    expect([...new Set(d!.fotoNamen)].sort()).toEqual(namen(fotos).sort());
    expect(hinweise).toContain("doppelte Fotos");

    // Der Auszug zeigt den Aufbau, nicht den Inhalt: Tags, Klassen, Namen von Attributen, Zahl der Kinder.
    const datei = path.join(protokoll, "fotos-bereich.json");
    expect(existsSync(datei)).toBe(true);
    const roh = readFileSync(datei, "utf8");
    const auszug = JSON.parse(roh) as { bereich: { tag: string; klassen: string[]; kinder: number }; ahnen: unknown[]; danach: unknown[]; zaehler: unknown; netz: unknown };
    expect(auszug.bereich.tag).toBe("label");
    expect(auszug.bereich.klassen).toContain("nb-upload");
    expect(auszug.ahnen.length).toBeGreaterThan(0);
    expect(JSON.stringify(auszug.danach)).toContain("nb-vorschau");
    // Keine Texte der Seite, keine Dateinamen, keine Adressen von Bildern, kein Titel des Dossiers.
    for (const verboten of ["Fotos hoch laden", "Ziehen Sie", "foto.svg", "http", TITEL, ...namen(fotos)]) expect(roh).not.toContain(verboten);
    expect(roh.length).toBeLessThan(20_000);
  }, 90_000);

  it("rollt den Foto-Bereich vor dem Bildschirmfoto ins Bild, auch wenn die Seite in einem inneren Bereich rollt", async (ctx) => {
    // Im echten Lauf war 05-fotos.png bytegleich groß wie 04-sterne.png: Das Bild zeigte den Foto-Bereich nicht.
    const { basisUrl } = await starteNachbau({ fotoDarstellung: "kachel", innenRollen: true });
    const { ergebnis, schritte, protokoll } = await laufe(ctx, basisUrl, { fotos: vierFotos(), optionen: { trocken: true } });
    expect(ergebnis).toMatchObject({ ok: false, grund: "trockenlauf" });
    const bild = (name: string): Buffer => readFileSync(path.join(protokoll, schritte.find((x) => x.name === name)!.screenshot!));
    expect(bild("fotos").equals(bild("sterne"))).toBe(false);
  }, 60_000);

  it("merkt, wenn das Formular bei jeder Übergabe ersetzt, und verliert dann kein Foto", async (ctx) => {
    const { zustand, basisUrl } = await starteNachbau({ fotosErsetzen: true });
    const fotos = vierFotos();
    const { ergebnis, schritte } = await laufe(ctx, basisUrl, { fotos });
    expect(ergebnis).toMatchObject({ ok: true });
    const [d] = eigene(zustand);
    // Alle vier Fotos sind da, keines doppelt. Die Reihenfolge ist dann nicht gesichert, das Protokoll sagt es.
    expect([...d!.fotoNamen].sort()).toEqual(namen(fotos).sort());
    expect(schritte.find((x) => x.name === "fotos")!.text).toContain("in einem Stück");
    if (ergebnis.ok) expect(ergebnis.hinweise.join(" ")).toContain("ersetzt die Fotos bei jeder Übergabe");
  }, 90_000);
});
