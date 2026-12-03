import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashePasswort } from "../src/konto/passwort.js";
import { listeMails } from "../src/mail/mailer.js";
import { loescheVorgang } from "../src/vorgang/loeschen.js";
import { EINWILLIGUNG_MAKLER, ladeWeitergabe, listeLeads, weitergabeText, widerrufeWeitergabe, willigeEin } from "../src/vorgang/weitergabe.js";
import { baueApp, besuche, bisDossierEntwurf, bisReport, formular, meldeAn, TEST_KOSTEN, TEST_ZUGAENGE } from "./hilfe.js";

const EMAIL = "herr.k@beispiel.example";
const ZWEITER = { login: "zweiter-test", passwort: "nur-im-test-zweiter-4711" };

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-makler-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

type Aufbau = ReturnType<typeof baueApp>;

const zahl = (a: Aufbau, sql: string, ...werte: string[]): number => (a.db.prepare(sql).get(...werte) as { n: number }).n;

/** Die Kennung, unter der der Makler den Lead sieht. Sie ist nicht die Vorgangs-ID des Verkäufers. */
const leadKennung = (a: Aufbau, vorgangId: string): string =>
  (a.db.prepare("SELECT kennung FROM lead WHERE vorgang_id = ?").get(vorgangId) as { kennung: string }).kennung;

/** Legt einen zweiten Makler mit eigenem Zugang an. */
function zweiterMakler(a: Aufbau): void {
  a.db
    .prepare("INSERT INTO makler (kennung, name, firma, login, passwort_hash) VALUES ('zweiter-makler', 'Otto Anders', 'Anders Immobilien', ?, ?)")
    .run(ZWEITER.login, hashePasswort(ZWEITER.passwort, TEST_KOSTEN));
}

/** Der Verkäufer setzt das Häkchen auf seiner Report-Seite und sendet ab. */
async function willigeAufSeiteEin(a: Aufbau, id: string, cookies: string, felder: Record<string, string> = { haken: "ja" }) {
  const { token } = await besuche(a.app, `/v/${id}/report`, cookies);
  return a.app.request(`/v/${id}/weitergabe`, { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, ...felder }) });
}

describe("AK16 freiwillige Einwilligung zur Weitergabe an den Makler", () => {
  it("zeigt die Checkbox nur mit Makler, namentlich, nicht vorangekreuzt und getrennt vom Rest", async () => {
    const a = baueApp({ ordner });
    const mit = await bisReport(a, { makler: "demo-makler" });
    const html = await (await a.app.request(`/v/${mit.id}/report`)).text();
    expect(html).toContain(`action="/v/${mit.id}/weitergabe"`);
    expect(html).toContain("Maria Beispiel");
    expect(html).toContain("Beispiel Immobilien Erfurt");
    expect(html).toContain("freiwillig");
    const haken = /<input[^>]*name="haken"[^>]*>/.exec(html)![0];
    expect(haken).toContain('type="checkbox"');
    expect(haken).not.toContain("checked");
    expect(html).toContain(weitergabeText({ kennung: "demo-makler", name: "Maria Beispiel", firma: "Beispiel Immobilien Erfurt" }));

    const ohne = await bisReport(a);
    const ohneHtml = await (await a.app.request(`/v/${ohne.id}/report`)).text();
    expect(ohneHtml).not.toContain("/weitergabe");
    expect(ladeWeitergabe(a.teile, ohne.id)).toBeNull();
    expect(await willigeEin(a.teile, ohne.id, { haken: true })).toEqual({ ok: false, grund: "kein_makler" });
  });

  it("speichert ohne Häkchen nichts und macht Report und Dossier nicht davon abhängig", async () => {
    const a = baueApp({ ordner });
    const s = await bisDossierEntwurf(a, { makler: "demo-makler" });
    const res = await willigeAufSeiteEin(a, s.id, s.cookies, {});
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("Bitte setzen Sie das Häkchen");
    expect(zahl(a, "SELECT COUNT(*) AS n FROM einwilligung WHERE art = 'makler_weitergabe'")).toBe(0);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM lead")).toBe(0);
    // Der Vorgang ist ohne Einwilligung bis zum Entwurf des Hausdossiers gekommen.
    expect((await a.app.request(`/v/${s.id}/report`)).status).toBe(200);
    expect((await a.app.request(`/v/${s.id}/dossier`)).status).toBe(200);
  });

  it("speichert die Einwilligung mit Wortlaut, Fassung und Zeitpunkt und legt den Lead an", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    const res = await willigeAufSeiteEin(a, s.id, s.cookies, { haken: "ja", name: "Herr K.", telefon: "0361 000000" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/v/${s.id}/report#makler`);

    const e = a.db.prepare("SELECT * FROM einwilligung WHERE vorgang_id = ? AND art = 'makler_weitergabe'").get(s.id) as Record<string, string | null>;
    expect(e.fassung).toBe(EINWILLIGUNG_MAKLER.fassung);
    expect(e.textfassung).toContain("Maria Beispiel");
    expect(e.textfassung).toContain("freiwillig");
    expect(e.erteilt_am).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(e.widerrufen_am).toBeNull();

    const lead = a.db.prepare("SELECT * FROM lead WHERE vorgang_id = ?").get(s.id) as Record<string, string | null>;
    expect(lead).toMatchObject({ makler_kennung: "demo-makler", status: "neu", kontakt_email: EMAIL, kontakt_name: "Herr K.", kontakt_telefon: "0361 000000", widerrufen_am: null });

    // Bestätigung per Mail, mit dem Weg zum Widerruf.
    const mail = listeMails(a.db).find((m) => m.art === "weitergabe")!;
    expect(mail.empfaenger).toBe(EMAIL);
    expect(mail.text).toContain("Maria Beispiel");
    expect(mail.text).toMatch(/\/weitergabe-widerrufen\/[A-Za-z0-9_-]{22}\/[0-9a-f]{64}/);

    const seite = await (await a.app.request(`/v/${s.id}/report`)).text();
    expect(seite).toContain("Sie haben eingewilligt");
    expect(seite).toContain(`action="/v/${s.id}/weitergabe-widerrufen"`);
    // Zweimal einwilligen legt nichts doppelt an.
    expect(await willigeEin(a.teile, s.id, { haken: true })).toEqual({ ok: false, grund: "schon" });
    expect(zahl(a, "SELECT COUNT(*) AS n FROM lead")).toBe(1);
  });

  it("verlangt das Formular-Token, eine bestätigte E-Mail und eine brauchbare Telefonnummer", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    const ohneToken = await a.app.request(`/v/${s.id}/weitergabe`, { method: "POST", headers: { cookie: s.cookies }, body: formular({ haken: "ja" }) });
    expect(ohneToken.status).toBe(403);
    expect(await willigeEin(a.teile, s.id, { haken: true, telefon: "<script>" })).toEqual({ ok: false, grund: "telefon" });
    a.db.prepare("DELETE FROM kontakt WHERE vorgang_id = ?").run(s.id);
    expect(await willigeEin(a.teile, s.id, { haken: true })).toEqual({ ok: false, grund: "kein_kontakt" });
    expect(zahl(a, "SELECT COUNT(*) AS n FROM lead")).toBe(0);
  });
});

