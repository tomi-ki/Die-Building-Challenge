import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AbrufErgebnis, AbrufOptionen, AnzeigenAbrufer } from "../src/anzeige/abruf.js";
import { leseAnzeigenSeite } from "../src/anzeige/kleinanzeigen.js";
import type { AnzeigenPruefer, AnzeigenSchreiber, KiLauf, KiOptionen, PruefErgebnis, SchreibErgebnis } from "../src/ki/pruefer.js";
import type { KiBewertung } from "../src/ki/schema.js";
import type { KiTeilstand } from "../src/ki/teilstand.js";
import type { PhAuftrag, PhErgebnis, PhSchritt, PhTreiber } from "../src/ph/treiber.js";
import { raeumeHaengendeChecksAuf } from "../src/vorgang/check.js";
import { kaufeDossier, starteLauf } from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { ladeLauf } from "../src/vorgang/lauf.js";
import { gemesseneDauerMs } from "../src/vorgang/stand.js";
import { nachgebauteSeite } from "./anzeigenseite.js";
import { baueApp, besuche, bisReport, DEMO, demo, demoAntwort, demoNachher, demoNeueAnzeige, falscherTreiber, festerPruefer, formular, ohneKiBilder, type BauOptionen } from "./hilfe.js";

// Fortschritt, Fehler am Schritt und Abbruch gegen die App (AK25 bis AK30, ADR 0009).
// Die App antwortet hier wie im Betrieb sofort, der Lauf arbeitet im Hintergrund weiter.

const LINK = "https://www.kleinanzeigen.de/s-anzeige/helles-reihenhaus/1234567890-208-3744";

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-lauf-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

type Aufbau = ReturnType<typeof baueApp>;
const baue = (o: Partial<BauOptionen> = {}): Aufbau => baueApp({ ordner, laeufeAbwarten: false, ...o });

const lauf = (n: number, stopReason = "end_turn"): KiLauf => ({
  modell: "claude-opus-5-5",
  verbrauch: { eingabeTokens: 900 * n, ausgabeTokens: 120 * n, cacheLeseTokens: 0, cacheSchreibTokens: 0 },
  kostenUsd: 0.006 * n,
  dauerMs: 40,
  stopReason,
});

/**
 * Ein Tor: Wer hindurch will, wartet, bis der Test es öffnet oder der Lauf abgebrochen wird.
 * So hält ein Test den Lauf an einer bekannten Stelle an und sieht sich den Stand an.
 */
function tor() {
  let oeffne = (): void => {};
  let melde = (): void => {};
  const offen = new Promise<void>((f) => (oeffne = f));
  const erreicht = new Promise<void>((f) => (melde = f));
  let signal: AbortSignal | undefined;
  return {
    oeffne,
    /** Erfüllt sich, sobald der Lauf am Tor steht. */
    erreicht,
    signal: (): AbortSignal | undefined => signal,
    async durch(s?: AbortSignal): Promise<"weiter" | "abbruch"> {
      signal = s;
      melde();
      if (s?.aborted) return "abbruch";
      const abbruch = new Promise<"abbruch">((f) => s?.addEventListener("abort", () => f("abbruch"), { once: true }));
      return Promise.race([offen.then(() => "weiter" as const), abbruch]);
    },
  };
}

/** Prüfer, der am Tor wartet und dem Test die Meldungen des Teilstands in die Hand gibt. */
function wartenderPruefer(antwort: KiBewertung = demoAntwort, nachher: KiBewertung = demoNachher) {
  const t = tor();
  let melde: KiOptionen["melde"];
  let aufrufe = 0;
  const pruefer: AnzeigenPruefer = {
    name: "claude",
    async pruefe(e, o): Promise<PruefErgebnis> {
      aufrufe++;
      melde = o?.melde;
      if ((await t.durch(o?.signal)) === "abbruch") return { ok: false, grund: "abgebrochen", detail: "abgebrochen", lauf: lauf(1, "abgebrochen") };
      return { ok: true, bewertung: e.zweck === "nachher_check" ? nachher : antwort, lauf: lauf(3) };
    },
  };
  return { ...t, pruefer, teil: (k: KiTeilstand): void => melde?.(k), aufrufe: (): number => aufrufe };
}

async function sendeCheck(a: Aufbau, felder: Record<string, string>, bilder: { name: string; daten: Buffer; typ: string }[] = []) {
  const { cookies, token } = await besuche(a.app);
  const res = await a.app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, ...felder }, bilder) });
  const ziel = res.headers.get("location") ?? "";
  return { res, cookies, token, ziel, id: ziel.slice(3) };
}

const seite = async (a: Aufbau, pfad: string, cookies?: string): Promise<string> => (await besuche(a.app, pfad, cookies)).html;
const zahl = (a: Aufbau, sql: string, ...werte: string[]): number => (a.db.prepare(sql).get(...werte) as { n: number }).n;
const zustand = (a: Aufbau, id: string): string | undefined => (a.db.prepare("SELECT zustand FROM vorgang WHERE id = ?").get(id) as { zustand: string } | undefined)?.zustand;
/** Die Schritte der Anzeige als Liste "Schlüssel:Status". */
const schritte = (html: string): string[] => [...html.matchAll(/class="lauf-schritt ist-([a-z]+)" data-schritt="([a-z_]+)"/g)].map((m) => `${m[2]}:${m[1]}`);
const balken = (html: string): number => Number(/<progress class="lauf-balken[^"]*" max="100" value="(\d+)"/.exec(html)![1]);
const sende = (a: Aufbau, pfad: string, cookies: string, token: string) =>
  a.app.request(pfad, { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token }) });

