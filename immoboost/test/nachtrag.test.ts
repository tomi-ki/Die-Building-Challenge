import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import { PDFDocument } from "pdf-lib";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { erstellePlaywrightPdf } from "../src/pdf/erzeuger.js";
import { baueDossierEingabe, feldWert, ladeNaeherungen, leseNachtrag, type FeldQuelle } from "../src/ph/felder.js";
import { erstellePlaywrightTreiber, type PhTreiber } from "../src/ph/treiber.js";
import { leseZustand } from "../src/vorgang/dienst.js";
import { ladeDossier, ladeLaeufe, starteLauf } from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { baueApp, besuche, bisReport, demo, demoAntwort, DEMO, falschesPdf, falscherTreiber, formular, meldeAn, ohneKiBilder } from "./hilfe.js";

// Eine fremde echte Anzeige nennt oft weder Baujahr noch Fläche noch Straße. Was fehlt, trägt der
// Verkäufer auf der Angebotsseite selbst ein (Herkunft "verkaeufer"). Geraten wird nichts.

let ordner: string;
let server: ServerType | null = null;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-nt-"));
});
afterEach(async () => {
  await new Promise<void>((fertig) => (server ? server.close(() => fertig()) : fertig()));
  server = null;
  rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

type Aufbau = ReturnType<typeof baueApp>;

const naeherung = ladeNaeherungen(path.join(DEMO, "naeherung-adressen.json"));
/** Die Beispiel-Anzeige ohne Baujahr, Wohnfläche und Grundstück, in einem Postleitzahlgebiet ohne Näherung. */
const LUECKEN_ECKDATEN = { ...demoAntwort.eckdaten, baujahr: null, wohnflaeche_m2: null, grundstueck_m2: null, plz: "99092" };
const LUECKEN_TEXT = demo.text.replace("Wohnfläche ca. 140 m², Grundstück 620 m². Baujahr 1978. ", "").replace("99089", "99092");

const quelle = (o: Partial<FeldQuelle> = {}): FeldQuelle => ({ eckdaten: LUECKEN_ECKDATEN, text: LUECKEN_TEXT, strasse: "", naeherung, jahr: 2026, ...o });

/** Bis zur neuen Anzeige mit der Beispiel-Anzeige, dann die Lücken in die gespeicherten Daten schneiden. */
async function bisAngebotMitLuecken(a: Aufbau): Promise<{ id: string; cookies: string }> {
  const s = await bisReport(a);
  if (!(await kaufeAnzeige(a.teile, s.id)).ok) throw new Error("Anzeige nicht gekauft");
  a.db.prepare("UPDATE anzeige SET eckdaten_json = ?, rohtext = ? WHERE vorgang_id = ?").run(JSON.stringify(LUECKEN_ECKDATEN), LUECKEN_TEXT, s.id);
  return s;
}

async function kaufe(a: Aufbau, s: { id: string; cookies: string }, felder: Record<string, string>) {
  const { token, cookies } = await besuche(a.app, `/v/${s.id}/dossier-angebot`, s.cookies);
  const res = await a.app.request(`/v/${s.id}/dossier-kaufen`, { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, ...felder }) });
  // AK32: Der Prüfer schließt die Bildwerkstatt ohne KI-Bilder ab, damit startet der Lauf.
  if (leseZustand(a.db, s.id) === "dossier_bezahlt") {
    await ohneKiBilder(a, s.id);
    starteLauf(a.teile, s.id);
  }
  return res;
}

const VOLL = { strasse: "Am Hang 12", baujahr: "1965", wohnflaeche: "120", grundstueck: "400" };

