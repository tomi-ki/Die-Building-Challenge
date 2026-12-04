import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { oeffneDb } from "../src/db.js";
import type { AnzeigenSchreiber, SchreibErgebnis } from "../src/ki/pruefer.js";
import type { KiNeueAnzeige } from "../src/ki/schema.js";
import { listeMails } from "../src/mail/mailer.js";
import { PdfNichtBereit, type PdfErzeuger } from "../src/pdf/erzeuger.js";
import { BEISPIEL } from "../src/views/landing.js";
import { ladeNeueAnzeige } from "../src/vorgang/kauf.js";
import { bestaetige, EINWILLIGUNG_REPORT, fordereReportAn, maskiereEmail } from "../src/vorgang/kontakt.js";
import { loescheUnbestaetigte } from "../src/vorgang/loeschen.js";
import {
  baueApp,
  besuche,
  demo,
  demoAntwort,
  demoNachher,
  demoNeueAnzeige,
  falschesPdf,
  festerPruefer,
  formular,
  type BauOptionen,
} from "./hilfe.js";

const EMAIL = "herr.k@beispiel.example";
const STUNDE = 60 * 60 * 1000;

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-test-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

type Aufbau = ReturnType<typeof baueApp>;

const zustand = (a: Aufbau, id: string): string =>
  (a.db.prepare("SELECT zustand FROM vorgang WHERE id = ?").get(id) as { zustand: string }).zustand;

