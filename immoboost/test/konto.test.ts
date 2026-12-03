import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ladeDemoZugaenge } from "../src/config.js";
import { oeffneDb, saeeDemoDaten } from "../src/db.js";
import { ANMELDE_COOKIE, leseSitzung, pruefeAnmeldung, schreibeSitzung } from "../src/konto/anmeldung.js";
import { hashePasswort, pruefePasswort } from "../src/konto/passwort.js";
import { Mengenbegrenzer } from "../src/sitzung.js";
import { baueApp, besuche, formular, meldeAn, TEST_KOSTEN, TEST_ZUGAENGE } from "./hilfe.js";

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-konto-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

type Aufbau = ReturnType<typeof baueApp>;

/** Sendet das Anmeldeformular, wie es der Browser täte. */
async function sendeAnmeldung(a: Aufbau, login: string, passwort: string, weiter?: string) {
  const { cookies, token } = await besuche(a.app, weiter ? `/anmelden?weiter=${encodeURIComponent(weiter)}` : "/anmelden");
  const felder: Record<string, string> = { _t: token, login, passwort };
  if (weiter) felder.weiter = weiter;
  const res = await a.app.request("/anmelden", { method: "POST", headers: { cookie: cookies }, body: formular(felder) });
  return { res, cookies };
}