describe("AK13 Feldabbildung mit Angaben des Verkäufers", () => {
  it("meldet strukturiert, was fehlt: Pflichtangaben und die Straße ohne Näherung", () => {
    const e = baueDossierEingabe(quelle());
    expect(e.fehlt).toEqual(["strasse", "baujahr", "wohnflaeche_m2", "grundstueck_m2"]);
    expect(e.hindernisse).toHaveLength(4);
    // Die Beispiel-Anzeige hat alles, und für 99089 gibt es eine Näherung.
    expect(baueDossierEingabe(quelle({ eckdaten: demoAntwort.eckdaten, text: demo.text })).fehlt).toEqual([]);
  });

  it("übernimmt die Angaben des Verkäufers mit Herkunft verkaeufer und rät nichts dazu", () => {
    const e = baueDossierEingabe(quelle({ strasse: "Am Hang 12", nachtrag: { baujahr: 1965, wohnflaeche_m2: 120, grundstueck_m2: 400 } }));
    expect(e.hindernisse).toEqual([]);
    expect(e.fehlt).toEqual([]);
    for (const [feld, wert] of [["baujahr", 1965], ["wohnflaeche_m2", 120], ["grundstueck_m2", 400]] as const) {
      expect(e.felder.find((f) => f.feld === feld)).toMatchObject({ wert, herkunft: "verkaeufer" });
    }
    expect(e.felder.find((f) => f.feld === "adresse")).toMatchObject({ wert: "Am Hang 12, 99092 Erfurt", herkunft: "verkaeufer" });
  });

  it("lässt die Anzeige gelten, wo sie etwas nennt: Der Nachtrag überschreibt nichts", () => {
    const e = baueDossierEingabe(quelle({ eckdaten: demoAntwort.eckdaten, text: demo.text, nachtrag: { baujahr: 2001, wohnflaeche_m2: 300 } }));
    expect(e.felder.find((f) => f.feld === "baujahr")).toMatchObject({ wert: 1978, herkunft: "anzeige" });
    expect(e.felder.find((f) => f.feld === "wohnflaeche_m2")).toMatchObject({ wert: 140, herkunft: "anzeige" });
  });

  it("nimmt Objektart, Postleitzahl und Ort vom Verkäufer, wenn die Anzeige sie nicht nennt", () => {
    const ohne = { ...demoAntwort.eckdaten, objektart: null, titel: "Zu verkaufen", plz: null, ort: null };
    const text = "Zu verkaufen, 5 Zimmer, Baujahr 1978, 140 m² Wohnfläche. Bitte melden.";
    expect(baueDossierEingabe(quelle({ eckdaten: ohne, text })).fehlt).toEqual(["ort", "strasse", "typ"]);
    const e = baueDossierEingabe(quelle({ eckdaten: ohne, text, strasse: "Am Hang 12", nachtrag: { typ: "Haus", plz: "99092", ort: "Erfurt" } }));
    expect(e.fehlt).toEqual([]);
    expect(feldWert(e, "adresse")).toBe("Am Hang 12, 99092 Erfurt");
    expect(e.felder.find((f) => f.feld === "typ")).toMatchObject({ wert: "Haus", herkunft: "verkaeufer" });
    // Mit Postleitzahl 99089 vom Verkäufer und ohne Straße gilt die hinterlegte Näherung, als Annahme.
    const nah = baueDossierEingabe(quelle({ eckdaten: ohne, text, nachtrag: { typ: "Haus", plz: "99089", ort: "Erfurt" } }));
    expect(nah.felder.find((f) => f.feld === "adresse")).toMatchObject({ herkunft: "annahme" });
  });

  it("prüft die Eingaben des Verkäufers und sagt je Feld, was nicht stimmt", () => {
    const gut = leseNachtrag({ strasse: " Am Hang 12 ", baujahr: "1965", wohnflaeche: "120,5", grundstueck: "400 m²", objektart: "Haus", plz: "99092", ort: "Erfurt" }, 2026);
    expect(gut.fehler).toEqual({});
    expect(gut.nachtrag).toEqual({ strasse: "Am Hang 12", baujahr: 1965, wohnflaeche_m2: 120.5, grundstueck_m2: 400, typ: "Haus", plz: "99092", ort: "Erfurt" });
    const leer = leseNachtrag({}, 2026);
    expect(leer.fehler).toEqual({});
    expect(leer.nachtrag).toEqual({ strasse: "", baujahr: null, wohnflaeche_m2: null, grundstueck_m2: null, typ: null, plz: null, ort: null });
    const schlecht = leseNachtrag({ strasse: "Am Hang", baujahr: "65", wohnflaeche: "viel", grundstueck: "5", objektart: "Schloss", plz: "9909", ort: "E" }, 2026);
    expect(Object.keys(schlecht.fehler).sort()).toEqual(["baujahr", "grundstueck", "objektart", "ort", "plz", "strasse", "wohnflaeche"]);
    expect(leseNachtrag({ baujahr: "2031" }, 2026).fehler.baujahr).toContain("Baujahr");
  });
});