const zahl = (a: Aufbau, tabelle: string): number =>
  (a.db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle}`).get() as { n: number }).n;

/** Sendet ein Formular so, wie es der Browser von der Seite aus täte. */
async function sende(a: Aufbau, cookies: string, seite: string, ziel: string, felder: Record<string, string> = {}) {
  const { token } = await besuche(a.app, seite, cookies);
  return a.app.request(ziel, { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, ...felder }) });
}

/** S1 und S2: Beispiel-Anzeige prüfen. Liefert die ID des Vorgangs und die Cookies des Besuchers. */
async function pruefeDemo(o: Partial<BauOptionen> = {}) {
  const a = baueApp({ ordner, ...o });
  const { cookies, token } = await besuche(a.app);
  const res = await a.app.request("/pruefen", {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, link: demo.link, text: "" }),
  });
  const id = res.headers.get("location")!.slice(3);
  return { a, id, cookies };
}

/** Der Link aus der letzten Bestätigungsmail, so wie der Verkäufer ihn in der Mail sähe. */
function linkAusMail(a: Aufbau, art: "bestaetigung" | "report", muster: RegExp): string {
  const mail = listeMails(a.db).find((m) => m.art === art);
  if (!mail) throw new Error(`Keine Mail der Art ${art}`);
  const treffer = muster.exec(mail.text);
  if (!treffer) throw new Error(`Link nicht in der Mail: ${muster}`);
  return treffer[0].replace(a.konfig.basisUrl, "");
}

/** S3: E-Mail eingeben und den Link aus der Mail anklicken. */
async function bisReport(o: Partial<BauOptionen> = {}) {
  const s = await pruefeDemo(o);
  const res = await sende(s.a, s.cookies, `/v/${s.id}`, `/v/${s.id}/email`, { email: EMAIL });
  expect(res.status).toBe(303);
  const klick = await s.a.app.request(linkAusMail(s.a, "bestaetigung", /http\S+\/bestaetigen\/\S+/));
  expect(klick.status).toBe(303);
  expect(klick.headers.get("location")).toBe(`/v/${s.id}/report`);
  return s;
}

/** S4: die neue Anzeige kaufen (simuliert). */
async function bisAnzeige(o: Partial<BauOptionen> = {}) {
  const s = await bisReport(o);
  const res = await sende(s.a, s.cookies, `/v/${s.id}/angebot`, `/v/${s.id}/anzeige-kaufen`);
  return { ...s, res };
}

describe("AK7 Double-Opt-in", () => {
  it("zeigt auf der Ergebnisseite das E-Mail-Formular mit dem Wortlaut der Einwilligung", async () => {
    const { a, id } = await pruefeDemo();
    const html = await (await a.app.request(`/v/${id}`)).text();
    expect(html).toContain(`action="/v/${id}/email"`);
    expect(html).toContain(EINWILLIGUNG_REPORT.text);
    expect(html).toContain("Report kostenlos per E-Mail");
  });

  it("gibt ohne Bestätigung keinen Report heraus, weder als Seite noch als PDF", async () => {
    const { a, id, cookies } = await pruefeDemo();
    expect((await a.app.request(`/v/${id}/report`)).status).toBe(403);
    expect((await a.app.request(`/v/${id}/report.pdf`)).status).toBe(403);

    await sende(a, cookies, `/v/${id}`, `/v/${id}/email`, { email: EMAIL });
    expect(zustand(a, id)).toBe("mail_offen");
    const res = await a.app.request(`/v/${id}/report`);
    expect(res.status).toBe(403);
    // Die Begründung eines gesperrten Bereichs steht auch jetzt nirgends.
    expect(await res.text()).not.toContain("macht die Anzeige persönlich");
    expect((await a.app.request(`/v/${id}/report.pdf`)).status).toBe(403);
    expect((await a.app.request(`/v/${id}/angebot`)).status).toBe(403);
    expect(zahl(a, "einwilligung")).toBe(0);
  });

  it("schickt eine Bestätigungsmail, speichert den Link nur als Hash und zeigt die Adresse maskiert", async () => {
    const { a, id, cookies } = await pruefeDemo();
    await sende(a, cookies, `/v/${id}`, `/v/${id}/email`, { email: `  ${EMAIL} ` });
    const mails = listeMails(a.db);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ art: "bestaetigung", empfaenger: EMAIL, vorgangId: id });
    const token = /\/bestaetigen\/([A-Za-z0-9_-]{43})/.exec(mails[0]!.text)![1]!;
    const k = a.db.prepare("SELECT email, bestaetigung_hash, bestaetigt_am FROM kontakt").get() as {
      email: string; bestaetigung_hash: string; bestaetigt_am: string | null;
    };
    expect(k.email).toBe(EMAIL);
    expect(k.bestaetigung_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(k.bestaetigung_hash).not.toContain(token);
    expect(k.bestaetigt_am).toBeNull();

    const html = await (await a.app.request(`/v/${id}`)).text();
    expect(html).toContain("Fast geschafft");
    expect(html).toContain(maskiereEmail(EMAIL));
    expect(html).not.toContain(EMAIL);
    expect(html).toContain('href="/postfach"');
    // Die Adresse steht nicht im Log.
    expect(JSON.stringify(a.ereignisse)).not.toContain(EMAIL);
  });

  it("stellt nach dem Klick den Report zu und speichert die Einwilligung mit Wortlaut und Zeitpunkt", async () => {
    const { a, id } = await bisReport();
    expect(zustand(a, id)).toBe("report_fertig");
    const e = a.db.prepare("SELECT art, fassung, textfassung, erteilt_am, widerrufen_am FROM einwilligung").get() as {
      art: string; fassung: string; textfassung: string; erteilt_am: string; widerrufen_am: string | null;
    };
    expect(e).toMatchObject({ art: "report_mail", fassung: "report-1", textfassung: EINWILLIGUNG_REPORT.text, widerrufen_am: null });
    expect(Date.parse(e.erteilt_am)).toBeGreaterThan(Date.now() - 60_000);
    expect((await a.app.request(`/v/${id}/report`)).status).toBe(200);
  });

  it("führt beim zweiten Klick auf denselben Link nur zum Report und schickt nichts doppelt", async () => {
    const { a, id } = await bisReport();
    const link = linkAusMail(a, "bestaetigung", /http\S+\/bestaetigen\/\S+/);
    const nochmal = await a.app.request(link);
    expect(nochmal.status).toBe(303);
    expect(nochmal.headers.get("location")).toBe(`/v/${id}/report`);
    expect(listeMails(a.db).filter((m) => m.art === "report")).toHaveLength(1);
    expect(zahl(a, "einwilligung")).toBe(1);
  });

  it("lehnt einen abgelaufenen und einen erfundenen Link ab", async () => {
    const { a, id } = await pruefeDemo();
    const start = Date.now();
    await fordereReportAn(a.teile, id, EMAIL, start);
    const token = /\/bestaetigen\/([A-Za-z0-9_-]{43})/.exec(listeMails(a.db)[0]!.text)![1]!;
    expect(await bestaetige(a.teile, token, start + 25 * STUNDE)).toEqual({ ok: false, grund: "abgelaufen" });
    expect(zustand(a, id)).toBe("mail_offen");
    expect((await a.app.request(`/bestaetigen/${"A".repeat(43)}`)).status).toBe(404);
    expect((await a.app.request("/bestaetigen/kurz")).status).toBe(404);
    // Innerhalb der Frist gilt derselbe Link noch.
    expect(await bestaetige(a.teile, token, start + 23 * STUNDE)).toEqual({ ok: true, id });
  });

  it("weist eine ungültige Adresse ab und verschickt nichts", async () => {
    const { a, id, cookies } = await pruefeDemo();
    for (const email of ["", "kein-at", "a@b", "zwei worte@beispiel.example", "x@y.example\nBcc: z@y.example"]) {
      const res = await sende(a, cookies, `/v/${id}`, `/v/${id}/email`, { email });
      expect(res.status).toBe(422);
      expect(await res.text()).toContain("keine gültige E-Mail-Adresse");
    }
    expect(listeMails(a.db)).toHaveLength(0);
    expect(zustand(a, id)).toBe("geprueft");
  });

  it("verschickt je Vorgang höchstens drei Bestätigungsmails, und nur der neueste Link gilt", async () => {
    const { a, id, cookies } = await pruefeDemo();
    const { token } = await besuche(a.app, `/v/${id}`, cookies);
    for (let i = 0; i < 3; i++) {
      expect((await sende(a, cookies, `/v/${id}`, `/v/${id}/email`, { email: EMAIL })).status).toBe(303);
    }
    // Nach der dritten Mail bietet die Seite kein Formular mehr an. Ein direkter Aufruf wird abgewiesen.
    expect(await (await a.app.request(`/v/${id}`)).text()).toContain("schon 3-mal angefordert");
    const vierte = await a.app.request(`/v/${id}/email`, {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, email: EMAIL }),
    });
    expect(vierte.status).toBe(422);
    expect(await vierte.text()).toContain("schon mehrmals angefordert");
    const mails = listeMails(a.db); // neueste zuerst
    expect(mails).toHaveLength(3);
    const tokens = mails.map((m) => /\/bestaetigen\/([A-Za-z0-9_-]{43})/.exec(m.text)![1]!);
    expect(await bestaetige(a.teile, tokens[2]!)).toEqual({ ok: false, grund: "unbekannt" });
    expect(await bestaetige(a.teile, tokens[0]!)).toEqual({ ok: true, id });
  });

  it("nimmt das E-Mail-Formular nur mit gültigem Token an", async () => {
    const { a, id, cookies } = await pruefeDemo();
    const res = await a.app.request(`/v/${id}/email`, {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: "0".repeat(64), email: EMAIL }),
    });
    expect(res.status).toBe(403);
    expect(listeMails(a.db)).toHaveLength(0);
  });

  it("löscht unbestätigte Vorgänge nach 24 Stunden mit Bildern und Mails, bestätigte bleiben", async () => {
    const offen = await pruefeDemo();
    const a = offen.a;
    await fordereReportAn(a.teile, offen.id, EMAIL);
    const bilderOrdner = path.join(ordner, "uploads", offen.id);
    expect(existsSync(bilderOrdner)).toBe(true);

    // Ein zweiter Vorgang in derselben Datenbank, diesmal bestätigt.
    const { cookies, token } = await besuche(a.app);
    const res = await a.app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link: demo.link, text: "" }) });
    const fest = res.headers.get("location")!.slice(3);
    await fordereReportAn(a.teile, fest, "frau.m@beispiel.example");
    const t2 = /\/bestaetigen\/([A-Za-z0-9_-]{43})/.exec(listeMails(a.db)[0]!.text)![1]!;
    expect((await bestaetige(a.teile, t2)).ok).toBe(true);

    expect(loescheUnbestaetigte(a.db, ordner, Date.now() + 23 * STUNDE)).toBe(0);
    expect(loescheUnbestaetigte(a.db, ordner, Date.now() + 25 * STUNDE)).toBe(1);
    expect(a.db.prepare("SELECT id FROM vorgang").all()).toEqual([{ id: fest }]);
    expect(existsSync(bilderOrdner)).toBe(false);
    expect(existsSync(path.join(ordner, "uploads", fest))).toBe(true);
    for (const tabelle of ["anzeige", "bild", "bewertung", "kontakt"]) {
      const rest = a.db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle} WHERE vorgang_id = ?`).get(offen.id) as { n: number };
      expect(rest.n).toBe(0);
    }
    expect(listeMails(a.db).some((m) => m.vorgangId === offen.id)).toBe(false);
  });
});

