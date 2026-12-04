import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { erstelleProtokoll } from "../src/protokoll.js";

// Gemessen am 03.12.2026: Ein Klick ins schwarze Fenster von start.cmd schaltet Windows in den
// Markier-Modus. Jede Ausgabe auf die Konsole blockiert dann, und weil console.log dort synchron
// schreibt, stand der ganze Server. Deshalb gehen laufende Meldungen nur noch in die Logdatei,
// ohne zu warten. Auf die Konsole kommt nur, was beim Start dort stehen soll.

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-log-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const zeilen = (datei: string): Record<string, unknown>[] =>
  readFileSync(datei, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((z) => JSON.parse(z) as Record<string, unknown>);

describe("Log des Servers", () => {
  it("schreibt laufende Meldungen in die Datei und nie auf die Konsole", async () => {
    const konsole = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const ausgabe = vi.spyOn(process.stdout, "write");
    const datei = path.join(ordner, "log", "immoboost.log");
    const p = erstelleProtokoll(datei);
    p.log("ki_lauf", { vorgang: "abc", zweck: "gratis_check", eingabeTokens: 6096, kosten_usd: 0.126424 });
    p.log("geprueft", { vorgang: "abc", score: 48 });
    p.log("server_fehler", { pfad: "/v/abc", fehler: "Error: kaputt" });
    await p.schliesse();
    expect(konsole).not.toHaveBeenCalled();
    expect(ausgabe).not.toHaveBeenCalled();
    const z = zeilen(datei);
    expect(z.map((x) => x.ereignis)).toEqual(["ki_lauf", "geprueft", "server_fehler"]);
    expect(z[0]).toMatchObject({ vorgang: "abc", zweck: "gratis_check", eingabeTokens: 6096, kosten_usd: 0.126424 });
    expect(String(z[0]!.zeit)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("zeigt nur die Startmeldung auch auf der Konsole", async () => {
    const gezeigt: string[] = [];
    const datei = path.join(ordner, "immoboost.log");
    const p = erstelleProtokoll(datei, { konsole: (zeile) => gezeigt.push(zeile) });
    p.log("start", { adresse: "http://127.0.0.1:8810", ki: "attrappe" });
    p.log("abruf", { ok: true });
    p.log("zugang_hinweis", { hinweis: "DEMO_PRUEFER_PASSWORT fehlt." });
    await p.schliesse();
    expect(gezeigt).toHaveLength(1);
    expect(JSON.parse(gezeigt[0]!)).toMatchObject({ ereignis: "start", adresse: "http://127.0.0.1:8810" });
    expect(zeilen(datei)).toHaveLength(3);
  });

  it("hält den Server nie auf: Eine kaputte Konsole oder eine Datei, die sich nicht schreiben lässt, wirft nicht", async () => {
    const kaputt = erstelleProtokoll(path.join(ordner, "immoboost.log"), {
      konsole: () => {
        throw new Error("Konsole weg");
      },
    });
    expect(() => kaputt.log("start", { adresse: "x" })).not.toThrow();
    await kaputt.schliesse();
    // Der Ordner ist eine Datei: Dort lässt sich kein Log anlegen. Der Server läuft trotzdem weiter.
    const gesperrt = erstelleProtokoll(path.join(ordner, "immoboost.log", "geht-nicht", "immoboost.log"));
    expect(() => gesperrt.log("geprueft", { vorgang: "abc" })).not.toThrow();
    await expect(gesperrt.schliesse()).resolves.toBeUndefined();
  });

  it("kehrt sofort zurück, statt auf die Platte zu warten", async () => {
    const datei = path.join(ordner, "immoboost.log");
    const p = erstelleProtokoll(datei);
    const start = process.hrtime.bigint();
    for (let i = 0; i < 2000; i++) p.log("abruf", { nr: i, text: "x".repeat(200) });
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    await p.schliesse();
    // 2000 Zeilen synchron zu schreiben dauerte ein Vielfaches. Die Zeilen stehen trotzdem alle da, in Reihenfolge.
    expect(ms).toBeLessThan(250);
    const z = zeilen(datei);
    expect(z).toHaveLength(2000);
    expect(z.map((x) => x.nr)).toEqual(Array.from({ length: 2000 }, (_, i) => i));
  });

  it("schreibt kein Geheimnis ins Log: weder Schlüssel noch Passwort, Cookie oder Formular-Token", async () => {
    const datei = path.join(ordner, "immoboost.log");
    const p = erstelleProtokoll(datei);
    const cookie = "ib_s=0123456789abcdef0123456789abcdef";
    p.log("server_fehler", {
      pfad: "/pruefen",
      passwort: "nur-im-test-4711",
      DEMO_PRUEFER_PASSWORT: "nur-im-test-4712",
      cookie,
      authorization: "Bearer abc.def.ghi",
      apiKey: "sk-ant-api03-nur-im-test-kein-echter",
      _t: "f".repeat(64),
      kopf: { "set-cookie": cookie, "x-api-key": "sk-ant-api03-nur-im-test-zwei" },
      fehler: `Error: Anfrage mit ${cookie} und Schlüssel sk-ant-api03-nur-im-test-drei gescheitert`,
      // Zähler mit "token" im Namen sind keine Geheimnisse und bleiben stehen.
      eingabeTokens: 6096,
      ausgabe_tokens: 5102,
      cacheLeseTokens: 0,
    });
    await p.schliesse();
    const text = readFileSync(datei, "utf8");
    expect(text).not.toMatch(/nur-im-test|sk-ant-|0123456789abcdef|Bearer abc|f{64}/);
    const [z] = zeilen(datei);
    expect(z).toMatchObject({ pfad: "/pruefen", passwort: "[entfernt]", cookie: "[entfernt]", _t: "[entfernt]", eingabeTokens: 6096, ausgabe_tokens: 5102, cacheLeseTokens: 0 });
    expect(z!.kopf).toEqual({ "set-cookie": "[entfernt]", "x-api-key": "[entfernt]" });
    expect(z!.fehler).toBe("Error: Anfrage mit [entfernt] und Schlüssel [entfernt] gescheitert");
  });
});
