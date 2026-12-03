import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { erstelleAbrufer, KENNUNG } from "../src/anzeige/abruf.js";
import { nachgebauteSeite } from "./anzeigenseite.js";
import { WURZEL } from "./hilfe.js";

const LINK = "https://www.kleinanzeigen.de/s-anzeige/helles-reihenhaus/1234567890-208-3744";
const BILD1 = "https://img.kleinanzeigen.de/api/v1/prod-ads/images/ab/eins?rule=$_59.JPG";
const BILD2 = "https://img.kleinanzeigen.de/api/v1/prod-ads/images/cd/zwei?rule=$_59.JPG";
const jpg = readFileSync(path.join(WURZEL, "demo", "bilder", "01-aussen.jpg"));

interface Aufruf {
  adresse: string;
  init: RequestInit;
}

function falschesNetz(antworten: Record<string, () => Response>) {
  const aufrufe: Aufruf[] = [];
  const holen = async (adresse: string, init: RequestInit): Promise<Response> => {
    aufrufe.push({ adresse, init });
    const antwort = antworten[adresse];
    if (!antwort) throw new Error(`unerwarteter Abruf: ${adresse}`);
    return antwort();
  };
  return { holen, aufrufe };
}

const html = (inhalt: string, status = 200) => () => new Response(inhalt, { status, headers: { "content-type": "text/html" } });
const bild = () => new Response(new Uint8Array(jpg), { status: 200, headers: { "content-type": "image/jpeg" } });

describe("Einzelabruf", () => {
  it("holt die Seite und die Bilder, mit ehrlicher Kennung und ohne Cookies", async () => {
    const { holen, aufrufe } = falschesNetz({ [LINK]: html(nachgebauteSeite([BILD1, BILD2])), [BILD1]: bild, [BILD2]: bild });
    const r = await erstelleAbrufer(holen).hole(LINK + "?utm=1");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.anzeige.titel).toBe("Helles Reihenhaus mit Garten");
    expect(r.bilder).toHaveLength(2);
    expect(aufrufe.map((a) => a.adresse)).toEqual([LINK, BILD1, BILD2]);
    for (const a of aufrufe) {
      const kopf = new Headers(a.init.headers);
      expect(kopf.get("user-agent")).toBe(KENNUNG);
      expect(kopf.has("cookie")).toBe(false);
    }
    expect(aufrufe[0]!.init.redirect).toBe("manual");
  });

  it("ruft für einen Link, der keine Anzeige ist, gar nichts ab", async () => {
    const { holen, aufrufe } = falschesNetz({});
    const r = await erstelleAbrufer(holen).hole("https://www.example.org/s-anzeige/haus/1-2-3");
    expect(r).toEqual({ ok: false, grund: "kein_anzeigen_link" });
    expect(aufrufe).toHaveLength(0);
  });

  it("meldet 'nicht gefunden' für gelöschte Anzeigen", async () => {
    const { holen } = falschesNetz({ [LINK]: html("weg", 404) });
    expect(await erstelleAbrufer(holen).hole(LINK)).toEqual({ ok: false, grund: "nicht_gefunden" });
  });

  it("bricht bei einer Sperre ab und versucht es nicht noch einmal", async () => {
    const { holen, aufrufe } = falschesNetz({ [LINK]: html("Zugriff verweigert", 403) });
    expect(await erstelleAbrufer(holen).hole(LINK)).toEqual({ ok: false, grund: "gesperrt" });
    expect(aufrufe).toHaveLength(1);
  });

  it("meldet 'nicht lesbar', wenn statt der Anzeige eine andere Seite kommt", async () => {
    const { holen } = falschesNetz({ [LINK]: html("<html><body>Bitte bestätigen Sie, dass Sie kein Roboter sind</body></html>") });
    expect(await erstelleAbrufer(holen).hole(LINK)).toEqual({ ok: false, grund: "nicht_lesbar" });
  });

  it("folgt einer Umleitung nur zu einer anderen Anzeige bei Kleinanzeigen", async () => {
    const neu = "https://www.kleinanzeigen.de/s-anzeige/neuer-name/1234567890-208-3744";
    const um = (ziel: string) => () => new Response(null, { status: 301, headers: { location: ziel } });
    const innen = falschesNetz({ [LINK]: um(neu), [neu]: html(nachgebauteSeite()) });
    expect((await erstelleAbrufer(innen.holen).hole(LINK)).ok).toBe(true);

    const aussen = falschesNetz({ [LINK]: um("https://evil.example/s-anzeige/x/1-2-3") });
    expect(await erstelleAbrufer(aussen.holen).hole(LINK)).toEqual({ ok: false, grund: "nicht_gefunden" });
    expect(aussen.aufrufe).toHaveLength(1);
  });

  it("überspringt Bilder, die nicht ladbar sind, und holt höchstens 20", async () => {
    const viele = Array.from({ length: 25 }, (_, i) => `https://img.kleinanzeigen.de/api/v1/prod-ads/images/aa/bild${i}?rule=$_59.JPG`);
    const antworten: Record<string, () => Response> = { [LINK]: html(nachgebauteSeite(viele)) };
    viele.forEach((u, i) => (antworten[u] = i === 0 ? () => new Response("nein", { status: 404 }) : bild));
    const { holen, aufrufe } = falschesNetz(antworten);
    const r = await erstelleAbrufer(holen).hole(LINK);
    expect(r.ok && r.bilder.length).toBe(19);
    expect(aufrufe).toHaveLength(21);
  });

  it("meldet einen Netzfehler, ohne abzustürzen", async () => {
    const holen = async (): Promise<Response> => {
      throw new TypeError("fetch failed");
    };
    expect(await erstelleAbrufer(holen).hole(LINK)).toEqual({ ok: false, grund: "netz" });
  });
});
