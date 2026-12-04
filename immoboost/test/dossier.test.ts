import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ladePhKonfig } from "../src/config.js";
import { listeMails } from "../src/mail/mailer.js";
import { TITEL_PRAEFIX } from "../src/ph/felder.js";
import type { PhErgebnis } from "../src/ph/treiber.js";
import {
  ladeDossier,
  ladeLaeufe,
  nimmHandPdf,
  PREIS_DOSSIER_EUR,
  raeumeHaengendeLaeufeAuf,
  starteLauf,
} from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { bestaetige, fordereReportAn } from "../src/vorgang/kontakt.js";
import { baueApp, besuche, demo, demoAntwort, falscherTreiber, festerPruefer, formular, meldeAn, ohneKiBilder, testPdf, type BauOptionen } from "./hilfe.js";

const EMAIL = "herr.k@beispiel.example";
let PDF: Buffer;
beforeAll(async () => {
  PDF = await testPdf(3);
});
const ADRESSE_SCHEITERT: PhErgebnis = {
  ok: false,
  grund: "adresse",
  detail: "Das Dash meldet: Adresse nicht spezifisch genug.",
  dossierUrl: null,
};

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-dossier-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

type Aufbau = ReturnType<typeof baueApp>;

const zustand = (a: Aufbau, id: string): string =>
  (a.db.prepare("SELECT zustand FROM vorgang WHERE id = ?").get(id) as { zustand: string }).zustand;

/** Wartet, bis der Lauf im Hintergrund fertig ist. */
async function lauffertig(a: Aufbau): Promise<void> {
  for (let i = 0; i < 400 && a.teile.phSperre.aktiv !== null; i++) await new Promise((r) => setTimeout(r, 5));
  expect(a.teile.phSperre.aktiv).toBeNull();
}

/** Ein neuer Besucher prüft die Beispiel-Anzeige in einer bestehenden App. */
async function neuerVorgang(a: Aufbau) {
  const { cookies, token } = await besuche(a.app);
  const res = await a.app.request("/pruefen", {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, link: demo.link, text: "" }),
  });
  return { id: res.headers.get("location")!.slice(3), cookies };
}

/** S1 bis S4 im Schnelldurchlauf: Der Vorgang steht danach auf "anzeige_fertig". */
async function bisAnzeigeFertig(a: Aufbau) {
  const s = await neuerVorgang(a);
  expect((await fordereReportAn(a.teile, s.id, EMAIL)).ok).toBe(true);
  const mail = listeMails(a.db).find((m) => m.art === "bestaetigung")!;
  const token = /\/bestaetigen\/([A-Za-z0-9_-]+)/.exec(mail.text)![1]!;
  a.db.prepare("DELETE FROM mail").run();
  expect((await bestaetige(a.teile, token)).ok).toBe(true);
  expect((await kaufeAnzeige(a.teile, s.id)).ok).toBe(true);
  expect(zustand(a, s.id)).toBe("anzeige_fertig");
  return s;
}

async function start(o: Partial<BauOptionen> = {}) {
  const treiber = falscherTreiber();
  const a = baueApp({ ordner, treiber, ...o });
  const s = await bisAnzeigeFertig(a);
  return { a, treiber, ...s };
}

/** Kauft das Hausdossier über die Seite, wie es der Verkäufer täte. */
async function kaufe(a: Aufbau, id: string, cookies: string, felder: Record<string, string> = {}) {
  const { token } = await besuche(a.app, `/v/${id}/dossier-angebot`, cookies);
  const res = await a.app.request(`/v/${id}/dossier-kaufen`, {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, strasse: "", ...felder }),
  });
  // AK32: Nach dem Kauf wartet der Vorgang auf die Bildwerkstatt. Hier schließt der Prüfer sie ohne KI-Bilder ab,
  // und der Lauf startet, wie es der Knopf auf seiner Seite tut. Die Bildwerkstatt selbst prüft bildwerkstatt.test.ts.
  if (zustand(a, id) === "dossier_bezahlt") {
    await ohneKiBilder(a, id);
    starteLauf(a.teile, id);
  }
  return res;
}

/** Ruft eine Seite als angemeldeter Prüfer auf. */
async function alsPruefer(a: Aufbau, pfad: string): Promise<Response> {
  return a.app.request(pfad, { headers: { cookie: await meldeAn(a.app, "pruefer") } });
}

