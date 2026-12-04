import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import type { Browser, BrowserContextOptions, Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type TestContext } from "vitest";
import "../src/pw-pfad.js";
import type { AnzeigenPruefer, KiOptionen, PruefErgebnis } from "../src/ki/pruefer.js";
import type { KiTeilstand } from "../src/ki/teilstand.js";
import { baueApp, demo, demoAntwort } from "./hilfe.js";

// Die Fortschrittsanzeige im echten Browser (AK25, AK26, AK29, AK30): Das Skript der Seite zieht den Stand
// nach, ohne neu zu laden. Fehlt Chromium (npm run einrichten), werden die Tests übersprungen.

let browser: Browser | null = null;
let ordner: string;
let server: ServerType | null = null;

beforeAll(async () => {
  try {
    const { chromium } = await import("playwright");
    browser = await chromium.launch({ headless: true });
  } catch {
    browser = null;
  }
}, 60_000);
afterAll(async () => {
  await browser?.close();
});
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-browser-"));
});
afterEach(async () => {
  await new Promise<void>((fertig) => (server ? server.close(() => fertig()) : fertig()));
  server = null;
  rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** Prüfer, der wartet, bis der Test ihn weiterlässt oder der Lauf abgebrochen wird. */
function wartenderPruefer() {
  let oeffne = (): void => {};
  let da = (): void => {};
  const offen = new Promise<void>((f) => (oeffne = f));
  const erreicht = new Promise<void>((f) => (da = f));
  let melde: KiOptionen["melde"];
  let signal: AbortSignal | undefined;
  const pruefer: AnzeigenPruefer = {
    name: "claude",
    async pruefe(_e, o): Promise<PruefErgebnis> {
      melde = o?.melde;
      signal = o?.signal;
      da();
      const abbruch = new Promise<"abbruch">((f) => o?.signal?.addEventListener("abort", () => f("abbruch"), { once: true }));
      const ende = await Promise.race([offen.then(() => "weiter" as const), abbruch]);
      if (ende === "abbruch") return { ok: false, grund: "abgebrochen", detail: "abgebrochen" };
      return {
        ok: true,
        bewertung: demoAntwort,
        lauf: { modell: "claude-opus-5-5", verbrauch: { eingabeTokens: 1, ausgabeTokens: 1, cacheLeseTokens: 0, cacheSchreibTokens: 0 }, kostenUsd: 0, dauerMs: 30_000, stopReason: "end_turn" },
      };
    },
  };
  return { pruefer, oeffne, erreicht, teil: (k: KiTeilstand): void => melde?.(k), signal: (): AbortSignal | undefined => signal };
}

async function starte(ctx: TestContext, optionen: BrowserContextOptions = {}) {
  if (!browser) return ctx.skip();
  const p = wartenderPruefer();
  const a = baueApp({ ordner, pruefer: p.pruefer, laeufeAbwarten: false });
  const port = await new Promise<number>((fertig) => {
    server = serve({ fetch: a.app.fetch, hostname: "127.0.0.1", port: 0 }, (info: AddressInfo) => fertig(info.port));
  });
  const kontext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "de-DE", ...optionen });
  const seite = await kontext.newPage();
  seite.setDefaultTimeout(10_000);
  const basis = `http://127.0.0.1:${port}`;
  return { a, p, seite, kontext, basis };
}

/** Füllt den Link der Beispiel-Anzeige ein und sendet das Formular ab. */
async function pruefeBeispiel(seite: Page, basis: string): Promise<void> {
  await seite.goto(basis);
  await seite.fill("#link", demo.link);
  await seite.click("#pruefen button[type=submit]");
  await seite.waitForURL(/\/v\/[A-Za-z0-9_-]{22}$/);
}

const wert = (seite: Page): Promise<number> => seite.evaluate("document.querySelector('.lauf-balken').value") as Promise<number>;

