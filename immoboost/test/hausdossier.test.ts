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

// Seitenwahl, Seitenplan, Rahmen und Fußzeilen prüft test/dossier-rahmen.test.ts (AK46 bis AK48).
describe("AK14 und AK31 Hausdossier aus Deckblatt, Marktwert, Befund und Foto-Leitfaden", () => {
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
    // Unentschieden zeigt die Vorschau die letzte Seite nicht: Deckblatt 1, Wert-Seite 2, Marktanalyse 4 (Export 6 ohne erste und letzte), Befund 2, Leitfaden 2.
    const seiten = async (): Promise<number> => (await PDFDocument.load(Buffer.from(await (await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } })).arrayBuffer()))).getPageCount();
    expect(await seiten()).toBe(11);
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "irgendwas")).toEqual({ ok: false, grund: "wahl" });
    // Der Prüfer sieht: Auf der letzten Seite steht kein Ansprechpartner. Dann bleibt sie.
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "behalten")).toEqual({ ok: true });
    expect(await seiten()).toBe(12);
    // Teil 1: Wert-Seite auf Seite 2 und 3, Marktanalyse auf Seite 4 bis 8.
    expect(pdf.deckblatt()).toContain("<td>Seite 2 bis 8</td>");
    expect(pdf.wert()).toContain("Auf Seite 4 bis 8 folgt die Marktanalyse");
    // Er sieht den Ansprechpartner: Die Seite entfällt, und das Dossier sagt es.
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    expect(await seiten()).toBe(11);
    expect(pdf.deckblatt()).toContain("<td>Seite 2 bis 7</td>");
    expect(pdf.wert()).toContain("Auf Seite 4 bis 7 folgt die Marktanalyse");
    // AK48: Das Dossier nennt den Bewertungsdienst nirgends, auch nicht bei einem echten PDF.
    expect(pdf.dossier()).not.toMatch(/pricehubble/i);
    // Ein neues PDF verlangt eine neue Entscheidung.
    expect(await nimmHandPdf(a.teile, id, await testPdf(4))).toEqual({ ok: true });
    expect(ladeDossier(a.teile, id)!.letzteSeite).toBeNull();
    expect(setzeMarktwert(a.teile, id, "Prüfer im Team", MARKTWERT)).toEqual({ ok: true });
    expect(await gibFrei(a.teile, id, "Prüfer im Team")).toEqual({ ok: false, grund: "letzte_seite_fehlt" });
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "entfernen")).toEqual({ ok: true });
    expect((await gibFrei(a.teile, id, "Prüfer im Team")).ok).toBe(true);
    expect(setzeLetzteSeite(a.teile, id, "Prüfer im Team", "behalten")).toEqual({ ok: false, grund: "zustand" });
    // Der Test baut fünf Vorschauen und eine Freigabe, je mit gezeichneten Seiten. Unter Last reichen 5 Sekunden nicht.
  }, 30_000);

  it("nimmt von Hand kein PriceHubble-PDF mit weniger als drei Seiten an", async () => {
    const { a, id } = await start();
    expect(await nimmHandPdf(a.teile, id, await testPdf(1))).toEqual({ ok: false, grund: "zu_kurz" });
    expect(await nimmHandPdf(a.teile, id, await testPdf(2))).toEqual({ ok: false, grund: "zu_kurz" });
    expect(await nimmHandPdf(a.teile, id, await testPdf(3))).toEqual({ ok: true });
  });

  it("baut das Deckblatt mit Objekt, Datum, Auftritt, Hinweis und einem Inhaltsverzeichnis, dessen Seitenzahlen stimmen", async () => {
    const { a, id, pdf, pruefer } = await start();
    const res = await a.app.request(`/pruefer/${id}/hausdossier.pdf`, { headers: { cookie: pruefer } });
    // Attrappen im Test: Deckblatt 1 Seite, Wert-Seite 2, Marktanalyse 1 (Export 3 ohne die erste und die letzte), Befund 2, Leitfaden 2.
    expect((await PDFDocument.load(Buffer.from(await res.arrayBuffer()))).getPageCount()).toBe(8);
    const deck = pdf.deckblatt();
    expect(deck).toContain("Freistehendes Einfamilienhaus mit Blick auf die Stadt");
    expect(deck).toContain("99089 Erfurt");
    expect(deck).toContain("Die Einschätzung, die sonst ein Makler macht");
    expect(deck).toContain("Marktwertschätzung, kein Verkehrswertgutachten");
    expect(deck).toMatch(/Stand \d{2}\.\d{2}\.\d{4}/);
    const zeile = (teil: string): string => new RegExp(`${teil}[\\s\\S]*?<td>([^<]+)</td>`).exec(deck)?.[1] ?? "";
    expect(zeile("Teil 1: Marktwert")).toBe("Seite 2 bis 4");
    expect(zeile("Teil 2: Unsere Einschätzung")).toBe("Seite 5 bis 6");
    expect(zeile("Teil 3: Foto-Leitfaden")).toBe("Seite 7 bis 8");
    // Die Wert-Seite nennt die Seite der Marktanalyse hinter sich und sagt, dass sie in der Demo ein Platzhalter ist.
    expect(pdf.wert()).toContain("Die Marktanalyse auf Seite 4 stammt von einer nachgebauten Formularseite");
    // AK46: Marktwert-Karte und Eckdaten stehen auf dem Deckblatt, die Preisempfehlung auf der Wert-Seite.
    expect(deck).toContain('class="deck-wert"');
    expect(deck).toContain("Wert nach Marktband");
    expect(deck).toMatch(/Spanne [\d.]+ € bis [\d.]+ €/);
    expect(deck).toContain("Wohnfläche");
    expect(pdf.wert()).toContain("Unsere Preisempfehlung");
    expect(pdf.wert()).toContain("Empfohlener Angebotspreis");
    // AK48: Der Bewertungsdienst wird im Dossier nicht genannt.
    expect(pdf.dossier()).not.toMatch(/pricehubble/i);
    // Jedes Druckdokument des Dossiers trägt den Look aus einem Guss.
    for (const html of [deck, pdf.wert(), pdf.befund(), pdf.leitfaden()]) expect(html).toContain('<body class="dossier">');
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
    // Attrappen im Test: Deckblatt 1 Seite, Wert-Seite 2, Marktanalyse 1 (Export 3 ohne die erste und die letzte), Befund 2, Leitfaden 2.
    expect((await PDFDocument.load(Buffer.from(await res.arrayBuffer()))).getPageCount()).toBe(8);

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
    expect((await PDFDocument.load(readFileSync(datei))).getPageCount()).toBe(8);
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
    expect((await PDFDocument.load(readFileSync(path.join(ordner, "dossier", id, "hausdossier.pdf")))).getPageCount()).toBe(9);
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
    // Deckblatt, Wert-Seite, eine Seite Marktanalyse (Attrappe mit 3 Seiten ohne erste und letzte), Befund, Leitfaden.
    expect(seiten).toBeGreaterThanOrEqual(1 + 1 + 1 + 2 + 1);
    // AK46: Die eigenen Seiten bleiben kompakt, höchstens 14 für die Beispiel-Anzeige.
    expect(seiten - 1).toBeLessThanOrEqual(14);
    expect(daten.length).toBeGreaterThan(20_000);
    // Jede Seite ist A4, auch die der Marktanalyse.
    for (const s of (await PDFDocument.load(daten)).getPages()) {
      expect(Math.abs(s.getWidth() - 595.28)).toBeLessThan(1);
      expect(Math.abs(s.getHeight() - 841.89)).toBeLessThan(1);
    }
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