describe("AK13 Angebotsseite: Der Verkäufer trägt nach, was in der Anzeige fehlt", () => {
  it("fragt nur nach dem, was fehlt, und macht die Straße ohne Näherung zur Pflicht", async () => {
    const a = baueApp({ ordner });
    const s = await bisAngebotMitLuecken(a);
    const html = await (await a.app.request(`/v/${s.id}/dossier-angebot`)).text();
    for (const name of ["baujahr", "wohnflaeche", "grundstueck"]) expect(html).toMatch(new RegExp(`<input[^>]*name="${name}"`));
    expect(html).toMatch(/<input[^>]*name="strasse"[^>]*required/);
    expect(html).toContain("Straße und Hausnummer (Pflicht)");
    expect(html).not.toMatch(/name="objektart"/);
    expect(html).not.toMatch(/name="plz"/);

    // Die Beispiel-Anzeige nennt alles, für ihre Postleitzahl gibt es eine Näherung: nur die freiwillige Straße.
    const b = baueApp({ ordner });
    const voll = await bisReport(b);
    await kaufeAnzeige(b.teile, voll.id);
    const ohne = await (await b.app.request(`/v/${voll.id}/dossier-angebot`)).text();
    expect(ohne).toContain("Straße und Hausnummer (freiwillig)");
    expect(ohne).not.toMatch(/name="strasse"[^>]*required/);
    expect(ohne).not.toMatch(/name="baujahr"/);
  });

  it("verkauft ohne Adresse nicht und rät keine: Ohne Näherung ist die Straße Pflicht", async () => {
    const a = baueApp({ ordner });
    const s = await bisAngebotMitLuecken(a);
    const res = await kaufe(a, s, { ...VOLL, strasse: "" });
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain("Bitte tragen Sie Straße und Hausnummer ein");
    // Was schon eingetragen war, bleibt im Formular stehen.
    expect(html).toMatch(/name="baujahr"[^>]*value="1965"/);
    expect(leseZustand(a.db, s.id)).toBe("anzeige_fertig");
    expect(ladeDossier(a.teile, s.id)).toBeNull();
  });

  it("weist unplausible Angaben zurück, mit Meldung am Feld", async () => {
    const a = baueApp({ ordner });
    const s = await bisAngebotMitLuecken(a);
    const res = await kaufe(a, s, { ...VOLL, baujahr: "65", wohnflaeche: "abc" });
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain("Baujahr");
    expect(html).toContain("Wohnfläche");
    expect(html).toMatch(/name="grundstueck"[^>]*value="400"/);
    expect(leseZustand(a.db, s.id)).toBe("anzeige_fertig");
  });

  it("kauft mit den Angaben des Verkäufers: Der Lauf startet, die Herkunft steht im Dossier", async () => {
    const treiber = falscherTreiber();
    const pdf = falschesPdf();
    const a = baueApp({ ordner, treiber, pdf });
    const s = await bisAngebotMitLuecken(a);
    const res = await kaufe(a, s, VOLL);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/v/${s.id}/dossier`);
    const e = ladeDossier(a.teile, s.id)!.eingabe;
    expect(e.hindernisse).toEqual([]);
    expect(e.felder.filter((f) => f.herkunft === "verkaeufer").map((f) => f.feld).sort()).toEqual(["adresse", "baujahr", "grundstueck_m2", "wohnflaeche_m2"]);
    await new Promise((r) => setTimeout(r, 30));
    expect(leseZustand(a.db, s.id)).toBe("dossier_entwurf");
    // Der Treiber bekommt genau diese Eingabe.
    expect(feldWert(treiber.auftraege[0]!.eingabe, "wohnflaeche_m2")).toBe(120);

    // Das Dossier sagt, was vom Verkäufer stammt, und rechnet die Preisempfehlung mit seiner Wohnfläche.
    const pruefer = await meldeAn(a.app, "pruefer");
    expect((await a.app.request(`/pruefer/${s.id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).status).toBe(200);
    const html = pdf.dossier();
    expect(html).toContain("Ihre Angaben beim Kauf");
    expect(html).toContain("120 m² × 3.748 €");
    expect(html).toContain("450.000 €");
    const seite = await (await a.app.request(`/pruefer/${s.id}`, { headers: { cookie: pruefer } })).text();
    expect(seite).toContain("Verkäufer");
  });

  it("übergibt an einen Menschen, wenn nach den Angaben des Verkäufers noch eine Pflichtangabe fehlt", async () => {
    const treiber = falscherTreiber();
    const a = baueApp({ ordner, treiber });
    const s = await bisAngebotMitLuecken(a);
    expect((await kaufe(a, s, { ...VOLL, baujahr: "" })).status).toBe(303);
    await new Promise((r) => setTimeout(r, 30));
    expect(leseZustand(a.db, s.id)).toBe("mensch_uebernimmt");
    expect(treiber.auftraege).toHaveLength(0);
    expect(ladeLaeufe(a.teile, s.id)[0]).toMatchObject({ grund: "angaben_fehlen" });
    expect(ladeDossier(a.teile, s.id)!.eingabe.fehlt).toEqual(["baujahr"]);
  });
});