describe("Passwort-Hash", () => {
  it("speichert scrypt mit eigenem Salz und prüft richtig", () => {
    const eins = hashePasswort("ein-langes-testpasswort", TEST_KOSTEN);
    const zwei = hashePasswort("ein-langes-testpasswort", TEST_KOSTEN);
    expect(eins).toMatch(/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(eins).not.toBe(zwei);
    expect(eins).not.toContain("testpasswort");
    expect(pruefePasswort("ein-langes-testpasswort", eins)).toBe(true);
    expect(pruefePasswort("ein-langes-testpasswort", zwei)).toBe(true);
    expect(pruefePasswort("ein-langes-testpasswor", eins)).toBe(false);
    expect(pruefePasswort("", eins)).toBe(false);
  });

  it("lehnt kaputte und überteuerte Hashes ab, statt zu werfen", () => {
    expect(pruefePasswort("x", "")).toBe(false);
    expect(pruefePasswort("x", "klartext")).toBe(false);
    expect(pruefePasswort("x", "scrypt$1024$8$1$AAAA")).toBe(false);
    expect(pruefePasswort("x", "scrypt$1000$8$1$AAAA$AAAA")).toBe(false);
    // Ein Hash mit absurden Kosten darf den Server nicht lahmlegen.
    expect(pruefePasswort("x", "scrypt$1073741824$8$1$AAAA$AAAA")).toBe(false);
  });

  it("nimmt für den Betrieb die empfohlenen Kosten", () => {
    expect(hashePasswort("ein-langes-testpasswort")).toMatch(/^scrypt\$131072\$8\$1\$/);
  });
});

describe("Demo-Zugänge aus der Umgebung", () => {
  it("liest Login und Passwort und verwirft zu kurze Passwörter", () => {
    const z = ladeDemoZugaenge({
      DEMO_MAKLER_LOGIN: "maria",
      DEMO_MAKLER_PASSWORT: "ein-langes-testpasswort",
      DEMO_PRUEFER_LOGIN: "pruefer",
      DEMO_PRUEFER_PASSWORT: "kurz",
    });
    expect(z.makler).toEqual({ login: "maria", passwort: "ein-langes-testpasswort" });
    expect(z.pruefer).toBeNull();
    expect(z.hinweise).toEqual(["DEMO_PRUEFER_PASSWORT ist zu kurz (mindestens 10 Zeichen)."]);
  });

  it("legt ohne Angaben kein Konto an und verlangt verschiedene Logins", () => {
    expect(ladeDemoZugaenge({})).toEqual({ makler: null, pruefer: null, hinweise: [] });
    const gleich = ladeDemoZugaenge({
      DEMO_MAKLER_LOGIN: "demo",
      DEMO_MAKLER_PASSWORT: "ein-langes-testpasswort",
      DEMO_PRUEFER_LOGIN: "demo",
      DEMO_PRUEFER_PASSWORT: "noch-ein-testpasswort",
    });
    expect(gleich.makler).not.toBeNull();
    expect(gleich.pruefer).toBeNull();
    expect(gleich.hinweise[0]).toContain("verschieden");
  });

  it("schreibt nur den Hash in die Datenbank und folgt der Umgebung", () => {
    const db = oeffneDb(":memory:");
    saeeDemoDaten(db, TEST_ZUGAENGE, TEST_KOSTEN);
    const alles = JSON.stringify([db.prepare("SELECT * FROM makler").all(), db.prepare("SELECT * FROM pruefer").all()]);
    expect(alles).not.toContain(TEST_ZUGAENGE.makler!.passwort);
    expect(alles).not.toContain(TEST_ZUGAENGE.pruefer!.passwort);
    expect(pruefeAnmeldung(db, TEST_ZUGAENGE.makler!.login, TEST_ZUGAENGE.makler!.passwort)).toMatchObject({ rolle: "makler", kennung: "demo-makler" });
    expect(pruefeAnmeldung(db, TEST_ZUGAENGE.pruefer!.login, TEST_ZUGAENGE.pruefer!.passwort)).toMatchObject({ rolle: "pruefer" });

    // Neues Passwort in der Umgebung: Das alte gilt nicht mehr.
    saeeDemoDaten(db, { ...TEST_ZUGAENGE, makler: { login: "maria", passwort: "ein-ganz-neues-passwort" } }, TEST_KOSTEN);
    expect(pruefeAnmeldung(db, TEST_ZUGAENGE.makler!.login, TEST_ZUGAENGE.makler!.passwort)).toBeNull();
    expect(pruefeAnmeldung(db, "maria", "ein-ganz-neues-passwort")).toMatchObject({ rolle: "makler" });

    // Zugang aus der Umgebung entfernt: Das Konto ist gesperrt, der Makler bleibt für seine Links bestehen.
    saeeDemoDaten(db, { makler: null, pruefer: null }, TEST_KOSTEN);
    expect(pruefeAnmeldung(db, "maria", "ein-ganz-neues-passwort")).toBeNull();
    expect(pruefeAnmeldung(db, TEST_ZUGAENGE.pruefer!.login, TEST_ZUGAENGE.pruefer!.passwort)).toBeNull();
    expect(db.prepare("SELECT COUNT(*) AS n FROM makler WHERE kennung = 'demo-makler'").get()).toEqual({ n: 1 });
  });
});

describe("Sitzungs-Cookie", () => {
  const geheimnis = "a".repeat(64);
  const konto = { rolle: "pruefer" as const, kennung: "demo-pruefer", name: "Test", stempel: "abc123" };

  it("gilt nur mit richtiger Signatur, vor dem Ablauf und für dasselbe Passwort", () => {
    const wert = schreibeSitzung(geheimnis, konto, 1_000);
    expect(leseSitzung(geheimnis, wert, 2_000)).toEqual({ rolle: "pruefer", kennung: "demo-pruefer", stempel: "abc123" });
    expect(leseSitzung("b".repeat(64), wert, 2_000)).toBeNull();
    expect(leseSitzung(geheimnis, wert, 1_000 + 9 * 60 * 60 * 1000)).toBeNull();
    expect(leseSitzung(geheimnis, undefined, 2_000)).toBeNull();
    expect(leseSitzung(geheimnis, "x.y", 2_000)).toBeNull();
  });

  it("lässt sich nicht auf eine andere Rolle umschreiben", () => {
    const wert = schreibeSitzung(geheimnis, konto, 1_000);
    const [, signatur] = wert.split(".");
    const gefaelscht = Buffer.from(JSON.stringify({ r: "makler", k: "demo-makler", e: 9_999_999_999_999, p: "abc123" })).toString("base64url");
    expect(leseSitzung(geheimnis, `${gefaelscht}.${signatur}`, 2_000)).toBeNull();
  });
});

describe("Anmeldung über die Seite", () => {
  it("schickt Unangemeldete von jeder Prüfer- und Makler-Seite zur Anmeldung", async () => {
    const a = baueApp({ ordner });
    const id = "AAAAAAAAAAAAAAAAAAAAAA";
    const lesend = ["/pruefer", `/pruefer/${id}`, `/pruefer/${id}/pricehubble.pdf`, `/pruefer/${id}/hausdossier.pdf`, `/pruefer/${id}/lauf/1/01-formular_offen.png`, "/makler"];
    for (const pfad of lesend) {
      const res = await a.app.request(pfad);
      expect([pfad, res.status]).toEqual([pfad, 303]);
      expect(res.headers.get("location")).toBe(`/anmelden?weiter=${encodeURIComponent(pfad)}`);
    }
    const schreibend = [`/pruefer/${id}/hand-upload`, `/pruefer/${id}/neu-starten`, `/pruefer/${id}/freigeben`, `/pruefer/${id}/marktwert`, `/pruefer/${id}/zurueckweisen`, `/pruefer/${id}/senden`, `/makler/lead/${id}`];
    for (const pfad of schreibend) {
      const res = await a.app.request(pfad, { method: "POST", body: formular({}) });
      expect([pfad, res.status]).toEqual([pfad, 303]);
      expect(res.headers.get("location")).toBe("/anmelden");
    }
  });

  it("meldet den Prüfer an: Cookie HttpOnly und SameSite=Lax, danach ist /pruefer offen", async () => {
    const a = baueApp({ ordner });
    const { res, cookies } = await sendeAnmeldung(a, TEST_ZUGAENGE.pruefer!.login, TEST_ZUGAENGE.pruefer!.passwort);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/pruefer");
    const gesetzt = res.headers.getSetCookie().find((c) => c.startsWith(`${ANMELDE_COOKIE}=`))!;
    expect(gesetzt).toContain("HttpOnly");
    expect(gesetzt).toContain("SameSite=Lax");
    expect(gesetzt).toContain("Path=/");
    expect(gesetzt).not.toContain(TEST_ZUGAENGE.pruefer!.passwort);
    // Die Sitzung des Formular-Tokens wechselt mit der Anmeldung.
    expect(res.headers.getSetCookie().some((c) => c.startsWith("ib_s="))).toBe(true);

    const angemeldet = [cookies, ...res.headers.getSetCookie().map((c) => c.split(";")[0]!)].join("; ");
    const seite = await a.app.request("/pruefer", { headers: { cookie: angemeldet } });
    expect(seite.status).toBe(200);
    expect(await seite.text()).toContain("Angemeldet als");
  });

  it("führt nach der Anmeldung zur gewünschten Seite, aber nie nach außen", async () => {
    const a = baueApp({ ordner });
    const p = TEST_ZUGAENGE.pruefer!;
    expect((await sendeAnmeldung(a, p.login, p.passwort, "/pruefer/AAAAAAAAAAAAAAAAAAAAAA")).res.headers.get("location")).toBe("/pruefer/AAAAAAAAAAAAAAAAAAAAAA");
    for (const boese of ["https://boese.example/", "//boese.example", "/\\boese.example", "/makler", "/v/x"]) {
      const b = baueApp({ ordner });
      expect((await sendeAnmeldung(b, p.login, p.passwort, boese)).res.headers.get("location")).toBe("/pruefer");
    }
  });

  it("verrät bei falschen Angaben nicht, ob es das Konto gibt, und meldet nicht an", async () => {
    const a = baueApp({ ordner });
    const falsch = await sendeAnmeldung(a, TEST_ZUGAENGE.pruefer!.login, "falsches-passwort-123");
    const unbekannt = await sendeAnmeldung(a, "gibt-es-nicht", "falsches-passwort-123");
    expect(falsch.res.status).toBe(401);
    expect(unbekannt.res.status).toBe(401);
    const text = await falsch.res.text();
    expect(text).toContain("Login oder Passwort stimmen nicht.");
    expect(await unbekannt.res.text()).toContain("Login oder Passwort stimmen nicht.");
    expect(text).not.toContain("falsches-passwort-123");
    expect(falsch.res.headers.getSetCookie().some((c) => c.startsWith(`${ANMELDE_COOKIE}=`))).toBe(false);
    expect(a.ereignisse.filter((e) => e.ereignis === "anmeldung").map((e) => e.daten)).toEqual([{ ok: false }, { ok: false }]);
    expect(JSON.stringify(a.ereignisse)).not.toContain("falsches-passwort-123");
  });

  it("verlangt das Formular-Token", async () => {
    const a = baueApp({ ordner });
    const p = TEST_ZUGAENGE.pruefer!;
    const res = await a.app.request("/anmelden", { method: "POST", body: formular({ login: p.login, passwort: p.passwort }) });
    expect(res.status).toBe(403);
  });

  it("bremst nach fünf Fehlversuchen je Login", async () => {
    const a = baueApp({ ordner, anmeldeBegrenzer: new Mengenbegrenzer(5, 15 * 60 * 1000) });
    const p = TEST_ZUGAENGE.pruefer!;
    for (let i = 0; i < 5; i++) expect((await sendeAnmeldung(a, p.login, "falsches-passwort-123")).res.status).toBe(401);
    const gebremst = await sendeAnmeldung(a, p.login, p.passwort);
    expect(gebremst.res.status).toBe(429);
    expect(await gebremst.res.text()).toContain("Zu viele Versuche");
    // Ein anderes Login ist davon nicht betroffen.
    expect((await sendeAnmeldung(a, TEST_ZUGAENGE.makler!.login, TEST_ZUGAENGE.makler!.passwort)).res.status).toBe(303);
  });

  it("zählt nur Fehlversuche: Wer sich richtig anmeldet, wird nie gebremst", async () => {
    const a = baueApp({ ordner, anmeldeBegrenzer: new Mengenbegrenzer(5, 15 * 60 * 1000) });
    const p = TEST_ZUGAENGE.pruefer!;
    for (let i = 0; i < 4; i++) expect((await sendeAnmeldung(a, p.login, "falsches-passwort-123")).res.status).toBe(401);
    // Zehn richtige Anmeldungen hintereinander, wie beim Proben einer Vorführung.
    for (let i = 0; i < 10; i++) expect((await sendeAnmeldung(a, p.login, p.passwort)).res.status).toBe(303);
    // Die vier Fehlversuche von vorhin zählen weiter: Der fünfte sperrt.
    expect((await sendeAnmeldung(a, p.login, "falsches-passwort-123")).res.status).toBe(401);
    expect((await sendeAnmeldung(a, p.login, p.passwort)).res.status).toBe(429);
  });

  it("trennt die Rollen: Makler kommt nicht in die Prüfer-Ansicht und umgekehrt", async () => {
    const a = baueApp({ ordner });
    const makler = await meldeAn(a.app, "makler");
    const pruefer = await meldeAn(a.app, "pruefer");
    expect((await a.app.request("/makler", { headers: { cookie: makler } })).status).toBe(200);
    expect((await a.app.request("/pruefer", { headers: { cookie: pruefer } })).status).toBe(200);
    const fremd = await a.app.request("/pruefer", { headers: { cookie: makler } });
    expect(fremd.status).toBe(403);
    expect(await fremd.text()).toContain("Kein Zugriff");
    expect((await a.app.request("/makler", { headers: { cookie: pruefer } })).status).toBe(403);
    expect((await a.app.request("/pruefer/AAAAAAAAAAAAAAAAAAAAAA/freigeben", { method: "POST", headers: { cookie: makler }, body: formular({}) })).status).toBe(403);
  });

  it("meldet ab und sperrt danach wieder", async () => {
    const a = baueApp({ ordner });
    const cookies = await meldeAn(a.app, "pruefer");
    const { token } = await besuche(a.app, "/pruefer", cookies);
    const ohneToken = await a.app.request("/anmelden/ende", { method: "POST", headers: { cookie: cookies }, body: formular({}) });
    expect(ohneToken.status).toBe(403);
    const res = await a.app.request("/anmelden/ende", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token }) });
    expect(res.status).toBe(303);
    const geloescht = res.headers.getSetCookie().find((c) => c.startsWith(`${ANMELDE_COOKIE}=`))!;
    expect(geloescht).toMatch(/Max-Age=0/);
  });

  it("macht alte Sitzungen ungültig, wenn sich das Passwort ändert oder das Konto gesperrt wird", async () => {
    const a = baueApp({ ordner });
    const cookies = await meldeAn(a.app, "pruefer");
    expect((await a.app.request("/pruefer", { headers: { cookie: cookies } })).status).toBe(200);
    saeeDemoDaten(a.db, { ...TEST_ZUGAENGE, pruefer: { login: TEST_ZUGAENGE.pruefer!.login, passwort: "ein-ganz-neues-passwort" } }, TEST_KOSTEN);
    expect((await a.app.request("/pruefer", { headers: { cookie: cookies } })).status).toBe(303);
  });

  it("sagt auf der Anmeldeseite, wenn kein Zugang eingerichtet ist", async () => {
    const a = baueApp({ ordner, zugaenge: { makler: null, pruefer: null } });
    const html = await (await a.app.request("/anmelden")).text();
    expect(html).toContain("Es ist noch kein Zugang eingerichtet");
    expect(html).toContain("DEMO_PRUEFER_PASSWORT");
  });
});