describe("AK25 Schrittfolge beim Gratis-Check", () => {
  it("antwortet sofort und zeigt die Schritte: fertige abgehakt, der laufende hervorgehoben, kommende offen", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { res, id, cookies } = await sendeCheck(a, { link: "", text: demo.text });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/^\/v\/[A-Za-z0-9_-]{22}$/);
    await p.erreicht;
    // Die KI hat noch nicht geantwortet: Es gibt keinen Score, der Vorgang steht auf "eingegeben".
    expect(zustand(a, id)).toBe("eingegeben");
    const html = await seite(a, `/v/${id}`, cookies);
    expect(schritte(html)).toEqual(["eingabe:fertig", "bewerten:laeuft", "belege:offen", "punktzahl:offen"]);
    expect(html).toContain("Ihre Anzeige wird geprüft");
    expect(html).toContain('data-status="laeuft"');
    expect(html).toContain("Text und Fotos übernehmen");
    // Die KI hat noch nichts geschrieben: Dann steht dort, was sie tut, und noch kein Bereich.
    expect(html).toContain("Die KI liest Ihren Text und sieht sich die Fotos an.");
    expect(html).not.toContain("Bereich 1 von 8");
    expect(html).toContain(`action="/v/${id}/abbrechen"`);

    p.oeffne();
    await a.ruhe();
    expect(zustand(a, id)).toBe("geprueft");
    const ergebnis = await seite(a, `/v/${id}`, cookies);
    expect(ergebnis).toContain("von 100");
    expect(ergebnis).not.toContain("data-lauf");
    expect(ladeLauf(a.db, id, "check")).toMatchObject({ status: "fertig" });
    expect(ladeLauf(a.db, id, "check")!.schritte.every((s) => s.status === "fertig" && s.von && s.bis)).toBe(true);
  });

  it("geht bei der Beispiel-Anzeige durch alle sieben Schritte, ohne etwas abzurufen", async () => {
    const abrufer = { aufrufe: 0, async hole(): Promise<AbrufErgebnis> { this.aufrufe++; throw new Error("kein Abruf"); } };
    const a = baue({ abrufer });
    const { id } = await sendeCheck(a, { link: demo.link, text: "" });
    await a.ruhe();
    expect(zustand(a, id)).toBe("geprueft");
    expect(abrufer.aufrufe).toBe(0);
    const l = ladeLauf(a.db, id, "check")!;
    expect(l.schritte.map((s) => s.key)).toEqual(["link", "lesen", "fotos_laden", "fotos_aufbereiten", "bewerten", "belege", "punktzahl"]);
    expect(l.schritte.find((s) => s.key === "link")!.fakten).toEqual(["Beispiel-Anzeige erkannt. Abgerufen wird nichts."]);
    expect(l.schritte.find((s) => s.key === "lesen")!.fakten).toEqual([
      `Titel mit ${demo.text.split("\n")[0]!.length} Zeichen`,
      "Preis erkannt",
      `${demo.bilder.length} Fotos gefunden`,
    ]);
    expect(l.schritte.find((s) => s.key === "bewerten")!.teil).toEqual({ fertig: 8, gesamt: 8, name: null });
  });

  it("meldet beim Abruf per Link jedes Foto einzeln und die Fakten der gelesenen Seite", async () => {
    const t = tor();
    const jpg = readFileSync(path.join(DEMO, "bilder", demo.bilder[0]!.datei));
    const anzeige = leseAnzeigenSeite(nachgebauteSeite())!;
    // Die Seite meldet drei Fotos, zwei davon lassen sich laden.
    const von = 3;
    const abrufer: AnzeigenAbrufer = {
      async hole(link, o: AbrufOptionen = {}): Promise<AbrufErgebnis> {
        o.melde?.({ art: "seite", titelZeichen: anzeige.titel.length, preis: true, fotos: von });
        o.melde?.({ art: "foto", nummer: 1, von });
        if ((await t.durch(o.signal)) === "abbruch") return { ok: false, grund: "abgebrochen" };
        o.melde?.({ art: "foto", nummer: von, von });
        return { ok: true, link, anzeige, bilder: [jpg, jpg] };
      },
    };
    const a = baue({ abrufer, pruefer: festerPruefer(demoAntwort) });
    const { id, cookies } = await sendeCheck(a, { link: LINK, text: "", eigene: "ja" });
    await t.erreicht;
    const html = await seite(a, `/v/${id}`, cookies);
    expect(schritte(html).slice(0, 4)).toEqual(["link:fertig", "lesen:fertig", "fotos_laden:laeuft", "fotos_aufbereiten:offen"]);
    expect(html).toContain(`Foto 2 von ${von}`);
    expect(html).toContain(`<li>Titel mit ${anzeige.titel.length} Zeichen</li>`);
    expect(html).toContain("<li>Preis erkannt</li>");
    expect(html).toContain(`<li>${von} Fotos gefunden</li>`);
    t.oeffne();
    await a.ruhe();
    // Die feste Antwort gehört zur Beispiel-Anzeige, ihre Belege passen nicht zu dieser Seite. Hier zählt der Abruf:
    // Fotos geladen, aufbereitet, gespeichert, und die KI hat den abgerufenen Text bekommen.
    expect(ladeLauf(a.db, id, "check")!.schritte.slice(0, 5).map((s) => s.status)).toEqual(["fertig", "fertig", "fertig", "fertig", "fertig"]);
    expect(ladeLauf(a.db, id, "check")!.schritte[2]!.teil).toEqual({ fertig: von, gesamt: von, name: null });
    expect(zahl(a, "SELECT COUNT(*) AS n FROM bild")).toBe(2);
    expect((a.db.prepare("SELECT rohtext FROM anzeige").get() as { rohtext: string }).rohtext).toContain(anzeige.titel);
  });
});

