import type { Browser } from "playwright";
import "../pw-pfad.js";

/** Macht aus einer fertigen HTML-Seite ein PDF im Format A4. */
/**
 * fuss = false: Der Browser druckt keine Fußzeile. Das Hausdossier setzt sie nach dem Zusammenführen selbst,
 * weil die Seitenzahlen durch das ganze Dokument zählen (AK31). rand = "ohne": randlose Seite für das Deckblatt
 * und die Vorlage mit dem Kopf. rand = "kopf": oben Platz für den Kopf, den das Zusammenführen auf jede Seite legt (AK46).
 */
export interface PdfOptionen {
  fuss?: boolean;
  rand?: "normal" | "ohne" | "kopf";
}

const RAND = {
  normal: { top: "14mm", right: "14mm", bottom: "18mm", left: "14mm" },
  ohne: { top: "0", right: "0", bottom: "0", left: "0" },
  kopf: { top: "23mm", right: "14mm", bottom: "18mm", left: "14mm" },
};

export interface PdfErzeuger {
  ausHtml(html: string, fusszeile: string, o?: PdfOptionen): Promise<Buffer>;
  schliesse(): Promise<void>;
}

/** Der Browser für die PDF-Erzeugung fehlt oder startet nicht. Abhilfe: npm run einrichten */
export class PdfNichtBereit extends Error {
  constructor(grund: string) {
    super(`PDF-Erzeugung nicht bereit: ${grund}`);
    this.name = "PdfNichtBereit";
  }
}

function maskiere(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * PDF über einen unsichtbaren Chromium (Playwright). Der Browser startet beim ersten
 * PDF und bleibt dann offen. Die Seite läuft ohne JavaScript und ohne Netz, weil der
 * Anzeigentext von außen kommt.
 */
export function erstellePlaywrightPdf(): PdfErzeuger {
  let browser: Promise<Browser> | null = null;

  const hole = async (): Promise<Browser> => {
    if (browser) {
      const b = await browser.catch(() => null);
      if (b?.isConnected()) return b;
      browser = null;
    }
    browser = (async () => {
      const { chromium } = await import("playwright");
      return chromium.launch();
    })();
    try {
      return await browser;
    } catch (fehler) {
      browser = null;
      throw new PdfNichtBereit(fehler instanceof Error ? (fehler.message.split("\n")[0] ?? "") : String(fehler));
    }
  };

  return {
    async ausHtml(html: string, fusszeile: string, o: PdfOptionen = {}): Promise<Buffer> {
      const b = await hole();
      const kontext = await b.newContext({ javaScriptEnabled: false, offline: true });
      try {
        const seite = await kontext.newPage();
        await seite.setContent(html, { waitUntil: "load" });
        return await seite.pdf({
          format: "A4",
          printBackground: true,
          displayHeaderFooter: o.fuss !== false,
          headerTemplate: "<span></span>",
          footerTemplate: `<div style="width:100%;padding:0 14mm;font-family:Arial,sans-serif;font-size:8px;color:#6e5b4e;display:flex;justify-content:space-between;"><span>${maskiere(fusszeile)}</span><span>Seite <span class="pageNumber"></span> von <span class="totalPages"></span></span></div>`,
          margin: RAND[o.rand ?? "normal"],
        });
      } finally {
        await kontext.close();
      }
    },
    async schliesse(): Promise<void> {
      if (!browser) return;
      const b = await browser.catch(() => null);
      browser = null;
      await b?.close();
    },
  };
}
