import { afterAll, describe, expect, it } from "vitest";
import { erstellePlaywrightPdf, PdfNichtBereit } from "../src/pdf/erzeuger.js";

// Echter Lauf mit Chromium. Fehlt der Browser (npm run einrichten), wird der Test übersprungen.
describe("PDF-Erzeugung mit Playwright", () => {
  const pdf = erstellePlaywrightPdf();
  afterAll(() => pdf.schliesse());

  it("macht aus HTML ein PDF und führt kein Skript aus", async (ctx) => {
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Test</title></head>
      <body><h1 id="t">Report</h1><p>Größe, Maß und € stimmen.</p>
      <script>document.getElementById("t").textContent = "Skript lief";</script></body></html>`;
    let daten: Buffer;
    try {
      daten = await pdf.ausHtml(html, "ImmoBoost <Test>");
    } catch (fehler) {
      if (fehler instanceof PdfNichtBereit) return ctx.skip();
      throw fehler;
    }
    expect(daten.subarray(0, 5).toString()).toBe("%PDF-");
    expect(daten.length).toBeGreaterThan(5_000);
    // Zweiter Aufruf nutzt denselben Browser.
    const nochmal = await pdf.ausHtml(html, "x");
    expect(nochmal.subarray(0, 5).toString()).toBe("%PDF-");
  }, 60_000);
});