describe("AK17 Makler-Dashboard", () => {
  it("zeigt dem Makler seine Leads mit Objekt, Score, Stufe, Kontakt, Einwilligung, Status und Notiz", async () => {
    const a = baueApp({ ordner });
    const s = await bisDossierEntwurf(a, { makler: "demo-makler" });
    const makler = await meldeAn(a.app, "makler");
    const leer = await (await a.app.request("/makler", { headers: { cookie: makler } })).text();
    expect(leer).toContain("Noch kein Kontakt");
    expect(leer).toContain("?m=demo-makler");
    // Ohne Einwilligung sieht der Makler nichts von diesem Vorgang, auch nicht das Objekt.
    expect(leer).not.toContain("Freistehendes Einfamilienhaus");
    expect(leer).not.toContain(EMAIL);

    expect(await willigeEin(a.teile, s.id, { haken: true, name: "Herr K.", telefon: "0361 000000" })).toEqual({ ok: true });
    const html = await (await a.app.request("/makler", { headers: { cookie: makler } })).text();
    expect(html).toContain("Angemeldet als");
    expect(html).toContain("Maria Beispiel");
    expect(html).toContain("Freistehendes Einfamilienhaus mit Blick auf die Stadt");
    expect(html).toContain("99089 Erfurt");
    expect(html).toContain("48 von 100");
    expect(html).toContain("Hausdossier bestellt");
    expect(html).toContain(EMAIL);
    expect(html).toContain("Herr K.");
    expect(html).toContain("0361 000000");
    expect(html).toContain("Einwilligung vom");
    expect(html).toContain("Ich bin einverstanden");
    expect(html).toContain(`action="/makler/lead/${leadKennung(a, s.id)}"`);
    // Die Vorgangs-ID ist der Schlüssel des Verkäufers zu seinen Seiten. Der Makler bekommt sie nie zu sehen:
    // Sonst könnte er Report und Dossier öffnen und die Einwilligung nach einem Widerruf selbst wieder setzen.
    expect(html).not.toContain(s.id);
    expect(leadKennung(a, s.id)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const status of ["neu", "kontaktiert", "Termin", "kein Interesse"]) expect(html).toContain(status);
  });

  it("speichert Status und Notiz und lehnt unbekannte Werte ab", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    await willigeEin(a.teile, s.id, { haken: true });
    const makler = await meldeAn(a.app, "makler");
    const sende = async (felder: Record<string, string>) => {
      const { token } = await besuche(a.app, "/makler", makler);
      return a.app.request(`/makler/lead/${leadKennung(a, s.id)}`, { method: "POST", headers: { cookie: makler }, body: formular({ _t: token, ...felder }) });
    };
    expect((await sende({ status: "termin", notiz: "Besichtigung am Freitag um 10 Uhr." })).status).toBe(303);
    expect(listeLeads(a.teile, "demo-makler")[0]).toMatchObject({ status: "termin", notiz: "Besichtigung am Freitag um 10 Uhr.", stufe: "Report" });
    const html = await (await a.app.request("/makler", { headers: { cookie: makler } })).text();
    expect(html).toContain("Besichtigung am Freitag um 10 Uhr.");
    expect((await sende({ status: "verkauft", notiz: "x" })).status).toBe(422);
    expect(listeLeads(a.teile, "demo-makler")[0]!.status).toBe("termin");
    const ohneToken = await a.app.request(`/makler/lead/${leadKennung(a, s.id)}`, { method: "POST", headers: { cookie: makler }, body: formular({ status: "neu" }) });
    expect(ohneToken.status).toBe(403);
    // Mit der Vorgangs-ID statt der Lead-Kennung findet der Makler nichts.
    expect((await sende({ status: "neu", notiz: "" })).status).toBe(303);
    const { token } = await besuche(a.app, "/makler", makler);
    const mitVorgang = await a.app.request(`/makler/lead/${s.id}`, { method: "POST", headers: { cookie: makler }, body: formular({ _t: token, status: "termin", notiz: "x" }) });
    expect(mitVorgang.status).toBe(404);
  });

  it("zeigt einem Makler nie fremde Kontakte und lässt ihn fremde Leads nicht ändern", async () => {
    const a = baueApp({ ordner });
    zweiterMakler(a);
    const eigener = await bisReport(a, { makler: "demo-makler", email: "eigener@beispiel.example" });
    const fremder = await bisReport(a, { makler: "zweiter-makler", email: "fremder@beispiel.example" });
    expect(await willigeEin(a.teile, eigener.id, { haken: true, name: "Herr K." })).toEqual({ ok: true });
    expect(await willigeEin(a.teile, fremder.id, { haken: true, name: "Frau F.", telefon: "030 111111" })).toEqual({ ok: true });

    const maria = await meldeAn(a.app, "makler");
    const otto = await meldeAn(a.app, "makler", { makler: ZWEITER, pruefer: null });
    const beiMaria = await (await a.app.request("/makler", { headers: { cookie: maria } })).text();
    expect(beiMaria).toContain("eigener@beispiel.example");
    expect(beiMaria).not.toContain("fremder@beispiel.example");
    expect(beiMaria).not.toContain("Frau F.");
    expect(beiMaria).not.toContain("030 111111");
    expect(beiMaria).not.toContain(fremder.id);
    const beiOtto = await (await a.app.request("/makler", { headers: { cookie: otto } })).text();
    expect(beiOtto).toContain("fremder@beispiel.example");
    expect(beiOtto).not.toContain("eigener@beispiel.example");
    expect(listeLeads(a.teile, "demo-makler").map((l) => l.vorgangId)).toEqual([eigener.id]);
    expect(listeLeads(a.teile, "zweiter-makler").map((l) => l.vorgangId)).toEqual([fremder.id]);

    // Maria versucht, Ottos Lead zu ändern: Für sie gibt es ihn nicht.
    const { token } = await besuche(a.app, "/makler", maria);
    const res = await a.app.request(`/makler/lead/${leadKennung(a, fremder.id)}`, { method: "POST", headers: { cookie: maria }, body: formular({ _t: token, status: "kein_interesse", notiz: "geklaut" }) });
    expect(res.status).toBe(404);
    expect(listeLeads(a.teile, "zweiter-makler")[0]).toMatchObject({ status: "neu", notiz: "" });
    // Und der Prüfer-Zugang öffnet das Dashboard gar nicht.
    const pruefer = await meldeAn(a.app, "pruefer");
    expect((await a.app.request("/makler", { headers: { cookie: pruefer } })).status).toBe(403);
    expect(TEST_ZUGAENGE.makler).not.toBeNull();
  });
});

