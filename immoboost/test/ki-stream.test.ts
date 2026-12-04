import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it } from "vitest";
import { erstelleClaudePruefer, erstelleClaudeSchreiber } from "../src/ki/claude.js";
import type { KiTeilstand } from "../src/ki/teilstand.js";
import { demo, demoAntwort, demoNeueAnzeige } from "./hilfe.js";

// Streaming und Abbruch am echten SDK (AK26, AK29). Die Gegenstelle ist ein lokaler Server, der die
// Ereignisse der Schnittstelle nachspielt. Kein Aufruf verlässt den Rechner, kein Aufruf kostet etwas.

interface Gegenstelle {
  url: string;
  /** Erfüllt sich, sobald der Client die Verbindung geschlossen hat. */
  geschlossen: Promise<void>;
  anfragen: { pfad: string; body: Record<string, unknown> }[];
}

let server: Server | null = null;
afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((fertig) => (server ? server.close(() => fertig()) : fertig()));
  server = null;
});

const ereignis = (typ: string, daten: Record<string, unknown>): string => `event: ${typ}\ndata: ${JSON.stringify({ type: typ, ...daten })}\n\n`;

const START = ereignis("message_start", {
  message: {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 6096, output_tokens: 1 },
  },
});
const BLOCK = ereignis("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
const stueck = (text: string): string => ereignis("content_block_delta", { index: 0, delta: { type: "text_delta", text } });
const ENDE =
  ereignis("content_block_stop", { index: 0 }) +
  ereignis("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 4857 } }) +
  ereignis("message_stop", {});

/** Startet die Gegenstelle. sende bekommt die Antwort und entscheidet, was wann kommt. */
async function starte(sende: (res: ServerResponse) => void | Promise<void>): Promise<Gegenstelle> {
  const anfragen: Gegenstelle["anfragen"] = [];
  let zu = (): void => {};
  const geschlossen = new Promise<void>((f) => (zu = f));
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const teile: Buffer[] = [];
    req.on("data", (t: Buffer) => teile.push(t));
    req.on("end", () => {
      anfragen.push({ pfad: req.url ?? "", body: JSON.parse(Buffer.concat(teile).toString("utf8")) as Record<string, unknown> });
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", "request-id": "req_test" });
      void sende(res);
    });
    res.on("close", () => zu());
  });
  const port = await new Promise<number>((f) => server!.listen(0, "127.0.0.1", () => f((server!.address() as AddressInfo).port)));
  return { url: `http://127.0.0.1:${port}`, geschlossen, anfragen };
}

const client = (g: Gegenstelle): Anthropic => new Anthropic({ apiKey: "nur-im-test-kein-echter-schluessel", baseURL: g.url, maxRetries: 0 });
const eingabe = { text: demo.text, bilder: [], marktband: null, istDemo: false, zweck: "gratis_check" as const };
const pause = (ms: number): Promise<void> => new Promise((f) => setTimeout(f, ms));

describe("AK26 der KI-Aufruf wird gestreamt", () => {
  it("meldet Bereich für Bereich, während die Antwort entsteht, und liefert am Ende die geprüfte Bewertung", async () => {
    const text = JSON.stringify(demoAntwort);
    const g = await starte(async (res) => {
      res.write(START + BLOCK);
      // Die Antwort kommt in Stücken von 180 Zeichen, mitten durch Schlüssel und Zitate.
      for (let i = 0; i < text.length; i += 180) {
        res.write(stueck(text.slice(i, i + 180)));
        await pause(1);
      }
      res.end(ENDE);
    });
    const staende: KiTeilstand[] = [];
    const r = await erstelleClaudePruefer("claude-opus-5-5", client(g)).pruefe(eingabe, { melde: (k) => staende.push(k) });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.bewertung).toEqual(demoAntwort);
    // Der Verbrauch kommt aus den Meldungen des Streams.
    expect(r.lauf).toMatchObject({ modell: "claude-opus-5-5", stopReason: "end_turn", verbrauch: { eingabeTokens: 6096, ausgabeTokens: 4857 } });
    expect(r.lauf.kostenUsd).toBeCloseTo((6096 * 4 + 4857 * 20) / 1_000_000, 6);

    // Unterwegs: Die Zahl der fertigen Bereiche steigt von 0 auf 8 und geht nie zurück.
    const fertig = staende.flatMap((k) => (k.art === "bewertung" ? [k.fertig] : []));
    expect(fertig.length).toBeGreaterThan(8);
    expect(fertig[0]).toBe(0);
    expect(fertig.at(-1)).toBe(8);
    for (let i = 1; i < fertig.length; i++) expect(fertig[i]!).toBeGreaterThanOrEqual(fertig[i - 1]!);
    expect(new Set(fertig)).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]));
    // Gemeldet wird nur der Stand, nie ein Urteil.
    expect(JSON.stringify(staende)).not.toMatch(/punkte|hebel|begruendung|kurzurteil/);

    // Die Anfrage ist ein gestreamter Aufruf mit festem Schema.
    expect(g.anfragen).toHaveLength(1);
    expect(g.anfragen[0]!.pfad).toContain("/v1/messages");
    expect(g.anfragen[0]!.body).toMatchObject({ stream: true, model: "claude-opus-5-5", output_config: { effort: "medium" } });
  });

  it("meldet bei der neuen Anzeige die Länge des Titels und die Absätze", async () => {
    const text = JSON.stringify(demoNeueAnzeige);
    const g = await starte((res) => {
      res.write(START + BLOCK);
      for (let i = 0; i < text.length; i += 90) res.write(stueck(text.slice(i, i + 90)));
      res.end(ENDE);
    });
    const staende: KiTeilstand[] = [];
    const r = await erstelleClaudeSchreiber("claude-opus-5-5", client(g)).schreibe(
      { text: demo.text, eckdaten: demoAntwort.eckdaten, bereiche: [], bilder: [], bildAnzahl: 0, istDemo: false },
      { melde: (k) => staende.push(k) },
    );
    expect(r.ok && r.anzeige).toEqual(demoNeueAnzeige);
    const letzter = staende.at(-1);
    expect(letzter).toEqual({ art: "anzeige", titelZeichen: demoNeueAnzeige.titel.length, absaetze: demoNeueAnzeige.absaetze.length });
  });

  it("meldet eine abgeschnittene oder kaputte Antwort als ungültig, statt ein halbes Ergebnis zu liefern", async () => {
    const g = await starte((res) => {
      res.write(START + BLOCK + stueck('{"eckdaten":{"titel":"Haus"'));
      res.end(
        ereignis("content_block_stop", { index: 0 }) +
          ereignis("message_delta", { delta: { stop_reason: "max_tokens", stop_sequence: null }, usage: { output_tokens: 16000 } }) +
          ereignis("message_stop", {}),
      );
    });
    const r = await erstelleClaudePruefer("claude-opus-5-5", client(g)).pruefe(eingabe);
    expect(r).toMatchObject({ ok: false, grund: "ungueltig", lauf: { stopReason: "max_tokens" } });
  });
});