describe("AK26 Balken und Restzeit", () => {
  it("rückt mit jedem fertigen Bereich vor und nennt den Bereich, der gerade entsteht", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    const start = balken(await seite(a, `/v/${id}`, cookies));

    p.teil({ art: "bewertung", fertig: 2, aktuell: "bildwelt", erkannt: ["Preis", "Wohnfläche"] });
    const mitte = await seite(a, `/v/${id}`, cookies);
    expect(mitte).toContain("Bereich 3 von 8: Bildwelt");
    expect(balken(mitte)).toBeGreaterThan(start);
    expect(mitte).toContain("<li>Erkannt: Preis, Wohnfläche</li>");

    p.teil({ art: "bewertung", fertig: 7, aktuell: "kanal", erkannt: ["Preis", "Wohnfläche", "Baujahr"] });
    const spaet = await seite(a, `/v/${id}`, cookies);
    expect(spaet).toContain("Bereich 8 von 8: Kanal &amp; Aktualität");
    expect(balken(spaet)).toBeGreaterThan(balken(mitte));
    expect(balken(spaet)).toBeLessThan(100);
    // Der Fakt wird ersetzt, nicht verdoppelt.
    expect(spaet.match(/Erkannt:/g)).toHaveLength(1);
    expect(spaet).toContain("<li>Erkannt: Preis, Wohnfläche, Baujahr</li>");

    // Ohne neue Meldung bewegt sich der Balken nicht: Zeit allein zählt nicht.
    await new Promise((f) => setTimeout(f, 60));
    expect(balken(await seite(a, `/v/${id}`, cookies))).toBe(balken(spaet));
    p.oeffne();
    await a.ruhe();
  });

  it("nimmt die Restzeit aus dem Median der letzten echten Läufe und sagt sie in Worten", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const merke = a.db.prepare(
      `INSERT INTO ki_lauf (vorgang_id, zweck, modell, eingabe_tokens, ausgabe_tokens, cache_lese_tokens, cache_schreib_tokens, kosten_usd, dauer_ms, stop_reason, erstellt_am)
       VALUES ('x', ?, ?, 1, 1, 0, 0, 0, ?, ?, 'x')`,
    );
    // Noch keine Messung: Dann gilt der hinterlegte Erfahrungswert.
    expect(gemesseneDauerMs(a.db, "gratis_check")).toBeNull();
    for (const ms of [38_000, 61_000, 44_000]) merke.run("gratis_check", "claude-opus-5-5", ms, "end_turn");
    // Feste Demo-Antworten, abgebrochene Läufe und andere Zwecke zählen nicht.
    merke.run("gratis_check", "attrappe", 5, "end_turn");
    merke.run("gratis_check", "claude-opus-5-5", 3000, "abgebrochen");
    merke.run("nachher_check", "claude-opus-5-5", 9000, "end_turn");
    expect(gemesseneDauerMs(a.db, "gratis_check")).toBe(44_000);

    const { id, cookies } = await sendeCheck(a, { link: "", text: demo.text });
    await p.erreicht;
    const html = await seite(a, `/v/${id}`, cookies);
    expect(html).toMatch(/<p class="lauf-rest">noch etwa 4[05] Sekunden<\/p>/);

    // Der Schritt läuft schon länger als üblich: Die Seite sagt das, statt eine negative Zeit zu zeigen.
    a.db.prepare("UPDATE lauf SET schritte_json = replace(schritte_json, ?, ?)").run(new Date().toISOString().slice(0, 4), "2020");
    const spaet = await seite(a, `/v/${id}`, cookies);
    expect(spaet).toContain('<p class="lauf-rest">dauert etwas länger als üblich</p>');
    expect(spaet).not.toMatch(/-\d+ (Sekunden|Minuten)/);
    p.oeffne();
    await a.ruhe();
  });
});

describe("AK27 Fakten ja, Urteile nein", () => {
  it("zeigt während des Laufs weder Punktzahl noch Punkte, Hebel, Kurzurteil oder Begründungen, auch nicht im Abruf des Stands", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    p.teil({ art: "bewertung", fertig: 8, aktuell: null, erkannt: ["Preis"] });
    for (const pfad of [`/v/${id}`, `/v/${id}/stand`]) {
      const html = await seite(a, pfad, cookies);
      expect(html, pfad).toContain("Alle 8 Bereiche sind bewertet");
      expect(html, pfad).not.toMatch(/von 100|von 10\b|Score/);
      expect(html, pfad).not.toContain(demoAntwort.kurzurteil);
      for (const b of demoAntwort.bereiche) {
        expect(html, pfad).not.toContain(b.hebel);
        expect(html, pfad).not.toContain(b.begruendung);
      }
    }
    // Gespeichert ist bis zum Ende nichts davon.
    expect(zahl(a, "SELECT COUNT(*) AS n FROM bewertung")).toBe(0);
    expect(JSON.stringify(ladeLauf(a.db, id, "check"))).not.toMatch(/punkte|hebel|begruendung/);
    p.oeffne();
    await a.ruhe();
  });
});