describe("AK18 Widerruf", () => {
  it("entfernt den Kontakt aus dem Dashboard, löscht die Kontaktdaten und behält den Nachweis", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    await willigeEin(a.teile, s.id, { haken: true, name: "Herr K.", telefon: "0361 000000" });
    const makler = await meldeAn(a.app, "makler");
    const { token: mt } = await besuche(a.app, "/makler", makler);
    const kennung = leadKennung(a, s.id);
    await a.app.request(`/makler/lead/${kennung}`, { method: "POST", headers: { cookie: makler }, body: formular({ _t: mt, status: "kontaktiert", notiz: "Herr K. ruft zurück." }) });

    // Widerruf über den Knopf auf der Seite des Verkäufers.
    const { token } = await besuche(a.app, `/v/${s.id}/report`, s.cookies);
    const res = await a.app.request(`/v/${s.id}/weitergabe-widerrufen`, { method: "POST", headers: { cookie: s.cookies }, body: formular({ _t: token }) });
    expect(res.status).toBe(303);

    const html = await (await a.app.request("/makler", { headers: { cookie: makler } })).text();
    expect(html).toContain("Noch kein Kontakt");
    expect(html).not.toContain(EMAIL);
    expect(html).not.toContain("Herr K.");
    expect(listeLeads(a.teile, "demo-makler")).toEqual([]);
    const lead = a.db.prepare("SELECT * FROM lead WHERE vorgang_id = ?").get(s.id) as Record<string, string | null>;
    expect(lead).toMatchObject({ kontakt_email: null, kontakt_name: null, kontakt_telefon: null, notiz: "" });
    expect(lead.widerrufen_am).toMatch(/^\d{4}-\d\d-\d\dT/);
    // Der Makler kann den widerrufenen Lead auch nicht mehr ändern.
    const { token: mt2 } = await besuche(a.app, "/makler", makler);
    expect((await a.app.request(`/makler/lead/${kennung}`, { method: "POST", headers: { cookie: makler }, body: formular({ _t: mt2, status: "termin", notiz: "trotzdem" }) })).status).toBe(404);

    const e = a.db.prepare("SELECT * FROM einwilligung WHERE vorgang_id = ? AND art = 'makler_weitergabe'").get(s.id) as Record<string, string | null>;
    expect(e.textfassung).toContain("Maria Beispiel");
    expect(e.erteilt_am).toMatch(/^\d{4}/);
    expect(e.widerrufen_am).toMatch(/^\d{4}/);
    // Der Report hängt nicht an der Einwilligung, und die Mail-Einwilligung bleibt unberührt.
    expect((await a.app.request(`/v/${s.id}/report`)).status).toBe(200);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM kontakt WHERE vorgang_id = ?", s.id)).toBe(1);
    expect(widerrufeWeitergabe(a.teile, s.id)).toBe(false);
  });

  it("widerruft auch über den Link aus der Mail, aber nur mit gültiger Signatur", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    await willigeEin(a.teile, s.id, { haken: true });
    const link = /\/weitergabe-widerrufen\/[A-Za-z0-9_-]{22}\/[0-9a-f]{64}/.exec(listeMails(a.db).find((m) => m.art === "weitergabe")!.text)![0];
    expect((await a.app.request(link.slice(0, -1) + (link.endsWith("0") ? "1" : "0"))).status).toBe(404);
    // Der Aufruf des Links allein widerruft noch nichts: Erst der Knopf auf der Seite.
    const seite = await besuche(a.app, link);
    expect(seite.res.status).toBe(200);
    expect(listeLeads(a.teile, "demo-makler")).toHaveLength(1);
    const res = await a.app.request(link, { method: "POST", headers: { cookie: seite.cookies }, body: formular({ _t: seite.token }) });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Ihr Kontakt wird nicht mehr weitergegeben");
    expect(listeLeads(a.teile, "demo-makler")).toEqual([]);
  });

  it("lässt nach einem Widerruf eine neue Einwilligung zu: neuer Nachweis, Lead wieder da", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    await willigeEin(a.teile, s.id, { haken: true });
    expect(widerrufeWeitergabe(a.teile, s.id)).toBe(true);
    expect(await willigeEin(a.teile, s.id, { haken: true, name: "Herr K." })).toEqual({ ok: true });
    expect(zahl(a, "SELECT COUNT(*) AS n FROM einwilligung WHERE art = 'makler_weitergabe'")).toBe(2);
    expect(listeLeads(a.teile, "demo-makler")).toMatchObject([{ status: "neu", kontaktName: "Herr K.", kontaktEmail: EMAIL }]);
    // Die neue Einwilligung bekommt eine neue Kennung: Alte Formulare des Maklers passen nicht mehr.
    expect(a.db.prepare("SELECT COUNT(DISTINCT kennung) AS n FROM lead").get()).toEqual({ n: 1 });
  });

  it("nimmt den Lead mit, wenn der Vorgang gelöscht wird", async () => {
    const a = baueApp({ ordner });
    const s = await bisReport(a, { makler: "demo-makler" });
    await willigeEin(a.teile, s.id, { haken: true });
    loescheVorgang(a.db, ordner, s.id);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM lead")).toBe(0);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM einwilligung")).toBe(0);
  });
});
