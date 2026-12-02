import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { erstelleApp } from "../src/app.js";
import type { AppTeile } from "../src/app-typen.js";
import type { AbrufErgebnis, AnzeigenAbrufer } from "../src/anzeige/abruf.js";
import { ladeDemoAnzeige } from "../src/anzeige/demo.js";
import { ladeGewichte, type Konfig } from "../src/config.js";
import { holeGeheimnis, oeffneDb, saeeDemoDaten } from "../src/db.js";
import { pruefeGewichte, type Gewichte } from "../src/domain/score.js";
import { erstelleAttrappe, erstelleSchreibAttrappe } from "../src/ki/attrappe.js";
import type { AnzeigenPruefer, AnzeigenSchreiber, PruefErgebnis } from "../src/ki/pruefer.js";
import { BewertungSchema, NeueAnzeigeSchema, type KiBewertung } from "../src/ki/schema.js";
import { erstellePostfachMailer } from "../src/mail/mailer.js";
import type { PdfErzeuger } from "../src/pdf/erzeuger.js";
import { Mengenbegrenzer } from "../src/sitzung.js";

export const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEMO = path.join(WURZEL, "demo");

export function gleicheGewichte(): Gewichte {
  return pruefeGewichte(JSON.parse(readFileSync(path.join(WURZEL, "konfig", "gewichte.json"), "utf8")));
}

const liesDemo = (datei: string): unknown => JSON.parse(readFileSync(path.join(DEMO, datei), "utf8"));

export const demo = ladeDemoAnzeige(DEMO);
export const demoAntwort = BewertungSchema.parse(liesDemo("attrappe-bewertung.json"));
export const demoNachher = BewertungSchema.parse(liesDemo("attrappe-nachher.json"));
export const demoNeueAnzeige = NeueAnzeigeSchema.parse(liesDemo("attrappe-anzeige.json"));

/** Die festen Demo-Antworten, wie der Server sie ohne KI-Schlüssel benutzt. */
export function demoPruefer(): AnzeigenPruefer {
  return erstelleAttrappe({
    check: path.join(DEMO, "attrappe-bewertung.json"),
    nachher: path.join(DEMO, "attrappe-nachher.json"),
  });
}

export function demoSchreiber(): AnzeigenSchreiber {
  return erstelleSchreibAttrappe(path.join(DEMO, "attrappe-anzeige.json"));
}

/** Abrufer für Tests: zählt Aufrufe und liefert eine feste Antwort. Ohne Antwort schlägt jeder Abruf fehl. */
export function falscherAbrufer(antwort?: AbrufErgebnis): AnzeigenAbrufer & { aufrufe: string[] } {
  const aufrufe: string[] = [];
  return {
    aufrufe,
    async hole(link: string): Promise<AbrufErgebnis> {
      aufrufe.push(link);
      if (!antwort) throw new Error("In diesem Test darf nichts abgerufen werden.");
      return antwort;
    },
  };
}

/** PDF-Erzeuger für Tests: merkt sich das HTML und liefert ein paar Bytes mit PDF-Kopf. */
export function falschesPdf(): PdfErzeuger & { seiten: string[] } {
  const seiten: string[] = [];
  return {
    seiten,
    async ausHtml(html: string): Promise<Buffer> {
      seiten.push(html);
      return Buffer.from("%PDF-1.7 Test");
    },
    async schliesse(): Promise<void> {},
  };
}

/** Prüfer, der immer dieselbe Antwort gibt und sich wie die echte KI ausweist. */
export const festerPruefer = (antwort: KiBewertung, nachher: KiBewertung = antwort): AnzeigenPruefer => ({
  name: "claude",
  async pruefe(eingabe): Promise<PruefErgebnis> {
    return {
      ok: true,
      bewertung: eingabe.zweck === "nachher_check" ? nachher : antwort,
      lauf: {
        modell: "claude-opus-5-5",
        verbrauch: { eingabeTokens: 25_000, ausgabeTokens: 4_000, cacheLeseTokens: 0, cacheSchreibTokens: 0 },
        kostenUsd: 0.18,
        dauerMs: 12,
        stopReason: "end_turn",
      },
    };
  },
});

export interface BauOptionen {
  ordner: string;
  pruefer?: AnzeigenPruefer;
  schreiber?: AnzeigenSchreiber;
  checksProStunde?: number;
  abrufer?: AnzeigenAbrufer;
  abrufeProStunde?: number;
  exposePreisEur?: number;
  pdf?: PdfErzeuger;
}

/** Baut die App mit einer Datenbank im Arbeitsspeicher und Attrappen für alles, was nach außen ginge. */
export function baueApp(o: BauOptionen) {
  const checksProStunde = o.checksProStunde ?? 50;
  const abrufeProStunde = o.abrufeProStunde ?? 10;
  const konfig: Konfig = {
    host: "127.0.0.1",
    port: 0,
    basisUrl: "http://127.0.0.1:8810",
    datenOrdner: o.ordner,
    demoOrdner: DEMO,
    modell: "test",
    apiSchluesselDa: false,
    checksProStunde,
    abrufeProStunde,
    exposePreisEur: o.exposePreisEur ?? 0,
    gewichte: ladeGewichte(),
  };
  const db = oeffneDb(":memory:");
  saeeDemoDaten(db);
  const ereignisse: { ereignis: string; daten?: Record<string, unknown> }[] = [];
  const pdf = o.pdf ?? falschesPdf();
  const teile: AppTeile = {
    db,
    konfig,
    pruefer: o.pruefer ?? demoPruefer(),
    schreiber: o.schreiber ?? demoSchreiber(),
    mailer: erstellePostfachMailer(db),
    pdf,
    log: (ereignis, daten) => {
      ereignisse.push({ ereignis, daten });
    },
    geheimnis: holeGeheimnis(db),
    begrenzer: new Mengenbegrenzer(checksProStunde, 3_600_000),
    abrufer: o.abrufer ?? falscherAbrufer(),
    abrufBegrenzer: new Mengenbegrenzer(abrufeProStunde, 3_600_000),
  };
  return { app: erstelleApp(teile), db, ereignisse, konfig, teile };
}

export type TestApp = ReturnType<typeof baueApp>["app"];

/** Holt eine Seite und liefert Cookie und Formular-Token, wie ein Browser sie hätte. */
export async function besuche(app: TestApp, pfad = "/", cookie?: string) {
  const res = await app.request(pfad, cookie ? { headers: { cookie } } : undefined);
  const html = await res.text();
  const neue = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .join("; ");
  const cookies = [cookie, neue].filter(Boolean).join("; ");
  const token = /name="_t" value="([0-9a-f]{64})"/.exec(html)?.[1] ?? "";
  return { res, html, cookies, token };
}

export function formular(
  felder: Record<string, string>,
  bilder: { name: string; daten: Buffer; typ: string }[] = [],
): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(felder)) f.set(k, v);
  for (const b of bilder) f.append("bilder", new File([new Uint8Array(b.daten)], b.name, { type: b.typ }));
  return f;
}