async function sendeAlsPruefer(a: Aufbau, id: string, pfad: string, body: (token: string) => FormData) {
  const cookies = await meldeAn(a.app, "pruefer");
  const { token } = await besuche(a.app, `/pruefer/${id}`, cookies);
  return a.app.request(`/pruefer/${id}/${pfad}`, { method: "POST", headers: { cookie: cookies }, body: body(token) });
}

const mitPdf = (daten: Buffer, name = "export.pdf") => (token: string) => {
  const f = formular({ _t: token });
  f.set("pdf", new File([new Uint8Array(daten)], name, { type: "application/pdf" }));
  return f;
};

describe("S6 Angebot Hausdossier", () => {
  it("gibt es erst nach der neuen Anzeige", async () => {
    const a = baueApp({ ordner });
    const { id } = await neuerVorgang(a);
    expect((await a.app.request(`/v/${id}/dossier-angebot`)).status).toBe(403);
    expect((await a.app.request(`/v/${id}/dossier`)).status).toBe(303);
  });

  it("zeigt vor dem Kauf, was aus der Anzeige stammt und was wir annehmen", async () => {
    const { a, id } = await start();
    const res = await a.app.request(`/v/${id}/dossier-angebot`);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain("Ihr Hausdossier für 300 €");
    expect(html).toContain(`action="/v/${id}/dossier-kaufen"`);
    expect(html).toContain("Das steht in Ihrer Anzeige");
    expect(html).toContain("Das nehmen wir an");
    expect(html).toContain("Nordhäuser Straße 63, 99089 Erfurt");
    expect(html).toContain("Stufe 2 von 4");
    expect(html).toContain("Das lassen wir leer");
    expect(html).toContain("Marktwertschätzung, kein Verkehrswertgutachten.");
    expect(html).toContain("Es wird kein Geld abgebucht");
  });

  it("verlinkt das Angebot im Musterexposé erst, wenn die neue Anzeige da ist", async () => {
    const { a, id } = await start();
    expect(await (await a.app.request(`/v/${id}/expose`)).text()).toContain(`href="/v/${id}/dossier-angebot"`);
  });
});