describe("AK28 Fehler am Schritt", () => {
  it("zeigt einen KI-Fehler am Schritt der Bewertung und einen Beleg-Fehler am Schritt der Belege", async () => {
    const keinSchluessel = baue();
    const eins = await sendeCheck(keinSchluessel, { link: "", text: demo.text });
    await keinSchluessel.ruhe();
    const htmlEins = await seite(keinSchluessel, `/v/${eins.id}`, eins.cookies);
    expect(schritte(htmlEins)).toEqual(["eingabe:fertig", "bewerten:fehler", "belege:offen", "punktzahl:offen"]);
    expect(htmlEins).toContain("noch nicht eingerichtet");
    expect(htmlEins).toContain('data-status="fehler"');
    // Nach dem Ende gibt es weder Knopf noch Neuladen.
    expect(htmlEins).not.toContain(`action="/v/${eins.id}/abbrechen"`);
    expect(htmlEins).not.toContain('http-equiv="refresh"');

    const ohneBelege = structuredClone(demoAntwort);
    for (const b of ohneBelege.bereiche.slice(0, 3)) b.belege = [];
    const b = baue({ pruefer: festerPruefer(ohneBelege) });
    const zwei = await sendeCheck(b, { link: "", text: demo.text });
    await b.ruhe();
    const htmlZwei = await seite(b, `/v/${zwei.id}`, zwei.cookies);
    expect(schritte(htmlZwei)).toEqual(["eingabe:fertig", "bewerten:fertig", "belege:fehler", "punktzahl:offen"]);
    expect(htmlZwei).toContain("Kein verlässliches Ergebnis");
    // Der Weg zurück behält den selbst eingefügten Text.
    const zurueck = await seite(b, `/?aus=${zwei.id}`, zwei.cookies);
    expect(zurueck).toContain(demo.text.split("\n")[0]!);
    expect(zurueck).toMatch(/<details class="selbst" open/);
    // Ein fremder oder erfolgreicher Vorgang füllt kein Formular.
    expect(await seite(b, "/?aus=AAAAAAAAAAAAAAAAAAAAAA")).not.toMatch(/<details class="selbst" open/);
  });
});

describe("AK29 Abbrechen beim Gratis-Check", () => {
  it("bricht einen hängenden KI-Aufruf ab, löscht die Daten des Vorgangs und führt zurück ins Formular mit dem Link", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    expect(readdirSync(path.join(ordner, "uploads", id)).length).toBeGreaterThan(0);
    const { token } = await besuche(a.app, `/v/${id}`, cookies);

    const start = Date.now();
    const res = await sende(a, `/v/${id}/abbrechen`, cookies, token);
    expect(Date.now() - start).toBeLessThan(2000);
    // Der Aufruf der KI ist wirklich beendet, nicht nur ausgeblendet.
    expect(p.signal()?.aborted).toBe(true);
    expect(a.teile.laeufe.aktiv.size).toBe(0);

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Die Prüfung ist abgebrochen");
    expect(html).toContain(`value="${demo.link}"`);
    expect(html).toContain('action="/pruefen"');

    // Alles zum Vorgang ist weg: Zeilen, Bilder, Lauf.
    for (const tabelle of ["vorgang", "anzeige", "bild", "bewertung", "lauf"]) expect(zahl(a, `SELECT COUNT(*) AS n FROM ${tabelle}`), tabelle).toBe(0);
    expect(existsSync(path.join(ordner, "uploads", id))).toBe(false);
    // Die Kosten bis zum Abbruch stehen im Kostenprotokoll.
    expect(a.db.prepare("SELECT vorgang_id, zweck, eingabe_tokens, ausgabe_tokens, kosten_usd, stop_reason FROM ki_lauf").all()).toEqual([
      { vorgang_id: id, zweck: "gratis_check", eingabe_tokens: 900, ausgabe_tokens: 120, kosten_usd: 0.006, stop_reason: "abgebrochen" },
    ]);
    expect(a.ereignisse.some((e) => e.ereignis === "check_abgebrochen")).toBe(true);
    expect(a.ereignisse.some((e) => e.ereignis === "geprueft")).toBe(false);
    // Ein zweiter Tab desselben Vorgangs findet nichts mehr, ein zweiter Klick führt zur Startseite.
    expect((await a.app.request(`/v/${id}/stand`)).status).toBe(404);
    expect((await sende(a, `/v/${id}/abbrechen`, cookies, token)).headers.get("location")).toBe("/");
  });

  it("antwortet auch dann binnen gut 2 Sekunden, wenn die KI auf den Abbruch gar nicht reagiert", async () => {
    let gestartet = (): void => {};
    const laeuft = new Promise<void>((f) => (gestartet = f));
    const taub: AnzeigenPruefer = {
      name: "claude",
      pruefe: () => {
        gestartet();
        return new Promise<PruefErgebnis>(() => undefined);
      },
    };
    const a = baue({ pruefer: taub });
    const { id, cookies, token } = await sendeCheck(a, { link: "", text: demo.text });
    await laeuft;
    const start = Date.now();
    const res = await sende(a, `/v/${id}/abbrechen`, cookies, token);
    const dauer = Date.now() - start;
    expect(res.status).toBe(200);
    expect(dauer).toBeGreaterThanOrEqual(1900);
    expect(dauer).toBeLessThan(2600);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM vorgang")).toBe(0);
  });

  it("behält den selbst eingefügten Text, wirft aber abgerufenen Text weg", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const eigener = await sendeCheck(a, { link: "", text: demo.text });
    await p.erreicht;
    const html = await (await sende(a, `/v/${eigener.id}/abbrechen`, eigener.cookies, eigener.token)).text();
    expect(html).toContain(demo.text.split("\n")[0]!);
    expect(html).toMatch(/<details class="selbst" open/);
    expect(html).toContain("Ihre Fotos wählen Sie bitte neu aus");

    const q = wartenderPruefer();
    const anzeige = leseAnzeigenSeite(nachgebauteSeite())!;
    const b = baue({ pruefer: q.pruefer, abrufer: { hole: async (link) => ({ ok: true, link, anzeige, bilder: [] }) } });
    const perLink = await sendeCheck(b, { link: LINK, text: "", eigene: "ja" });
    await q.erreicht;
    const zurueck = await (await sende(b, `/v/${perLink.id}/abbrechen`, perLink.cookies, perLink.token)).text();
    expect(zurueck).toContain(`value="${LINK}"`);
    expect(zurueck).toMatch(/name="eigene" value="ja" checked/);
    expect(zurueck).not.toContain(anzeige.beschreibung.slice(0, 40));
  });

  it("bricht auch den Abruf der Anzeige wirklich ab", async () => {
    const t = tor();
    const abrufer: AnzeigenAbrufer = {
      async hole(_link, o: AbrufOptionen = {}): Promise<AbrufErgebnis> {
        await t.durch(o.signal);
        return { ok: false, grund: "abgebrochen" };
      },
    };
    const a = baue({ abrufer });
    const { id, cookies, token } = await sendeCheck(a, { link: LINK, text: "", eigene: "ja" });
    await t.erreicht;
    expect(schritte(await seite(a, `/v/${id}`, cookies)).slice(0, 2)).toEqual(["link:fertig", "lesen:laeuft"]);
    const res = await sende(a, `/v/${id}/abbrechen`, cookies, token);
    expect(res.status).toBe(200);
    expect(t.signal()?.aborted).toBe(true);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM vorgang")).toBe(0);
    // Kein KI-Aufruf, also auch keine Kosten.
    expect(zahl(a, "SELECT COUNT(*) AS n FROM ki_lauf")).toBe(0);
  });

  it("nimmt den Abbruch nur mit gültigem Formular-Token an", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    for (const token of ["", "0".repeat(64)]) {
      const res = await sende(a, `/v/${id}/abbrechen`, cookies, token);
      expect(res.status).toBe(403);
    }
    // Ein fremder Besucher hat ein eigenes Token: Seines gilt nicht für diese Sitzung.
    const fremd = await besuche(a.app);
    expect((await sende(a, `/v/${id}/abbrechen`, cookies, fremd.token)).status).toBe(403);
    expect(zustand(a, id)).toBe("eingegeben");
    expect(p.signal()?.aborted).toBe(false);
    p.oeffne();
    await a.ruhe();
    expect(zustand(a, id)).toBe("geprueft");
    // Zu spät: Es gibt ein Ergebnis. Der Knopf führt dorthin und löscht nichts.
    const { token } = await besuche(a.app, `/v/${id}`, cookies);
    const spaet = await sende(a, `/v/${id}/abbrechen`, cookies, token);
    expect(spaet.headers.get("location")).toBe(`/v/${id}`);
    expect(zustand(a, id)).toBe("geprueft");
  });

  it("zählt abgebrochene Checks gegen die Grenze je Stunde", async () => {
    const a = baue({ pruefer: { name: "claude", pruefe: (_e, o) => new Promise<PruefErgebnis>((f) => o?.signal?.addEventListener("abort", () => f({ ok: false, grund: "abgebrochen", detail: "x" }))) }, checksProStunde: 2 });
    const { cookies, token } = await besuche(a.app);
    const check = () => a.app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link: "", text: demo.text }) });
    for (let i = 0; i < 2; i++) {
      const res = await check();
      expect(res.status).toBe(303);
      expect((await sende(a, `${res.headers.get("location")!}/abbrechen`, cookies, token)).status).toBe(200);
    }
    expect((await check()).status).toBe(429);
  });
});