describe("AK8 Report als Seite und PDF", () => {
  it("zeigt Eckdaten, Stärken, Lücken, Preisvergleich, Fragen und Grenzen", async () => {
    const { a, id } = await bisReport();
    const html = await (await a.app.request(`/v/${id}/report`)).text();
    for (const titel of [
      "Eckdaten aus Ihrer Anzeige",
      "Alle 8 Bereiche auf einen Blick",
      "Was Ihre Anzeige gut macht",
      "Was fehlt",
      "Ihr Preis im Vergleich",
      "Fragen, die Kaufinteressenten stellen werden",
      "Grenzen dieser Prüfung",
    ]) {
      expect(html).toContain(titel);
    }
    // Jetzt ist auch die Begründung der Bereiche zu sehen, die vorher gesperrt waren.
    expect(html).toContain("macht die Anzeige persönlich");
    expect(html).toContain("Ihr Preis entspricht 3.464 € je m² Wohnfläche.");
    expect(html).toContain("zwischen 3.270 und 4.370 € je m²");
    expect(html).toContain("8 % unter dem mittleren Wert");
    expect(html).toContain("Wann wurde die Gasheizung eingebaut");
    expect(html).toContain("Fehlt im Text: Energieausweis");
    expect(html.match(/<span class="frage">/g)).toHaveLength(6);
    expect(html).toContain("Das Objekt selbst hat niemand gesehen");
    expect(html).toContain("fehlt in der Anzeige"); // Angaben aus dem Energieausweis
    expect(html).toContain("feste Beispielantwort");
  });

  it("liefert das PDF, erzeugt es nur einmal und lädt in der Druckfassung nichts nach", async () => {
    const pdf = falschesPdf();
    const { a, id } = await bisReport({ pdf });
    const res = await a.app.request(`/v/${id}/report.pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    await a.app.request(`/v/${id}/report.pdf`);
    expect(pdf.seiten).toHaveLength(1);
    const druck = pdf.seiten[0]!;
    expect(druck.startsWith("<!doctype html>")).toBe(true);
    expect(druck).toContain("Fragen, die Kaufinteressenten stellen werden");
    // Das Logo steht als data-Adresse im Dokument. Sonst lädt die Druckfassung nichts.
    expect(druck).toContain('<img class="marke-logo" src="data:image/svg+xml;base64,');
    expect(druck.replace(/ src="data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+"/g, "")).not.toMatch(/<script|<link|src=|href=/);
  });

  it("zeigt statt eines Fehlers einen Hinweis, wenn der Browser für das PDF fehlt", async () => {
    const kaputt: PdfErzeuger = {
      async ausHtml(): Promise<Buffer> {
        throw new PdfNichtBereit("Executable doesn't exist");
      },
      async schliesse(): Promise<void> {},
    };
    const { a, id } = await bisReport({ pdf: kaputt });
    const res = await a.app.request(`/v/${id}/report.pdf`);
    expect(res.status).toBe(503);
    expect(await res.text()).toContain("Der Report steht als Seite bereit");
  });
});

describe("AK9 Angebot in der Report-Mail, AK19 Postfach", () => {
  it("schickt mit dem Report das Angebot für 15 € und einen Link zum Widerruf", async () => {
    const { a, id } = await bisReport();
    const mail = listeMails(a.db).find((m) => m.art === "report")!;
    expect(mail.empfaenger).toBe(EMAIL);
    expect(mail.betreff).toBe("Ihr ImmoBoost-Report: 48 von 100 Punkten");
    expect(mail.text).toContain(`${a.konfig.basisUrl}/v/${id}/report`);
    expect(mail.text).toContain(`${a.konfig.basisUrl}/v/${id}/report.pdf`);
    expect(mail.text).toContain("Ihre ganze Anzeige neu für 15 €");
    expect(mail.text).toContain(`${a.konfig.basisUrl}/v/${id}/angebot`);
    expect(mail.text).toContain("keine Verkaufsgarantie");
    expect(mail.text).toMatch(/\/abmelden\/[A-Za-z0-9_-]{22}\/[0-9a-f]{64}/);
    expect(mail.text).not.toContain("—");
  });

  it("zeigt im Postfach jede Mail mit anklickbaren Links auf den eigenen Server", async () => {
    const { a, id } = await bisReport();
    const liste = await (await a.app.request("/postfach")).text();
    expect(liste).toContain("Bitte bestätigen Sie Ihre E-Mail-Adresse");
    expect(liste).toContain("Ihr ImmoBoost-Report: 48 von 100 Punkten");
    expect(liste).toContain("Es verlässt keine Mail diesen Rechner");
    const nr = listeMails(a.db).find((m) => m.art === "report")!.id;
    const html = await (await a.app.request(`/postfach/${nr}`)).text();
    expect(html).toContain(`<a href="/v/${id}/angebot">`);
    expect(html).toContain("demo@immoboost.invalid");
    expect((await a.app.request("/postfach/999")).status).toBe(404);
    expect((await a.app.request("/postfach/abc")).status).toBe(404);
  });

  it("löscht beim Widerruf Adresse und Mails und behält den Nachweis der Einwilligung", async () => {
    const { a, id, cookies } = await bisReport();
    const link = linkAusMail(a, "report", /http\S+\/abmelden\/\S+/);
    expect((await a.app.request(link.slice(0, -1) + (link.endsWith("0") ? "1" : "0"))).status).toBe(404);
    const seite = await a.app.request(link);
    expect(seite.status).toBe(200);
    // Der Aufruf der Seite allein widerruft nichts, erst der Knopf.
    expect(zahl(a, "kontakt")).toBe(1);
    const res = await sende(a, cookies, link, link);
    expect(await res.text()).toContain("Ihre Einwilligung ist widerrufen");
    expect(zahl(a, "kontakt")).toBe(0);
    expect(zahl(a, "mail")).toBe(0);
    const e = a.db.prepare("SELECT fassung, erteilt_am, widerrufen_am FROM einwilligung").get() as {
      fassung: string; erteilt_am: string; widerrufen_am: string | null;
    };
    expect(e.fassung).toBe("report-1");
    expect(e.widerrufen_am).not.toBeNull();
    expect(JSON.stringify(a.db.prepare("SELECT * FROM einwilligung").all())).not.toContain(EMAIL);
    // Der Report bleibt über seinen Link erreichbar.
    expect((await a.app.request(`/v/${id}/report`)).status).toBe(200);
  });
});

describe("AK10 neue Anzeige für 15 €", () => {
  it("bucht eine simulierte Zahlung und zeigt Titel, Beschreibung, Bildfolge, Lücken und Pflichtangaben", async () => {
    const { a, id, res } = await bisAnzeige();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/v/${id}/anzeige`);
    expect(zustand(a, id)).toBe("anzeige_fertig");
    expect(a.db.prepare("SELECT stufe, betrag_eur, simuliert FROM zahlung").all()).toEqual([
      { stufe: "anzeige", betrag_eur: 15, simuliert: 1 },
    ]);
    const html = await (await a.app.request(`/v/${id}/anzeige`)).text();
    expect(html).toContain("Einfamilienhaus in Erfurt, 140 m², 5 Zimmer, Garten und Garage");
    expect(html).toContain("62 von 65 Zeichen");
    expect(html).toContain("Für wen dieses Haus passt");
    expect(html).toContain('<mark class="luecke">[Bitte ergänzen: Einbaujahr der Heizung]</mark>');
    expect(html).toContain("Das müssen Sie noch ergänzen");
    expect(html).toContain("Ihre Bilder in neuer Reihenfolge");
    expect(html.match(/<strong>Platz \d<\/strong>/g)).toHaveLength(demo.bilder.length);
    expect(html).toContain("Diese Fotos fehlen");
    expect(html).toContain("§ 87");
    expect(html).toContain("keine Rechtsberatung");
    expect(html).toContain("Energieeffizienzklasse");
    expect(html).toContain("feste Beispielantwort");
  });

  it("zeigt Vorher und Nachher mit Score und übernimmt die Bildwelt von vorher", async () => {
    const { a, id } = await bisAnzeige();
    const dok = ladeNeueAnzeige(a.teile, id)!;
    // Nachher: 9 + 4 (Bildwelt von vorher) + 8 + 6 + 8 + 5 + 4 + 6 = 50 von 80
    expect(dok.nachher?.score).toBe(63);
    expect(dok.nachher?.nichtBewertet).toEqual([]);
    expect(dok.nachher?.bereiche.find((b) => b.bereich === "bildwelt")).toEqual(
      demoAntwort.bereiche.find((b) => b.bereich === "bildwelt"),
    );
    const html = await (await a.app.request(`/v/${id}/anzeige`)).text();
    expect(html).toContain("Vorher 48, nachher 63 von 100 Punkten.");
    expect(html).toContain("Vorher und nachher je Bereich");
    expect(html).toContain("(gleiche Fotos)");
    expect(a.ereignisse.find((e) => e.ereignis === "anzeige_fertig")?.daten).toMatchObject({ score_vorher: 48, score_nachher: 63 });
    // Die Startseite zeigt als Beispiel genau diese gemessenen Werte und Titel, keine erfundenen.
    const bewertung = a.db.prepare("SELECT score FROM bewertung").get() as { score: number };
    expect(BEISPIEL.vorher).toEqual({ score: bewertung.score, titel: demoAntwort.eckdaten.titel });
    expect(BEISPIEL.nachher).toEqual({ score: dok.nachher?.score, titel: demoNeueAnzeige.titel });
  });

  it("gibt ohne Kauf keine neue Anzeige heraus und verkauft sie nicht vor dem Report", async () => {
    const vorReport = await pruefeDemo();
    const zuFrueh = await vorReport.a.app.request(`/v/${vorReport.id}/anzeige-kaufen`, {
      method: "POST",
      headers: { cookie: vorReport.cookies },
      body: formular({ _t: (await besuche(vorReport.a.app, `/v/${vorReport.id}`, vorReport.cookies)).token }),
    });
    expect(zuFrueh.status).toBe(303);
    expect(zustand(vorReport.a, vorReport.id)).toBe("geprueft");
    expect(zahl(vorReport.a, "zahlung")).toBe(0);

    const { a, id } = await bisReport();
    const res = await a.app.request(`/v/${id}/anzeige`);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/v/${id}/angebot`);
    const angebot = await (await a.app.request(`/v/${id}/angebot`)).text();
    expect(angebot).toContain("Für 15 € kaufen");
    expect(angebot).toContain("Es wird kein Geld abgebucht");
  });

  it("verwirft eine neue Anzeige mit erfundener Zahl, lässt neu schreiben und bucht nur einmal", async () => {
    let aufrufe = 0;
    const erfunden: KiNeueAnzeige = structuredClone(demoNeueAnzeige);
    erfunden.absaetze[0]!.text += " Die Autobahn erreichen Sie in 7 Minuten.";
    const schreiber: AnzeigenSchreiber = {
      name: "claude",
      async schreibe(): Promise<SchreibErgebnis> {
        aufrufe++;
        return {
          ok: true,
          anzeige: aufrufe === 1 ? erfunden : demoNeueAnzeige,
          lauf: {
            modell: "claude-opus-5-5",
            verbrauch: { eingabeTokens: 3_000, ausgabeTokens: 1_500, cacheLeseTokens: 0, cacheSchreibTokens: 0 },
            kostenUsd: 0.042,
            dauerMs: 9,
            stopReason: "end_turn",
          },
        };
      },
    };
    const { a, id, cookies, res } = await bisAnzeige({ schreiber, pruefer: festerPruefer(demoAntwort, demoNachher) });
    // Der Kauf antwortet sofort mit der Seite, die das Schreiben zeigt. Der Fehler steht dort am Schritt (AK28).
    expect(res.headers.get("location")).toBe(`/v/${id}/anzeige`);
    expect(zustand(a, id)).toBe("anzeige_bezahlt");
    expect(zahl(a, "dokument")).toBe(0);
    expect(a.ereignisse.find((e) => e.ereignis === "anzeige_fehler")?.daten?.detail).toContain("Zahlen, die im Original nicht stehen: 7");
    const seite = await (await a.app.request(`/v/${id}/anzeige`)).text();
    expect(seite).toMatch(/class="lauf-schritt ist-fertig" data-schritt="schreiben"/);
    expect(seite).toMatch(/class="lauf-schritt ist-fehler" data-schritt="gegenpruefen"/);
    expect(seite).toContain("Wir haben den neuen Text verworfen");
    expect(seite).toContain("Bezahlt haben");
    expect(seite).toContain("Anzeige noch einmal schreiben");
    expect(seite).not.toContain("Für 15 € kaufen");
    // Die verworfene Zahl selbst steht nirgends auf der Seite.
    expect(seite).not.toContain("7 Minuten");
    const angebot = await (await a.app.request(`/v/${id}/angebot`)).text();
    expect(angebot).toContain("Anzeige jetzt schreiben");
    expect(angebot).not.toContain("Für 15 € kaufen");

    // Ein zweiter Kauf ist nicht möglich, ein zweiter Schreibversuch schon.
    await sende(a, cookies, `/v/${id}/angebot`, `/v/${id}/anzeige-kaufen`);
    expect(zahl(a, "zahlung")).toBe(1);
    const zweiter = await sende(a, cookies, `/v/${id}/anzeige`, `/v/${id}/anzeige-erzeugen`);
    expect(zweiter.headers.get("location")).toBe(`/v/${id}/anzeige`);
    expect(zustand(a, id)).toBe("anzeige_fertig");
    expect(zahl(a, "zahlung")).toBe(1);
    const zwecke = (a.db.prepare("SELECT zweck FROM ki_lauf ORDER BY id").all() as { zweck: string }[]).map((z) => z.zweck);
    expect(zwecke).toEqual(["gratis_check", "neue_anzeige", "neue_anzeige", "nachher_check"]);
  });

  it("liefert die Anzeige auch dann, wenn die Nachher-Prüfung kein verlässliches Ergebnis hat", async () => {
    const ohneBelege = structuredClone(demoNachher);
    for (const b of ohneBelege.bereiche) b.belege = [];
    const { a, id } = await bisAnzeige({ pruefer: festerPruefer(demoAntwort, ohneBelege), schreiber: {
      name: "claude",
      async schreibe(): Promise<SchreibErgebnis> {
        return { ok: true, anzeige: demoNeueAnzeige, lauf: { modell: "x", verbrauch: { eingabeTokens: 1, ausgabeTokens: 1, cacheLeseTokens: 0, cacheSchreibTokens: 0 }, kostenUsd: null, dauerMs: 1, stopReason: "end_turn" } };
      },
    } });
    expect(zustand(a, id)).toBe("anzeige_fertig");
    expect(ladeNeueAnzeige(a.teile, id)!.nachher).toBeNull();
    const html = await (await a.app.request(`/v/${id}/anzeige`)).text();
    expect(html).toContain("konnten wir nicht verlässlich berechnen");
    expect(html).not.toContain("Vorher und nachher je Bereich");
  });
});

describe("AK11 Musterexposé mit Preisschalter", () => {
  it("ist bei Preis 0 nach dem Report gratis zu sehen und klar als Muster gekennzeichnet", async () => {
    const { a, id } = await bisAnzeige();
    const anzeige = await (await a.app.request(`/v/${id}/anzeige`)).text();
    expect(anzeige).toContain("Musterexposé ansehen (gratis)");
    const html = await (await a.app.request(`/v/${id}/expose`)).text();
    expect(html).toContain("So könnte Ihr Exposé aussehen");
    expect(html).toContain("Dieses Haus gibt es nicht");
    expect(html).toContain("Raumaufteilung");
    expect(html).toContain("Energieeffizienzklasse");
    expect(html).not.toContain("freischalten");
    expect(zahl(a, "zahlung")).toBe(1); // nur die neue Anzeige
    const bild = await a.app.request("/muster/bild/muster-abend.jpg");
    expect(bild.status).toBe(200);
    expect(bild.headers.get("content-type")).toBe("image/jpeg");
    // 0.9.0: Jedes Bild des Musters liegt vor, die Grundrisse als SVG. Das Muster erfüllt alle 8 Prüfbereiche sichtbar.
    const plan = await a.app.request("/muster/bild/muster-grundriss-eg.svg");
    expect(plan.headers.get("content-type")).toBe("image/svg+xml");
    expect(await plan.text()).not.toContain("<script");
    const dateien = [...html.matchAll(/\/muster\/bild\/([a-z0-9-]+\.(?:jpg|svg))/g)].map((m) => m[1]!);
    expect(new Set(dateien).size).toBeGreaterThanOrEqual(16);
    for (const d of new Set(dateien)) expect((await a.app.request(`/muster/bild/${d}`)).status).toBe(200);
    expect(html.match(/class="ex-punkt"/g)).toHaveLength(8);
    expect(html.match(/data-vergleich/g)).toHaveLength(4);
    expect(html).toContain("Einrichtungsvorschlag, mit KI erstellt");
    expect(html).toContain('data-zoom="galerie"');
    expect(html.toLowerCase()).not.toContain("ohne makler");
    // Ein Bild der Beispiel-Anzeige liegt im selben Ordner, gehört aber nicht zum Muster.
    expect((await a.app.request("/muster/bild/01-aussen.jpg")).status).toBe(404);
    expect((await a.app.request("/muster/bild/..%2Fbeispiel-anzeige.json")).status).toBe(404);
  });

  it("zeigt bei einem Preis über 0 erst nach der simulierten Zahlung das ganze Muster", async () => {
    const { a, id, cookies } = await bisReport({ exposePreisEur: 5 });
    const vorher = await (await a.app.request(`/v/${id}/expose`)).text();
    expect(vorher).toContain("Musterexposé für 5 € freischalten");
    expect(vorher).not.toContain("So ist es heute");
    expect(vorher).not.toContain("data-zoom");
    const res = await sende(a, cookies, `/v/${id}/expose`, `/v/${id}/expose-kaufen`);
    expect(res.status).toBe(303);
    expect(a.db.prepare("SELECT stufe, betrag_eur, simuliert FROM zahlung").all()).toEqual([
      { stufe: "expose", betrag_eur: 5, simuliert: 1 },
    ]);
    const nachher = await (await a.app.request(`/v/${id}/expose`)).text();
    expect(nachher).toContain("So ist es heute");
    expect(nachher).toContain("Dachgeschoss");
    expect(nachher).not.toContain("freischalten");
    // Ein zweiter Klick bucht nicht noch einmal.
    await sende(a, cookies, `/v/${id}/expose`, `/v/${id}/expose-kaufen`);
    expect(zahl(a, "zahlung")).toBe(1);
  });

  it("ist vor dem Report nicht erreichbar", async () => {
    const { a, id } = await pruefeDemo();
    expect((await a.app.request(`/v/${id}/expose`)).status).toBe(403);
  });
});

/** Nimmt einer frischen Datenbank alles, was die Migrationen 8 und 9 (Bildwerkstatt, letzte Seite; ADR 0010) gebracht haben. */
function ohneBildwerkstatt(db: ReturnType<typeof oeffneDb>): void {
  db.exec("DROP TABLE ki_bild; DROP TABLE bild_buchung;");
  for (const spalte of ["bilder_stand", "galerie_json", "bilder_durch", "bilder_am", "ph_letzte_seite", "ph_letzte_seite_durch", "ph_letzte_seite_am"]) db.exec(`ALTER TABLE dossier DROP COLUMN ${spalte}`);
  db.exec("DELETE FROM schema_version WHERE version >= 8");
}

describe("AK51 Musterexposé öffentlich, Vorschau auf der Startseite", () => {
  it("zeigt bei Preis 0 auf der Startseite eine Vorschau, die das Muster in einem neuen Fenster öffnet", async () => {
    const { a } = await bisAnzeige();
    const start = await (await a.app.request("/")).text();
    expect(start).toMatch(/<a[^>]*class="ex-vorschau"[^>]*href="\/musterexpose"[^>]*target="_blank"[^>]*rel="noopener"/);
    expect(start).toContain("/static/img/musterexpose-vorschau.jpg");
    const res = await a.app.request("/musterexpose");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("So könnte Ihr Exposé aussehen");
    expect(html).toContain("Dieses Haus gibt es nicht");
    expect(html).toContain("Energieeffizienzklasse");
    // Ohne Vorgang gibt es nichts zu kaufen und keinen Weg in einen Vorgang.
    expect(html).not.toContain("freischalten");
    expect(html).not.toContain("/v/");
    expect(html).toContain('href="/#pruefen"');
  });

  it("bleibt mit Preis hinter dem Kauf: keine Vorschau, keine öffentliche Seite", async () => {
    const { a } = await bisAnzeige({ exposePreisEur: 5 });
    expect(await (await a.app.request("/")).text()).not.toContain("ex-vorschau");
    expect((await a.app.request("/musterexpose")).status).toBe(404);
  });
});

describe("Datenbank", () => {
  it("lässt keine echte Zahlung zu: simuliert ist immer 1", async () => {
    const { a, id } = await bisReport();
    expect(() =>
      a.db.prepare("INSERT INTO zahlung (vorgang_id, stufe, betrag_eur, simuliert, erstellt_am) VALUES (?, 'dossier', 300, 0, 'x')").run(id),
    ).toThrow(/CHECK/);
  });

  it("zieht eine Datenbank aus Phase 1 ohne Datenverlust auf den neuen Stand", async () => {
    const datei = path.join(ordner, "alt.sqlite");
    // Stand nach Migration 1: eine Bewertung ohne die neuen Spalten.
    const neu = oeffneDb(datei);
    ohneBildwerkstatt(neu);
    neu.exec("DROP TABLE lauf; DROP TABLE lead; DROP TABLE dossier_pruefung; DROP TABLE pruefer;");
    neu.exec("DROP TABLE ph_lauf; DROP TABLE dossier;");
    neu.exec("DROP TABLE kontakt; DROP TABLE einwilligung; DROP TABLE zahlung; DROP TABLE mail; DROP TABLE dokument;");
    neu.exec("ALTER TABLE bewertung DROP COLUMN fragen_json; ALTER TABLE bewertung DROP COLUMN bilder_json;");
    neu.exec("DELETE FROM schema_version WHERE version >= 2");
    neu.exec("INSERT INTO vorgang (id, zustand, erstellt_am, geaendert_am) VALUES ('AAAAAAAAAAAAAAAAAAAAAA', 'geprueft', 'x', 'x')");
    neu.exec(`INSERT INTO bewertung (vorgang_id, score, bereiche_json, verworfen_json, hebel_json, kurzurteil, gewichte_fassung, pruefer, erstellt_am)
              VALUES ('AAAAAAAAAAAAAAAAAAAAAA', 48, '[]', '[]', '[]', 'kurz', 'gleich-1', 'attrappe', 'x')`);
    neu.close();

    const db = oeffneDb(datei);
    expect(db.prepare("SELECT MAX(version) AS v FROM schema_version").get()).toEqual({ v: 10 });
    expect(db.prepare("SELECT score, fragen_json, bilder_json FROM bewertung").get()).toEqual({ score: 48, fragen_json: "[]", bilder_json: "[]" });
    db.close();
  });

  it("zieht eine Datenbank aus Phase 2 auf den Stand mit Hausdossier, ohne etwas zu verlieren", async () => {
    const datei = path.join(ordner, "p2.sqlite");
    const alt = oeffneDb(datei);
    ohneBildwerkstatt(alt);
    alt.exec("DROP TABLE lauf; DROP TABLE lead; DROP TABLE dossier_pruefung; DROP TABLE pruefer;");
    alt.exec("DROP TABLE ph_lauf; DROP TABLE dossier; DELETE FROM schema_version WHERE version >= 3");
    alt.exec("INSERT INTO vorgang (id, zustand, erstellt_am, geaendert_am) VALUES ('BBBBBBBBBBBBBBBBBBBBBB', 'anzeige_fertig', 'x', 'x')");
    alt.exec("INSERT INTO zahlung (vorgang_id, stufe, betrag_eur, erstellt_am) VALUES ('BBBBBBBBBBBBBBBBBBBBBB', 'anzeige', 15, 'x')");
    alt.close();

    const db = oeffneDb(datei);
    expect(db.prepare("SELECT MAX(version) AS v FROM schema_version").get()).toEqual({ v: 10 });
    expect(db.prepare("SELECT zustand FROM vorgang").get()).toEqual({ zustand: "anzeige_fertig" });
    expect(db.prepare("SELECT stufe, betrag_eur FROM zahlung").get()).toEqual({ stufe: "anzeige", betrag_eur: 15 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM dossier").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM ph_lauf").get()).toEqual({ n: 0 });
    db.close();
  });

  it("zieht eine Datenbank aus Phase 3 auf den Stand mit Freigabe und Leads: Der Entwurf bleibt, wie er ist", async () => {
    const datei = path.join(ordner, "p3.sqlite");
    const alt = oeffneDb(datei);
    ohneBildwerkstatt(alt);
    // Stand nach Migration 3: Hausdossier ohne die Spalten der Freigabe, keine Anmeldung, keine Leads.
    alt.exec("DROP TABLE lauf; DROP TABLE lead; DROP TABLE dossier_pruefung; DROP TABLE pruefer;");
    alt.exec("ALTER TABLE dossier DROP COLUMN hausdossier_pdf; ALTER TABLE dossier DROP COLUMN gesendet_am;");
    // Die Spalten für den Marktwert kamen erst mit Migration 6.
    for (const spalte of ["marktwert_eur", "marktwert_unten_eur", "marktwert_oben_eur", "marktwert_durch", "marktwert_am"]) {
      alt.exec(`ALTER TABLE dossier DROP COLUMN ${spalte}`);
    }
    alt.exec("DELETE FROM schema_version WHERE version >= 4");
    // (Die Spalte lead.kennung aus Migration 5 ist mit der Tabelle verschwunden.)
    alt.exec("INSERT INTO makler (kennung, name, firma) VALUES ('demo-makler', 'Maria Beispiel', 'Beispiel Immobilien Erfurt')");
    alt.exec("INSERT INTO vorgang (id, zustand, makler_kennung, erstellt_am, geaendert_am) VALUES ('CCCCCCCCCCCCCCCCCCCCCC', 'dossier_entwurf', 'demo-makler', 'x', 'x')");
    alt.exec(`INSERT INTO dossier (vorgang_id, titel, eingabe_json, ph_pdf, ph_pdf_quelle, erstellt_am, geaendert_am)
              VALUES ('CCCCCCCCCCCCCCCCCCCCCC', 'ImmoBoost-Demo CCCCCCCC', '{"felder":[],"hindernisse":[]}', 'pricehubble-lauf-9.pdf', 'skript', 'x', 'x')`);
    alt.close();

    const db = oeffneDb(datei);
    expect(db.prepare("SELECT MAX(version) AS v FROM schema_version").get()).toEqual({ v: 10 });
    expect(db.prepare("SELECT zustand FROM vorgang").get()).toEqual({ zustand: "dossier_entwurf" });
    expect(db.prepare("SELECT ph_pdf, hausdossier_pdf, freigabe_am, gesendet_am, marktwert_eur, marktwert_am FROM dossier").get()).toEqual({
      ph_pdf: "pricehubble-lauf-9.pdf",
      hausdossier_pdf: null,
      freigabe_am: null,
      gesendet_am: null,
      // Migration 6: Zu alten Dossiers ist kein Marktwert eingetragen. Erfunden wird keiner.
      marktwert_eur: null,
      marktwert_am: null,
    });
    for (const tabelle of ["pruefer", "lead", "dossier_pruefung"]) {
      expect(db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle}`).get()).toEqual({ n: 0 });
    }
    expect(() => db.prepare("SELECT kennung FROM lead").all()).not.toThrow();
    // Der Makler aus der alten Datenbank bleibt, ein Zugang kommt erst aus der Umgebung.
    expect(db.prepare("SELECT login, passwort_hash FROM makler").get()).toEqual({ login: null, passwort_hash: null });
    db.close();
  });

  it("zieht eine Datenbank der Version 0.6.0 auf den Stand mit Fortschritt: nur eine neue Tabelle, alles andere bleibt", async () => {
    const datei = path.join(ordner, "v060.sqlite");
    const alt = oeffneDb(datei);
    ohneBildwerkstatt(alt);
    // Stand nach Migration 6: ohne die Tabelle lauf. So sieht eine Datenbank aus, die mit 0.6.0 gearbeitet hat.
    alt.exec("DROP TABLE lauf; DELETE FROM schema_version WHERE version >= 7");
    alt.exec("INSERT INTO vorgang (id, zustand, erstellt_am, geaendert_am) VALUES ('DDDDDDDDDDDDDDDDDDDDDD', 'report_fertig', 'x', 'x')");
    alt.exec("INSERT INTO anzeige (vorgang_id, quelle, link, rohtext) VALUES ('DDDDDDDDDDDDDDDDDDDDDD', 'link', 'https://beispiel.example/a', 'Text der Anzeige')");
    alt.exec(`INSERT INTO bewertung (vorgang_id, score, bereiche_json, verworfen_json, hebel_json, kurzurteil, gewichte_fassung, pruefer, erstellt_am)
              VALUES ('DDDDDDDDDDDDDDDDDDDDDD', 61, '[]', '[]', '[]', 'kurz', 'gleich-1', 'claude', 'x')`);
    alt.exec(`INSERT INTO ki_lauf (vorgang_id, zweck, modell, eingabe_tokens, ausgabe_tokens, cache_lese_tokens, cache_schreib_tokens, kosten_usd, dauer_ms, stop_reason, erstellt_am)
              VALUES ('DDDDDDDDDDDDDDDDDDDDDD', 'gratis_check', 'claude-opus-5-5', 6096, 4857, 0, 0, 0.12, 48000, 'end_turn', 'x')`);
    const vorher = {
      vorgang: alt.prepare("SELECT * FROM vorgang").all(),
      anzeige: alt.prepare("SELECT * FROM anzeige").all(),
      bewertung: alt.prepare("SELECT * FROM bewertung").all(),
      kiLauf: alt.prepare("SELECT * FROM ki_lauf").all(),
    };
    alt.close();

    const db = oeffneDb(datei);
    expect(db.prepare("SELECT MAX(version) AS v FROM schema_version").get()).toEqual({ v: 10 });
    expect(db.prepare("SELECT * FROM vorgang").all()).toEqual(vorher.vorgang);
    expect(db.prepare("SELECT * FROM anzeige").all()).toEqual(vorher.anzeige);
    expect(db.prepare("SELECT * FROM bewertung").all()).toEqual(vorher.bewertung);
    expect(db.prepare("SELECT * FROM ki_lauf").all()).toEqual(vorher.kiLauf);
    expect(db.prepare("SELECT COUNT(*) AS n FROM lauf").get()).toEqual({ n: 0 });
    db.close();
    // Ein zweiter Start ändert nichts mehr.
    const nochmal = oeffneDb(datei);
    expect(nochmal.prepare("SELECT COUNT(*) AS n FROM schema_version").get()).toEqual({ n: 10 });
    nochmal.close();
  });

  it("zeigt einen Vorgang aus der Zeit vor dem Fortschritt wie bisher: Ohne Lauf gibt es keine Schrittanzeige", async () => {
    const { a, id } = await bisReport();
    a.db.prepare("DELETE FROM lauf").run();
    const html = await (await a.app.request(`/v/${id}`)).text();
    expect(html).toContain("Score 48 von 100");
    expect(html).not.toContain("data-lauf");
    expect((await a.app.request(`/v/${id}/stand`)).status).toBe(404);
  });
});