// Voller Durchlauf mit echtem Browser: Verkäufer trägt nach, das Skript füllt die nachgebaute Seite,
// der Prüfer gibt frei, der Verkäufer bekommt das PDF. Fehlt Chromium (npm run einrichten), wird übersprungen.
describe("Durchlauf mit Lücken gegen die nachgebaute Seite", () => {
  const pdf = erstellePlaywrightPdf();
  afterAll(() => pdf.schliesse());

  it("führt von der Anzeige ohne Baujahr, Fläche und Straße bis zum freigegebenen Hausdossier", async (ctx) => {
    const halter: { echt: PhTreiber | null } = { echt: null };
    const treiber: PhTreiber = { ziel: "nachbau", fuehreAus: (auftrag, melde) => halter.echt!.fuehreAus(auftrag, melde) };
    const a = baueApp({ ordner, pdf, treiber });
    const port = await new Promise<number>((fertig) => {
      server = serve({ fetch: a.app.fetch, hostname: "127.0.0.1", port: 0 }, (info: AddressInfo) => fertig(info.port));
    });
    halter.echt = erstellePlaywrightTreiber({
      ziel: "nachbau",
      basisUrl: `http://127.0.0.1:${port}/ph-nachbau`,
      profilOrdner: path.join(ordner, "profil"),
      sichtbar: false,
      trocken: false,
      anmeldeWarteMs: 6000,
      exportWarteMs: 20_000,
      schrittWarteMs: 8000,
    });

    const s = await bisAngebotMitLuecken(a);
    expect((await kaufe(a, s, VOLL)).status).toBe(303);
    for (let i = 0; i < 600 && ["dossier_bezahlt", "bilder_fertig", "ph_laeuft"].includes(leseZustand(a.db, s.id)!); i++) await new Promise((r) => setTimeout(r, 150));
    const lauf = ladeLaeufe(a.teile, s.id)[0]!;
    if (lauf.grund === "browser") return ctx.skip();
    expect(lauf).toMatchObject({ status: "fertig", grund: null });
    expect(leseZustand(a.db, s.id)).toBe("dossier_entwurf");

    const pruefer = await meldeAn(a.app, "pruefer");
    const { token, html } = await besuche(a.app, `/pruefer/${s.id}`, pruefer);
    const stand = /name="stand" value="([^"]+)"/.exec(html)![1]!;
    const frei = await a.app.request(`/pruefer/${s.id}/freigeben`, { method: "POST", headers: { cookie: pruefer }, body: formular({ _t: token, stand }) });
    if (frei.status === 503) return ctx.skip();
    expect(frei.status).toBe(303);
    expect(leseZustand(a.db, s.id)).toBe("gesendet");

    const res = await a.app.request(`/v/${s.id}/hausdossier.pdf`);
    expect(res.status).toBe(200);
    const daten = Buffer.from(await res.arrayBuffer());
    expect((await PDFDocument.load(daten)).getPageCount()).toBeGreaterThanOrEqual(8);
    expect(existsSync(path.join(ordner, "dossier", s.id, "hausdossier.pdf"))).toBe(true);
    expect(readFileSync(path.join(ordner, "dossier", s.id, "hausdossier.pdf")).equals(daten)).toBe(true);
  }, 180_000);
});