describe("AK25 und AK29 neue Anzeige", () => {
  /** Schreiber, der am Tor wartet. */
  function wartenderSchreiber() {
    const t = tor();
    let melde: KiOptionen["melde"];
    const schreiber: AnzeigenSchreiber = {
      name: "claude",
      async schreibe(_e, o): Promise<SchreibErgebnis> {
        melde = o?.melde;
        if ((await t.durch(o?.signal)) === "abbruch") return { ok: false, grund: "abgebrochen", detail: "abgebrochen", lauf: lauf(2, "abgebrochen") };
        return { ok: true, anzeige: demoNeueAnzeige, lauf: lauf(4) };
      },
    };
    return { ...t, schreiber, teil: (k: KiTeilstand): void => melde?.(k) };
  }

  async function bisKauf(o: Partial<BauOptionen>) {
    const a = baueApp({ ordner, ...o });
    const s = await bisReport(a);
    const { token } = await besuche(a.app, `/v/${s.id}/angebot`, s.cookies);
    return { a, ...s, token };
  }

  it("antwortet auf den Kauf sofort und zeigt, wie die Anzeige entsteht", async () => {
    const w = wartenderSchreiber();
    const { a, id, cookies, token } = await bisKauf({ schreiber: w.schreiber, pruefer: festerPruefer(demoAntwort, demoNachher), laeufeAbwarten: false });
    await a.ruhe();
    const res = await sende(a, `/v/${id}/anzeige-kaufen`, cookies, token);
    expect(res.headers.get("location")).toBe(`/v/${id}/anzeige`);
    await w.erreicht;
    expect(zustand(a, id)).toBe("anzeige_bezahlt");
    w.teil({ art: "anzeige", titelZeichen: 62, absaetze: 3 });
    const html = await seite(a, `/v/${id}/anzeige`, cookies);
    expect(schritte(html)).toEqual(["schreiben:laeuft", "gegenpruefen:offen", "nachher:offen", "nachher_punktzahl:offen"]);
    expect(html).toContain("Ihre neue Anzeige entsteht");
    expect(html).toContain("Absatz 3 entsteht");
    expect(html).toContain("<li>Titel mit 62 Zeichen</li>");
    expect(html).toContain(`action="/v/${id}/anzeige-abbrechen"`);
    // Vom neuen Text selbst steht noch nichts da.
    expect(html).not.toContain(demoNeueAnzeige.titel);
    // Ein zweiter Klick startet keinen zweiten Lauf und bucht nicht noch einmal.
    expect((await sende(a, `/v/${id}/anzeige-erzeugen`, cookies, token)).headers.get("location")).toBe(`/v/${id}/anzeige`);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM lauf WHERE art = 'anzeige'")).toBe(1);

    w.oeffne();
    await a.ruhe();
    expect(zustand(a, id)).toBe("anzeige_fertig");
    const stand = await seite(a, `/v/${id}/anzeige/stand`, cookies);
    expect(stand).toContain('data-status="fertig"');
    expect(stand).toContain(`data-ziel="/v/${id}/anzeige"`);
    expect(await seite(a, `/v/${id}/anzeige`, cookies)).toContain(demoNeueAnzeige.titel);
    const l = ladeLauf(a.db, id, "anzeige")!;
    expect(l.status).toBe("fertig");
    expect(l.schritte.find((s) => s.key === "schreiben")!.fakten).toEqual([`Titel mit ${demoNeueAnzeige.titel.length} Zeichen`, `${demoNeueAnzeige.absaetze.length} Absätze`]);
  });

  it("bricht das Schreiben ab: Die Zahlung bleibt, der Teiltext ist weg, und neu schreiben geht", async () => {
    const w = wartenderSchreiber();
    const { a, id, cookies, token } = await bisKauf({ schreiber: w.schreiber, pruefer: festerPruefer(demoAntwort, demoNachher), laeufeAbwarten: false });
    await a.ruhe();
    await sende(a, `/v/${id}/anzeige-kaufen`, cookies, token);
    await w.erreicht;
    const start = Date.now();
    const res = await sende(a, `/v/${id}/anzeige-abbrechen`, cookies, token);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(res.headers.get("location")).toBe(`/v/${id}/angebot?abgebrochen=1`);
    expect(w.signal()?.aborted).toBe(true);
    expect(zustand(a, id)).toBe("anzeige_bezahlt");
    expect(zahl(a, "SELECT COUNT(*) AS n FROM zahlung")).toBe(1);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM dokument")).toBe(0);
    expect(ladeLauf(a.db, id, "anzeige")!.status).toBe("abgebrochen");
    expect(a.db.prepare("SELECT zweck, stop_reason FROM ki_lauf WHERE zweck = 'neue_anzeige'").all()).toEqual([{ zweck: "neue_anzeige", stop_reason: "abgebrochen" }]);
    const angebot = await seite(a, `/v/${id}/angebot?abgebrochen=1`, cookies);
    expect(angebot).toContain("Sie haben das Schreiben abgebrochen");
    expect(angebot).toContain("Anzeige jetzt schreiben");
    // Die Seite der Anzeige zeigt keinen alten Lauf, sondern führt zum Angebot.
    expect((await a.app.request(`/v/${id}/anzeige`)).headers.get("location")).toBe(`/v/${id}/angebot`);
    // Ohne Token kein Abbruch.
    expect((await sende(a, `/v/${id}/anzeige-abbrechen`, cookies, "")).status).toBe(403);
  });
});