describe("AK12 Kauf und Lauf", () => {
  it("bucht 300 € simuliert, startet den Lauf und endet mit PDF im Entwurf", async () => {
    const { a, id, cookies, treiber } = await start();
    const res = await kaufe(a, id, cookies);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/v/${id}/dossier`);
    await lauffertig(a);

    expect(zustand(a, id)).toBe("dossier_entwurf");
    const zahlung = a.db.prepare("SELECT betrag_eur, simuliert FROM zahlung WHERE vorgang_id = ? AND stufe = 'dossier'").get(id);
    expect(zahlung).toEqual({ betrag_eur: PREIS_DOSSIER_EUR, simuliert: 1 });

    const dossier = ladeDossier(a.teile, id)!;
    expect(dossier.titel.startsWith(TITEL_PRAEFIX)).toBe(true);
    expect(dossier.phPdfQuelle).toBe("skript");
    expect(existsSync(path.join(ordner, "dossier", id, dossier.phPdf!))).toBe(true);

    const [lauf] = ladeLaeufe(a.teile, id);
    expect(lauf).toMatchObject({ ziel: "nachbau", status: "fertig", grund: null });
    expect(lauf!.schritte.map((s) => s.name)).toEqual(["formular_offen", "anlegen_klick", "export"]);
    const protokoll = JSON.parse(readFileSync(path.join(ordner, "ph-protokolle", id, `lauf-${lauf!.id}`, "protokoll.json"), "utf8"));
    expect(protokoll).toMatchObject({ vorgang: id, ziel: "nachbau", ergebnis: { ok: true } });

    // Der Auftrag an das Skript: eigener Titel, alle Fotos als Dateien, Adresse als Annahme.
    const [auftrag] = treiber.auftraege;
    expect(auftrag!.titel).toBe(dossier.titel);
    expect(auftrag!.fotos).toHaveLength(demo.bilder.length);
    expect(auftrag!.fotos.every((f) => existsSync(f))).toBe(true);
    expect(auftrag!.eingabe.felder.find((f) => f.feld === "adresse")).toMatchObject({ herkunft: "annahme" });
  });

  it("nimmt die Straße des Verkäufers in die Eingabe", async () => {
    const { a, id, cookies, treiber } = await start();
    await kaufe(a, id, cookies, { strasse: "Am Hang 12" });
    await lauffertig(a);
    expect(treiber.auftraege[0]!.eingabe.felder.find((f) => f.feld === "adresse")).toMatchObject({
      wert: "Am Hang 12, 99089 Erfurt",
      herkunft: "verkaeufer",
    });
  });

  it("lehnt eine Straße ohne Hausnummer ab und bucht nichts", async () => {
    const { a, id, cookies, treiber } = await start();
    const res = await kaufe(a, id, cookies, { strasse: "Am Hang" });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("Straße und Hausnummer");
    expect(zustand(a, id)).toBe("anzeige_fertig");
    expect(a.db.prepare("SELECT COUNT(*) AS n FROM zahlung WHERE stufe = 'dossier'").get()).toEqual({ n: 0 });
    expect(treiber.auftraege).toHaveLength(0);
  });

  it("bucht nur einmal, auch wenn der Knopf zweimal gedrückt wird", async () => {
    const { a, id, cookies, treiber } = await start();
    const { token } = await besuche(a.app, `/v/${id}/dossier-angebot`, cookies);
    const sende = () =>
      a.app.request(`/v/${id}/dossier-kaufen`, { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, strasse: "" }) });
    const [eins, zwei] = await Promise.all([sende(), sende()]);
    expect([eins.status, zwei.status]).toEqual([303, 303]);
    expect(a.db.prepare("SELECT COUNT(*) AS n FROM zahlung WHERE stufe = 'dossier'").get()).toEqual({ n: 1 });
    // AK32: Der Kauf allein startet keinen Lauf. Erst nach der Bildwerkstatt läuft genau einer.
    expect(treiber.auftraege).toHaveLength(0);
    await ohneKiBilder(a, id);
    starteLauf(a.teile, id);
    await lauffertig(a);
    expect(treiber.auftraege).toHaveLength(1);
    expect(ladeLaeufe(a.teile, id)).toHaveLength(1);
  });

  it("verlangt das Formular-Token", async () => {
    const { a, id, cookies } = await start();
    const res = await a.app.request(`/v/${id}/dossier-kaufen`, { method: "POST", headers: { cookie: cookies }, body: formular({ strasse: "" }) });
    expect(res.status).toBe(403);
    expect(zustand(a, id)).toBe("anzeige_fertig");
  });

  it("zeigt dem Verkäufer den Stand und lädt die Seite nur neu, solange gearbeitet wird", async () => {
    const { a, id, cookies, treiber } = await start();
    const weiter = treiber.halteAn();
    await kaufe(a, id, cookies);
    const laufend = await (await a.app.request(`/v/${id}/dossier`)).text();
    expect(zustand(a, id)).toBe("ph_laeuft");
    expect(laufend).toContain("Ihr Hausdossier wird erstellt");
    expect(laufend).toContain('http-equiv="refresh"');
    expect(laufend).toContain("nachgebaute Formularseite");
    weiter();
    await lauffertig(a);
    const fertig = await (await a.app.request(`/v/${id}/dossier`)).text();
    expect(fertig).toContain("liegt zur Prüfung bei uns");
    expect(fertig).not.toContain('http-equiv="refresh"');
    expect(fertig).toContain("Das nehmen wir an");
    // Kein Dossier geht ohne Prüfung raus: Der Verkäufer bekommt hier kein PDF.
    expect(fertig).not.toContain(".pdf");
  });
});

describe("Ausweg: Mensch übernimmt", () => {
  it("landet bei einem gescheiterten Lauf beim Menschen, mit Grund im Protokoll", async () => {
    const { a, id, cookies, treiber } = await start();
    treiber.setze(ADRESSE_SCHEITERT);
    await kaufe(a, id, cookies);
    await lauffertig(a);

    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    expect(ladeLaeufe(a.teile, id)[0]).toMatchObject({ status: "mensch_uebernimmt", grund: "adresse" });
    expect(ladeDossier(a.teile, id)!.phPdf).toBeNull();

    const verkaeufer = await (await a.app.request(`/v/${id}/dossier`)).text();
    expect(verkaeufer).toContain("Ein Mensch aus unserem Team übernimmt");
    expect(verkaeufer).not.toContain("nicht spezifisch genug");

    const pruefer = await (await alsPruefer(a, `/pruefer/${id}`)).text();
    expect(pruefer).toContain("PriceHubble nimmt die Adresse nicht an.");
    expect(pruefer).toContain("nicht spezifisch genug");
    expect(pruefer).toContain(`action="/pruefer/${id}/hand-upload"`);
    expect(pruefer).toContain(`action="/pruefer/${id}/neu-starten"`);
  });

  it("startet den Browser nicht, wenn Pflichtangaben in der Anzeige fehlen", async () => {
    const ohneBaujahr = { ...demoAntwort, eckdaten: { ...demoAntwort.eckdaten, baujahr: null } };
    const { a, id, cookies, treiber } = await start({ pruefer: festerPruefer(ohneBaujahr) });
    const angebot = await (await a.app.request(`/v/${id}/dossier-angebot`)).text();
    // Seit 0.6.0 fragt die Angebotsseite den Verkäufer nach dem, was fehlt. Hier lässt er das Feld leer.
    expect(angebot).toContain("Das fehlt in Ihrer Anzeige");
    expect(angebot).toMatch(/<input[^>]*name="baujahr"/);
    expect(angebot).not.toContain("Dieses Dossier legt ein Mensch von Hand an.");

    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    expect(ladeLaeufe(a.teile, id)[0]).toMatchObject({ grund: "angaben_fehlen" });
    expect(treiber.auftraege).toHaveLength(0);
  });

  it("nimmt ein von Hand exportiertes PDF und macht daraus den Entwurf", async () => {
    const { a, id, cookies, treiber } = await start();
    treiber.setze(ADRESSE_SCHEITERT);
    await kaufe(a, id, cookies);
    await lauffertig(a);

    const keinPdf = await sendeAlsPruefer(a, id, "hand-upload", mitPdf(Buffer.from("<html>kein pdf</html>".repeat(20))));
    expect(keinPdf.status).toBe(422);
    expect(await keinPdf.text()).toContain("Die Datei ist kein PDF.");
    expect(zustand(a, id)).toBe("mensch_uebernimmt");

    // Sieht aus wie ein PDF, lässt sich aber nicht lesen: Das fiele sonst erst beim Zusammenführen auf.
    const kaputt = await sendeAlsPruefer(a, id, "hand-upload", mitPdf(Buffer.from("%PDF-1.7\n" + "x".repeat(300))));
    expect(kaputt.status).toBe(422);
    expect(await kaputt.text()).toContain("lässt sich nicht als PDF lesen");
    expect(zustand(a, id)).toBe("mensch_uebernimmt");

    const res = await sendeAlsPruefer(a, id, "hand-upload", mitPdf(PDF));
    expect(res.status).toBe(303);
    expect(zustand(a, id)).toBe("dossier_entwurf");
    expect(ladeDossier(a.teile, id)).toMatchObject({ phPdf: "pricehubble-hand.pdf", phPdfQuelle: "hand" });

    const pdf = await alsPruefer(a, `/pruefer/${id}/pricehubble.pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await pdf.arrayBuffer()).equals(PDF)).toBe(true);
  });

  it("nimmt kein PDF an, bevor ein Lauf gescheitert oder fertig ist, und nie ohne Token", async () => {
    const { a, id, cookies, treiber } = await start();
    expect(await nimmHandPdf(a.teile, id, PDF)).toEqual({ ok: false, grund: "zustand" });
    const weiter = treiber.halteAn();
    await kaufe(a, id, cookies);
    expect(await nimmHandPdf(a.teile, id, PDF)).toEqual({ ok: false, grund: "zustand" });
    weiter();
    await lauffertig(a);
    const ohneToken = await a.app.request(`/pruefer/${id}/hand-upload`, {
      method: "POST",
      headers: { cookie: await meldeAn(a.app, "pruefer") },
      body: mitPdf(PDF)(""),
    });
    expect(ohneToken.status).toBe(403);
    // Ohne Anmeldung kommt die Anfrage gar nicht bis zum Formular.
    const ohneAnmeldung = await a.app.request(`/pruefer/${id}/hand-upload`, { method: "POST", body: mitPdf(PDF)("") });
    expect(ohneAnmeldung.status).toBe(303);
    expect(ohneAnmeldung.headers.get("location")).toBe("/anmelden");
    expect(ladeDossier(a.teile, id)!.phPdfQuelle).toBe("skript");
  });

  it("lässt den Prüfer den Lauf noch einmal starten", async () => {
    const { a, id, cookies, treiber } = await start();
    treiber.setze(ADRESSE_SCHEITERT);
    await kaufe(a, id, cookies);
    await lauffertig(a);
    treiber.setze(undefined);

    const res = await sendeAlsPruefer(a, id, "neu-starten", (token) => formular({ _t: token }));
    expect(res.status).toBe(303);
    await lauffertig(a);
    expect(zustand(a, id)).toBe("dossier_entwurf");
    expect(ladeLaeufe(a.teile, id).map((l) => l.status)).toEqual(["fertig", "mensch_uebernimmt"]);

    // Im Entwurf startet kein weiterer Lauf.
    const nochmal = await sendeAlsPruefer(a, id, "neu-starten", (token) => formular({ _t: token }));
    expect(nochmal.status).toBe(422);
    expect(ladeLaeufe(a.teile, id)).toHaveLength(2);
  });

  it("räumt beim Start Läufe auf, die ein beendeter Server hinterlassen hat", async () => {
    const { a, id, cookies, treiber } = await start();
    const weiter = treiber.halteAn();
    await kaufe(a, id, cookies);
    expect(zustand(a, id)).toBe("ph_laeuft");

    // Ein neuer Prozess sieht nur die Datenbank: Der Lauf gilt dort noch als "läuft".
    expect(raeumeHaengendeLaeufeAuf({ db: a.db, log: () => {} })).toBe(1);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    expect(ladeLaeufe(a.teile, id)[0]).toMatchObject({ status: "mensch_uebernimmt", grund: "abgebrochen" });
    expect(raeumeHaengendeLaeufeAuf({ db: a.db, log: () => {} })).toBe(0);
    weiter();
    // Der alte Lauf darf beim Auslaufen scheitern, ohne den Stand zu verändern.
    for (let i = 0; i < 400 && a.teile.phSperre.aktiv !== null; i++) await new Promise((r) => setTimeout(r, 5));
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
  });
});