describe("AK29 ein hängender KI-Aufruf lässt sich abbrechen", () => {
  it("beendet die Verbindung binnen 2 Sekunden und hält die Kosten bis zum Abbruch fest", async () => {
    const teiltext = '{"eckdaten":{"titel":"Freistehendes Einfamilienhaus","ort":"Erfurt","preis_eur":485000},"bereiche":[{"bereich":"titel","punkte":3';
    // Die Gegenstelle schickt den Anfang und antwortet dann nie wieder.
    const g = await starte((res) => {
      res.write(START + BLOCK + stueck(teiltext));
    });
    const abbruch = new AbortController();
    const staende: KiTeilstand[] = [];
    const start = Date.now();
    const lauf = erstelleClaudePruefer("claude-opus-5-5", client(g)).pruefe(eingabe, { signal: abbruch.signal, melde: (k) => staende.push(k) });
    // Warten, bis der Teiltext angekommen ist, dann abbrechen.
    while (staende.length === 0 && Date.now() - start < 3000) await pause(10);
    expect(staende.at(-1)).toMatchObject({ art: "bewertung", fertig: 0, aktuell: "titel", erkannt: ["Ort", "Preis"] });
    const abgebrochenUm = Date.now();
    abbruch.abort();

    const r = await lauf;
    expect(Date.now() - abgebrochenUm).toBeLessThan(2000);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.grund).toBe("abgebrochen");
    // Eingabe gemessen (erste Meldung des Streams), Ausgabe aus dem Teiltext geschätzt, Kosten berechnet.
    expect(r.lauf).toMatchObject({ modell: "claude-opus-5-5", stopReason: "abgebrochen" });
    expect(r.lauf!.verbrauch.eingabeTokens).toBe(6096);
    expect(r.lauf!.verbrauch.ausgabeTokens).toBe(Math.ceil(teiltext.length / 3));
    expect(r.lauf!.kostenUsd).toBeGreaterThan(0.024);
    // Die Verbindung ist wirklich zu: Die Gegenstelle merkt es.
    await expect(Promise.race([g.geschlossen.then(() => "zu"), pause(2000).then(() => "offen")])).resolves.toBe("zu");
  });

  it("startet gar nicht erst, wenn der Abbruch schon da ist, und hängt nicht, wenn die Gegenstelle nie antwortet", async () => {
    const g = await starte(() => undefined);
    const vorher = new AbortController();
    vorher.abort();
    const sofort = await erstelleClaudePruefer("claude-opus-5-5", client(g)).pruefe(eingabe, { signal: vorher.signal });
    expect(sofort).toMatchObject({ ok: false, grund: "abgebrochen", lauf: { stopReason: "abgebrochen", verbrauch: { eingabeTokens: 0, ausgabeTokens: 0 } } });

    // Verbunden, aber noch kein einziges Ereignis: Auch dann endet der Aufruf mit dem Abbruch.
    const abbruch = new AbortController();
    const lauf = erstelleClaudeSchreiber("claude-opus-5-5", client(g)).schreibe(
      { text: demo.text, eckdaten: demoAntwort.eckdaten, bereiche: [], bilder: [], bildAnzahl: 0, istDemo: false },
      { signal: abbruch.signal },
    );
    await pause(150);
    const start = Date.now();
    abbruch.abort();
    expect(await lauf).toMatchObject({ ok: false, grund: "abgebrochen" });
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