describe("AK25 und AK29 Hausdossier-Lauf", () => {
  async function bisLauf(treiber: PhTreiber) {
    const a = baueApp({ ordner, treiber });
    const s = await bisReport(a);
    expect((await kaufeAnzeige(a.teile, s.id)).ok).toBe(true);
    expect(kaufeDossier(a.teile, s.id, "").ok).toBe(true);
    await ohneKiBilder(a, s.id);
    const start = starteLauf(a.teile, s.id);
    if (!start.ok) throw new Error(start.grund);
    // Das Token hängt an der Sitzung. Die Startseite trägt immer ein Formular damit.
    const { token } = await besuche(a.app, "/", s.cookies);
    return { a, ...s, token, fertig: start.fertig };
  }

  it("zeigt die Schritte in Klartext und bricht ab, solange nichts angelegt ist", async () => {
    const treiber = falscherTreiber();
    const weiter = treiber.halteAn();
    const { a, id, cookies, token, fertig } = await bisLauf(treiber);
    const html = await seite(a, `/v/${id}/dossier`, cookies);
    expect(schritte(html)).toEqual(["bilder:fertig", "formular_offen:fertig", "adresse:laeuft", "angaben:offen", "sterne:offen", "fotos:offen", "anlegen:offen", "export:offen"]);
    expect(html).toContain("Formular für die Schätzung öffnen");
    expect(html).toContain('data-status="laeuft"');
    expect(html).toContain(`action="/v/${id}/dossier-abbrechen"`);
    // Mit Skript holt die Seite den Stand selbst, ohne Skript lädt sie sich neu.
    expect(html).toContain('<noscript><meta http-equiv="refresh"');

    const res = await sende(a, `/v/${id}/dossier-abbrechen`, cookies, token);
    expect(res.headers.get("location")).toBe(`/v/${id}/dossier`);
    await fertig;
    expect(a.db.prepare("SELECT zustand, fehler FROM vorgang WHERE id = ?").get(id)).toEqual({ zustand: "mensch_uebernimmt", fehler: "verkaeufer_abbruch" });
    expect(a.db.prepare("SELECT status, grund FROM ph_lauf").all()).toEqual([{ status: "mensch_uebernimmt", grund: "abgebrochen" }]);
    expect(zahl(a, "SELECT COUNT(*) AS n FROM zahlung WHERE stufe = 'dossier'")).toBe(1);
    expect(a.teile.phSperre.aktiv).toBeNull();
    const danach = await seite(a, `/v/${id}/dossier`, cookies);
    expect(danach).toContain("Sie haben die Erstellung abgebrochen");
    expect(danach).toContain("Erstellung neu starten");
    expect(danach).not.toContain("Ein Mensch aus unserem Team übernimmt");
    expect(danach).not.toContain('http-equiv="refresh"');

    // Neu starten: Der Lauf geht durch, der Entwurf wartet auf die Freigabe.
    weiter();
    const neu = await sende(a, `/v/${id}/dossier-starten`, cookies, token);
    expect(neu.headers.get("location")).toBe(`/v/${id}/dossier`);
    while (a.teile.laeufe.aktiv.size > 0) await a.ruhe();
    expect(zustand(a, id)).toBe("dossier_entwurf");
    expect(zahl(a, "SELECT COUNT(*) AS n FROM zahlung WHERE stufe = 'dossier'")).toBe(1);
  });

  it("zeigt nach dem Klick auf „Dossier anlegen“ keinen Knopf mehr, sondern den Grund, und nimmt keinen Abbruch an", async () => {
    const t = tor();
    const schritt = (name: string): PhSchritt => ({ name, ok: true, text: name, screenshot: null, zeit: new Date().toISOString() });
    let gesehen: AbortSignal | undefined;
    const treiber: PhTreiber = {
      ziel: "nachbau",
      async fuehreAus(_a: PhAuftrag, melde, signal): Promise<PhErgebnis> {
        gesehen = signal;
        for (const name of ["formular_offen", "adresse", "angaben", "sterne", "fotos", "anlegen_klick"]) melde(schritt(name));
        // Wie der echte Treiber: Ab hier wirkt ein Abbruch nicht mehr.
        await t.durch();
        melde(schritt("angelegt"));
        return { ok: false, grund: "export", detail: "Export gescheitert.", dossierUrl: null };
      },
    };
    const { a, id, cookies, token, fertig } = await bisLauf(treiber);
    await t.erreicht;
    const html = await seite(a, `/v/${id}/dossier`, cookies);
    expect(schritte(html).slice(5)).toEqual(["fotos:fertig", "anlegen:laeuft", "export:offen"]);
    expect(html).not.toContain(`action="/v/${id}/dossier-abbrechen"`);
    expect(html).toContain("Abbrechen geht jetzt nicht mehr");
    expect(html).toContain('data-art="satz"');

    const res = await sende(a, `/v/${id}/dossier-abbrechen`, cookies, token);
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("Abbrechen ging nicht mehr");
    expect(gesehen?.aborted).toBe(false);
    expect(zustand(a, id)).toBe("ph_laeuft");
    // Der Verkäufer kann einen Lauf, den nicht er abgebrochen hat, auch nicht selbst neu starten.
    t.oeffne();
    await fertig;
    expect(a.db.prepare("SELECT zustand, fehler FROM vorgang WHERE id = ?").get(id)).toEqual({ zustand: "mensch_uebernimmt", fehler: "export" });
    await sende(a, `/v/${id}/dossier-starten`, cookies, token);
    expect(zustand(a, id)).toBe("mensch_uebernimmt");
    const danach = await seite(a, `/v/${id}/dossier`, cookies);
    expect(schritte(danach).slice(6)).toEqual(["anlegen:fertig", "export:fehler"]);
    expect(danach).toContain("Hier übernimmt ein Mensch aus unserem Team");
  });
});