describe("ADR 0002 Grenzen des Laufs", () => {
  it("lässt nur einen Lauf zur selben Zeit zu", async () => {
    const treiber = falscherTreiber();
    const a = baueApp({ ordner, treiber });
    const eins = await bisAnzeigeFertig(a);
    const zwei = await bisAnzeigeFertig(a);
    const weiter = treiber.halteAn();
    await kaufe(a, eins.id, eins.cookies);
    await kaufe(a, zwei.id, zwei.cookies);

    expect(zustand(a, eins.id)).toBe("ph_laeuft");
    // Die Bilder des zweiten Dossiers stehen fest, sein Lauf wartet auf die Sperre.
    expect(zustand(a, zwei.id)).toBe("bilder_fertig");
    expect(starteLauf(a.teile, zwei.id)).toEqual({ ok: false, grund: "belegt" });
    const pruefer = await (await alsPruefer(a, `/pruefer/${zwei.id}`)).text();
    expect(pruefer).toContain("Es läuft immer nur einer.");

    // Ist der erste Lauf fertig, startet das wartende Dossier von selbst. Niemand muss es anstoßen.
    weiter();
    await lauffertig(a);
    expect(zustand(a, eins.id)).toBe("dossier_entwurf");
    expect(zustand(a, zwei.id)).toBe("dossier_entwurf");
    expect(treiber.auftraege.map((x) => x.titel)).toEqual([ladeDossier(a.teile, eins.id)!.titel, ladeDossier(a.teile, zwei.id)!.titel]);
  });

  it("startet am echten Dash nicht mehr als die erlaubten Läufe in 24 Stunden", async () => {
    const treiber = falscherTreiber(undefined, "echt");
    const a = baueApp({ ordner, treiber, ph: { ziel: "echt", laeufeProTag: 1 } });
    const eins = await bisAnzeigeFertig(a);
    const zwei = await bisAnzeigeFertig(a);
    await kaufe(a, eins.id, eins.cookies);
    await lauffertig(a);
    // Der Zähler liegt beim Browser-Profil, nicht in der Datenbank: Ein Zurücksetzen der Demo löscht ihn nicht.
    a.db.prepare("DELETE FROM ph_lauf").run();
    expect(existsSync(path.join(ordner, "pw-profil", "immoboost-laeufe.json"))).toBe(true);
    await kaufe(a, zwei.id, zwei.cookies);
    await lauffertig(a);

    expect(zustand(a, eins.id)).toBe("dossier_entwurf");
    expect(zustand(a, zwei.id)).toBe("mensch_uebernimmt");
    expect(ladeLaeufe(a.teile, zwei.id)[0]).toMatchObject({ ziel: "echt", grund: "tageslimit" });
    expect(treiber.auftraege).toHaveLength(1);
  });

it("erlaubt am echten Dash einen neuen Lauf, wenn das Formular nach dem Klick abgelehnt wurde und offen blieb", async () => {
    const abgelehnt: PhErgebnis = { ok: false, grund: "abgelehnt", detail: "Das Dash lehnt das Formular ab: Der Text ist zu lang.", dossierUrl: null };
    const treiber = falscherTreiber(abgelehnt, "echt");
    const a = baueApp({ ordner, treiber, ph: { ziel: "echt" } });
    const { id, cookies } = await bisAnzeigeFertig(a);
    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    expect(ladeLaeufe(a.teile, id)[0]!.schritte.map((s) => s.name)).toContain("anlegen_klick");

    // Nichts angelegt, also kein Duplikat möglich: Der Prüfer darf neu starten.
    treiber.setze(undefined);
    const res = await sendeAlsPruefer(a, id, "neu-starten", (token) => formular({ _t: token }));
    expect(res.status).toBe(303);
    await lauffertig(a);
    expect(treiber.auftraege).toHaveLength(2);
  });

  it("legt am echten Dash kein zweites Dossier an, wenn ein Lauf nach dem Klick auf Anlegen gescheitert ist", async () => {
    const export_scheitert: PhErgebnis = { ok: false, grund: "export", detail: "Export gescheitert.", dossierUrl: "https://dash.pricehubble.com/dossier/abc" };
    const treiber = falscherTreiber(export_scheitert, "echt");
    const a = baueApp({ ordner, treiber, ph: { ziel: "echt" } });
    const { id, cookies } = await bisAnzeigeFertig(a);
    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");

    treiber.setze(undefined);
    expect(starteLauf(a.teile, id)).toEqual({ ok: false, grund: "doppelt" });
    const res = await sendeAlsPruefer(a, id, "neu-starten", (token) => formular({ _t: token }));
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("zweites Dossier");
    expect(treiber.auftraege).toHaveLength(1);
    // Der Ausweg bleibt offen: von Hand exportieren und hochladen. Der Link ins Dash steht im Protokoll.
    expect(ladeLaeufe(a.teile, id)[0]!.dashUrl).toBe("https://dash.pricehubble.com/dossier/abc");
    expect((await sendeAlsPruefer(a, id, "hand-upload", mitPdf(PDF))).status).toBe(303);
    expect(zustand(a, id)).toBe("dossier_entwurf");
  });

  it("holt nach einem gescheiterten Export nur das PDF aus dem vorhandenen Dossier (AK54)", async () => {
    const link = "https://dash.pricehubble.com/dossier/abc/overview";
    const treiber = falscherTreiber({ ok: false, grund: "export", detail: "Export gescheitert.", dossierUrl: link }, "echt");
    const a = baueApp({ ordner, treiber, ph: { ziel: "echt" } });
    const { id, cookies } = await bisAnzeigeFertig(a);
    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    const seite = await (await alsPruefer(a, `/pruefer/${id}`)).text();
    expect(seite).toContain(`action="/pruefer/${id}/nur-export"`);
    expect(seite).toContain("Nur das PDF neu holen");

    treiber.setze(undefined);
    const res = await sendeAlsPruefer(a, id, "nur-export", (token) => formular({ _t: token }));
    expect(res.status).toBe(303);
    await lauffertig(a);
    // Der zweite Auftrag trägt den Link des ersten Laufs: Der Treiber öffnet genau dieses Dossier und legt nichts an.
    expect(treiber.auftraege).toHaveLength(2);
    expect(treiber.auftraege[1]!.vorhandenesDossier).toBe(link);
    expect(zustand(a, id)).toBe("dossier_entwurf");
  });

  it("bietet den Nur-Export nicht an, wenn kein Lauf ein Dossier angelegt hat oder der Server woandershin geht (AK54)", async () => {
    const { a, id, cookies, treiber } = await start();
    treiber.setze(ADRESSE_SCHEITERT);
    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(await (await alsPruefer(a, `/pruefer/${id}`)).text()).not.toContain("nur-export");
    expect((await sendeAlsPruefer(a, id, "nur-export", (token) => formular({ _t: token }))).status).toBe(422);
    expect(treiber.auftraege).toHaveLength(1);

    // Ein Lauf am echten Dash hat angelegt, der Server läuft danach wieder gegen die nachgebaute Seite.
    const echt = falscherTreiber({ ok: false, grund: "export", detail: "x", dossierUrl: "https://dash.pricehubble.com/dossier/abc/overview" }, "echt");
    const b = baueApp({ ordner, treiber: echt, ph: { ziel: "echt" } });
    const s = await bisAnzeigeFertig(b);
    await kaufe(b, s.id, s.cookies);
    await lauffertig(b);
    (echt as { ziel: string }).ziel = "nachbau";
    const seite = await (await alsPruefer(b, `/pruefer/${s.id}`)).text();
    expect(seite).not.toContain(`action="/pruefer/${s.id}/nur-export"`);
    expect(seite).toContain("im echten Dash");
    expect((await sendeAlsPruefer(b, s.id, "nur-export", (token) => formular({ _t: token }))).status).toBe(422);
    expect(echt.auftraege).toHaveLength(1);
  });

  it("zeigt dem Verkäufer den Hinweis auf die nachgebaute Seite nach der Herkunft seines Dossiers, nicht nach dem Schalter des Servers (AK55)", async () => {
    const treiber = falscherTreiber(undefined, "echt");
    const a = baueApp({ ordner, treiber, ph: { ziel: "echt" } });
    const { id, cookies } = await bisAnzeigeFertig(a);
    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(zustand(a, id)).toBe("dossier_entwurf");
    // Der Server läuft nach dem echten Lauf wieder gegen die nachgebaute Seite. Dieses Dossier bleibt echt.
    (treiber as { ziel: string }).ziel = "nachbau";
    expect(await (await a.app.request(`/v/${id}/dossier`)).text()).not.toContain("nachgebaute Formularseite");
  });

  it("speichert als Link ins Dash nur eine Webadresse", async () => {
    const { a, id, cookies, treiber } = await start();
    treiber.setze({ ok: false, grund: "export", detail: "x", dossierUrl: "javascript:alert(1)" });
    await kaufe(a, id, cookies);
    await lauffertig(a);
    expect(ladeLaeufe(a.teile, id)[0]!.dashUrl).toBeNull();
    expect(await (await alsPruefer(a, `/pruefer/${id}`)).text()).not.toContain("javascript:");
  });

  it("geht nur mit beiden Schaltern an das echte Dash", () => {
    expect(ladePhKonfig({}, 8810)).toMatchObject({ ziel: "nachbau", basisUrl: "http://127.0.0.1:8810/ph-nachbau", sichtbar: false });
    expect(ladePhKonfig({ PH_ZIEL: "echt" }, 8810).ziel).toBe("nachbau");
    expect(ladePhKonfig({ PH_VERTRAG_GEPRUEFT: "ja" }, 8810).ziel).toBe("nachbau");
    const echt = ladePhKonfig({ PH_ZIEL: "echt", PH_VERTRAG_GEPRUEFT: "ja" }, 8810);
    expect(echt).toMatchObject({ ziel: "echt", basisUrl: "https://dash.pricehubble.com", sichtbar: true });
    expect(echt.profilOrdner.endsWith(".pw-profile")).toBe(true);
  });

  it("bietet die nachgebaute Seite nur an, solange der Lauf nicht an das echte Dash geht", async () => {
    const nachbau = baueApp({ ordner });
    const seite = await nachbau.app.request("/ph-nachbau/dossier/create");
    expect(seite.status).toBe(200);
    expect(await seite.text()).toContain("Das ist nicht PriceHubble");
    const echt = baueApp({ ordner, treiber: falscherTreiber(undefined, "echt"), ph: { ziel: "echt" } });
    expect((await echt.app.request("/ph-nachbau/dossier/create")).status).toBe(404);
  });

  it("warnt vor dem Kauf, wenn der Lauf an das echte Dash geht", async () => {
    const { a, id } = await start();
    expect(await (await a.app.request(`/v/${id}/dossier-angebot`)).text()).not.toContain("Achtung, echter Lauf");
    const echt = baueApp({ ordner, treiber: falscherTreiber(undefined, "echt"), ph: { ziel: "echt" } });
    const s = await bisAnzeigeFertig(echt);
    expect(await (await echt.app.request(`/v/${s.id}/dossier-angebot`)).text()).toContain("Achtung, echter Lauf");
  });
});