describe("Fortschrittsanzeige im Browser", () => {
  it("zieht den Stand nach, ohne die Seite neu zu laden, und führt am Ende zum Ergebnis", async (ctx) => {
    const { p, seite, kontext, basis } = await starte(ctx);
    await pruefeBeispiel(seite, basis);
    await p.erreicht;
    await seite.locator('[data-schritt="bewerten"].ist-laeuft').waitFor();
    await expect(seite.locator('[data-schritt="fotos_aufbereiten"].ist-fertig').count()).resolves.toBe(1);
    await expect(seite.locator('[data-schritt="punktzahl"].ist-offen').count()).resolves.toBe(1);
    const vorher = await wert(seite);
    // Eine Marke im Fenster: Sie überlebt nur, wenn die Seite nicht neu geladen wird.
    await seite.evaluate("window.__nichtNeuGeladen = true");

    p.teil({ art: "bewertung", fertig: 2, aktuell: "bildwelt", erkannt: ["Preis", "Wohnfläche"] });
    await seite.locator(".lauf-zeile", { hasText: "Bereich 3 von 8: Bildwelt" }).waitFor();
    await seite.getByText("Erkannt: Preis, Wohnfläche").waitFor();
    expect(await wert(seite)).toBeGreaterThan(vorher);
    expect(await seite.locator("[data-live]").textContent()).toContain("Schritt 5 von 7: 8 Bereiche bewerten. Bereich 3 von 8: Bildwelt.");
    expect(await seite.locator(".lauf-rest").textContent()).toMatch(/noch etwa|gleich fertig|dauert etwas länger/);
    expect(await seite.evaluate("window.__nichtNeuGeladen === true")).toBe(true);
    // Vor dem Ergebnis steht nirgends eine Punktzahl.
    expect(await seite.locator("body").innerText()).not.toMatch(/von 100|von 10\b/);

    p.oeffne();
    await seite.locator(".ring").waitFor();
    expect(await seite.title()).toContain("von 100");
    expect(await seite.locator("[data-lauf]").count()).toBe(0);
    await kontext.close();
  }, 60_000);

  it("bricht auf Knopfdruck ab und zeigt das Formular wieder, in dem der Link noch steht", async (ctx) => {
    const { a, p, seite, kontext, basis } = await starte(ctx);
    await pruefeBeispiel(seite, basis);
    await p.erreicht;
    await seite.locator('[data-schritt="bewerten"].ist-laeuft').waitFor();
    const start = Date.now();
    await seite.getByRole("button", { name: "Abbrechen" }).click();
    await seite.getByText("Die Prüfung ist abgebrochen").waitFor();
    expect(Date.now() - start).toBeLessThan(2500);
    expect(await seite.inputValue("#link")).toBe(demo.link);
    expect(p.signal()?.aborted).toBe(true);
    expect(a.db.prepare("SELECT COUNT(*) AS n FROM vorgang").get()).toEqual({ n: 0 });
    // Von hier lässt sich direkt neu prüfen.
    expect(await seite.locator("#pruefen button[type=submit]").isVisible()).toBe(true);
    await kontext.close();
  }, 60_000);

  it("passt bei 390 px ohne Querscrollen und bewegt nichts, wenn „Bewegung reduzieren“ gesetzt ist", async (ctx) => {
    const { p, seite, kontext, basis } = await starte(ctx, { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await pruefeBeispiel(seite, basis);
    await p.erreicht;
    await seite.locator('[data-schritt="bewerten"].ist-laeuft').waitFor();
    p.teil({ art: "bewertung", fertig: 6, aktuell: "unterlagen", erkannt: ["Ort", "Preis", "Wohnfläche", "Grundstück", "Zimmer", "Baujahr"] });
    await seite.locator(".lauf-zeile", { hasText: "Bereich 7 von 8" }).waitFor();
    expect(await seite.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await seite.evaluate("getComputedStyle(document.querySelector('.ist-laeuft .lauf-kreis'), '::after').animationName")).toBe("none");
    // Die Handschrift steht nur in der Dachzeile, nicht in der Anzeige des Stands.
    expect(await seite.evaluate("getComputedStyle(document.querySelector('.lauf-rest')).fontFamily")).not.toContain("Caveat");
    expect(await seite.evaluate("getComputedStyle(document.querySelector('.ist-laeuft .lauf-zeile')).fontFamily")).not.toContain("Caveat");
    p.oeffne();
    await seite.locator(".ring").waitFor();
    await kontext.close();
  }, 60_000);

  it("pulsiert ohne die Einstellung am laufenden Schritt", async (ctx) => {
    const { p, seite, kontext, basis } = await starte(ctx);
    await pruefeBeispiel(seite, basis);
    await p.erreicht;
    await seite.locator('[data-schritt="bewerten"].ist-laeuft').waitFor();
    expect(await seite.evaluate("getComputedStyle(document.querySelector('.ist-laeuft .lauf-kreis'), '::after').animationName")).toBe("lauf-ring");
    p.oeffne();
    await seite.locator(".ring").waitFor();
    await kontext.close();
  }, 60_000);

  it("lädt sich ohne JavaScript selbst neu und kommt so auch beim Ergebnis an", async (ctx) => {
    const { p, seite, kontext, basis } = await starte(ctx, { javaScriptEnabled: false });
    await pruefeBeispiel(seite, basis);
    await p.erreicht;
    await seite.locator('[data-schritt="bewerten"].ist-laeuft').waitFor();
    p.oeffne();
    // Kein Skript fragt den Stand ab: Die Seite lädt sich alle 3 Sekunden neu.
    await seite.locator(".ring").waitFor({ timeout: 12_000 });
    await kontext.close();
  }, 60_000);
});