describe("AK30 robust und zugänglich", () => {
  it("zeigt in zwei Tabs und nach dem Neuladen denselben Stand", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    p.teil({ art: "bewertung", fertig: 4, aktuell: "preis", erkannt: [] });
    // Die Restzeit hängt an der Uhr und das Token an der Sitzung. Alles andere muss gleich sein.
    const kern = (html: string): string => html.replace(/name="_t" value="[0-9a-f]{64}"/, "").replace(/<p class="lauf-rest">[^<]*<\/p>/, "");
    const tabEins = await seite(a, `/v/${id}/stand`, cookies);
    const tabZwei = await seite(a, `/v/${id}/stand`); // anderer Browser, andere Sitzung
    const neuGeladen = await seite(a, `/v/${id}/stand`, cookies);
    expect(tabEins).toContain("Bereich 5 von 8");
    expect(kern(tabZwei)).toBe(kern(tabEins));
    expect(kern(neuGeladen)).toBe(kern(tabEins));
    // Die ganze Seite enthält genau dieses Stück.
    expect(kern(await seite(a, `/v/${id}`, cookies))).toContain(kern(tabEins));
    p.oeffne();
    await a.ruhe();
  });

  it("lädt sich ohne JavaScript selbst neu, solange der Lauf läuft, und trägt den Stand als Text für Vorleseprogramme", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    p.teil({ art: "bewertung", fertig: 2, aktuell: "bildwelt", erkannt: [] });
    const html = await seite(a, `/v/${id}`, cookies);
    expect(html).toContain('<noscript><meta http-equiv="refresh" content="3" /></noscript>');
    expect(html).toMatch(/<p class="nur-vorlesen" role="status" aria-live="polite" data-live[^>]*>\s*Schritt 5 von 7: 8 Bereiche bewerten\. Bereich 3 von 8: Bildwelt\.\s*<\/p>/);
    expect(html).toMatch(/<progress class="lauf-balken" max="100" value="\d+" aria-label="Fortschritt in Prozent">/);
    expect(html).toContain('<span class="nur-vorlesen">(läuft gerade)</span>');
    expect(html).toContain('<span class="nur-vorlesen">(fertig)</span>');
    expect(html).toContain('<span class="nur-vorlesen">(kommt noch)</span>');
    // Die Handschrift steht nur als Dachzeile über der Überschrift, nie in der Anzeige des Stands.
    const anzeige = html.slice(html.indexOf("data-lauf"), html.indexOf("</main>"));
    expect(anzeige).not.toContain('class="hand"');
    expect(html.match(/class="hand"/g)).toHaveLength(1);
    p.oeffne();
    await a.ruhe();
    expect(await seite(a, `/v/${id}`, cookies)).not.toContain('http-equiv="refresh"');
  });

  it("schreibt nie „null“ in den Stand: Ohne Teilstand endet der Satz nach dem Namen des Schritts", async () => {
    // Gemessen am 04.12.2026: „Schritt 5 von 7: 8 Bereiche bewerten. null.“, solange die KI noch keinen Bereich begonnen hatte.
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    const sichtbar = (html: string): string => html.slice(html.indexOf("data-lauf")).replace(/<[^>]*>/g, " ");
    for (const pfad of [`/v/${id}`, `/v/${id}/stand`]) {
      const html = await seite(a, pfad, cookies);
      expect(html).toMatch(/data-live[^>]*>\s*Schritt 5 von 7: 8 Bereiche bewerten\.\s*<\/p>/);
      expect(sichtbar(html)).not.toMatch(/\bnull\b|\bundefined\b/);
    }
    // Alle Bereiche fertig: Die Zeile bringt ihren Punkt selbst mit, es kommt kein zweiter dazu.
    p.teil({ art: "bewertung", fertig: 8, aktuell: null, erkannt: [] });
    const fertig = await seite(a, `/v/${id}/stand`, cookies);
    expect(fertig).toMatch(/data-live[^>]*>\s*Schritt 5 von 7: 8 Bereiche bewerten\. Alle 8 Bereiche sind bewertet\. Die KI schreibt noch Fragen und Bildliste\.\s*<\/p>/);
    expect(sichtbar(fertig)).not.toMatch(/\bnull\b|\bundefined\b|\.\./);
    p.oeffne();
    await a.ruhe();
  });

  it("lässt nach einem Neustart des Servers keinen Vorgang ewig laufen", async () => {
    const p = wartenderPruefer();
    const a = baue({ pruefer: p.pruefer });
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    await p.erreicht;
    // Der Prozess stirbt: Der Lauf im Arbeitsspeicher ist weg, in der Datenbank steht er noch als "läuft".
    expect(ladeLauf(a.db, id, "check")!.status).toBe("laeuft");
    expect(raeumeHaengendeChecksAuf({ db: a.db, log: a.teile.log })).toBe(1);
    expect(a.db.prepare("SELECT zustand, fehler FROM vorgang").get()).toEqual({ zustand: "kein_ergebnis", fehler: "neustart" });
    const l = ladeLauf(a.db, id, "check")!;
    expect(l.status).toBe("fehler");
    expect(l.schritte.find((s) => s.key === "bewerten")).toMatchObject({ status: "fehler", fehler: "neustart" });
    const html = await seite(a, `/v/${id}`, cookies);
    expect(html).toContain("Die Prüfung wurde unterbrochen");
    expect(html).toContain("Zurück zur Eingabe");
    expect(html).not.toContain('http-equiv="refresh"');
    // Kommt der alte Lauf doch noch zurück, schreibt er nichts mehr in den beendeten Stand.
    p.oeffne();
    await a.ruhe();
    expect(a.db.prepare("SELECT zustand, fehler FROM vorgang").get()).toEqual({ zustand: "kein_ergebnis", fehler: "neustart" });
    expect(zahl(a, "SELECT COUNT(*) AS n FROM bewertung")).toBe(0);
    // Ein zweites Aufräumen findet nichts mehr.
    expect(raeumeHaengendeChecksAuf({ db: a.db, log: a.teile.log })).toBe(0);
  });

  it("hält im Schaulauf der Demo nach jedem Schritt kurz an und sagt das auf der Seite", async () => {
    const a = baue({ demoPauseMs: 1000 });
    const start = Date.now();
    const { id, cookies } = await sendeCheck(a, { link: demo.link, text: "" });
    expect(Date.now() - start).toBeLessThan(350);
    expect(zustand(a, id)).toBe("eingegeben");
    const html = await seite(a, `/v/${id}`, cookies);
    expect(html).toContain("Demo mit festen Beispielantworten");
    expect(html).toContain('data-status="laeuft"');
    await a.ruhe();
    // 40 % der Pause liegen auf den sechs Schritten ohne KI. Die KI-Pause setzt der Server an der Attrappe.
    expect(Date.now() - start).toBeGreaterThanOrEqual(350);
    expect(zustand(a, id)).toBe("geprueft");

    // Ohne Pause (Tests) und mit echter KI gibt es keinen Schaulauf und keinen Hinweis darauf.
    const p = wartenderPruefer();
    const echt = baue({ pruefer: p.pruefer, demoPauseMs: 400 });
    const lauf = await sendeCheck(echt, { link: demo.link, text: "" });
    await p.erreicht;
    expect(await seite(echt, `/v/${lauf.id}`, lauf.cookies)).not.toContain("Demo mit festen Beispielantworten");
    p.oeffne();
    await echt.ruhe();
  });
});