describe("Ansicht des Prüfers", () => {
  it("listet bezahlte Hausdossiers und zeigt Eingabe, Herkunft und Protokoll", async () => {
    const { a, id, cookies } = await start();
    expect(await (await alsPruefer(a, "/pruefer")).text()).toContain("Noch kein Hausdossier bezahlt.");
    await kaufe(a, id, cookies);
    await lauffertig(a);

    const liste = await (await alsPruefer(a, "/pruefer")).text();
    expect(liste).toContain(`href="/pruefer/${id}"`);
    expect(liste).toContain("Entwurf, wartet auf Freigabe");

    const seite = await (await alsPruefer(a, `/pruefer/${id}`)).text();
    expect(seite).toContain("Eingabe für PriceHubble");
    expect(seite).toContain("h-annahme");
    expect(seite).toContain("h-anzeige");
    expect(seite).toContain("h-leer");
    expect(seite).toContain("vom Skript exportiert");
    expect(seite).toContain("Lauf 1");
    expect(seite).not.toContain('action="/pruefer/' + id + '/neu-starten"');
  });

  it("liefert Screenshots nur aus dem Protokoll des eigenen Laufs", async () => {
    const treiber = falscherTreiber();
    const a = baueApp({ ordner, treiber });
    const eins = await bisAnzeigeFertig(a);
    const zwei = await bisAnzeigeFertig(a);
    await kaufe(a, eins.id, eins.cookies);
    await lauffertig(a);
    await kaufe(a, zwei.id, zwei.cookies);
    await lauffertig(a);
    const lauf = ladeLaeufe(a.teile, eins.id)[0]!.id;
    const bild = path.join(ordner, "ph-protokolle", eins.id, `lauf-${lauf}`);
    mkdirSync(bild, { recursive: true });
    writeFileSync(path.join(bild, "01-formular_offen.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const gut = await alsPruefer(a, `/pruefer/${eins.id}/lauf/${lauf}/01-formular_offen.png`);
    expect(gut.status).toBe(200);
    expect(gut.headers.get("content-type")).toBe("image/png");
    // Derselbe Lauf unter einem fremden Vorgang, ein Pfad nach oben, eine andere Datei: nichts davon.
    expect((await alsPruefer(a, `/pruefer/${zwei.id}/lauf/${lauf}/01-formular_offen.png`)).status).toBe(404);
    expect((await alsPruefer(a, `/pruefer/${eins.id}/lauf/${lauf}/..%2Fprotokoll.json`)).status).toBe(404);
    expect((await alsPruefer(a, `/pruefer/${eins.id}/lauf/${lauf}/protokoll.json`)).status).toBe(404);
    expect((await alsPruefer(a, `/pruefer/${eins.id}/lauf/${lauf}/02-fehlt.png`)).status).toBe(404);
  });

  it("kennt kein Dossier zu einem Vorgang ohne Kauf", async () => {
    const { a, id } = await start();
    expect((await alsPruefer(a, `/pruefer/${id}`)).status).toBe(404);
    expect((await alsPruefer(a, `/pruefer/${id}/pricehubble.pdf`)).status).toBe(404);
    expect((await alsPruefer(a, "/pruefer/gibtsnicht")).status).toBe(404);
  });
});
