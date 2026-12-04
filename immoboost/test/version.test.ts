import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { datumDeutsch, ladeVersionsStand, leseBloecke, leseChangelog, leseZeile, versionsStand } from "../src/version.js";
import { STAND } from "../src/views/layout.js";
import { baueApp, WURZEL } from "./hilfe.js";

let ordner: string;
beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-version-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

const BEISPIEL = `# Changelog

Vorspann, der zu keiner Version gehört.

## 0.2.0 - 2026-12-03 (Phase 2, noch nicht veröffentlicht)

- Erster Punkt mit **Fettdruck** und \`Code\`.
- Zweiter Punkt mit <script>alert(1)</script> und [Link](https://example.org).

Ein Absatz über
zwei Zeilen.

### Unterpunkt

## 0.1.0

- Ohne Datum.
`;

describe("Changelog einlesen", () => {
  it("liest Versionen in der Reihenfolge der Datei, mit Datum und Zusatz", () => {
    const v = leseChangelog(BEISPIEL);
    expect(v.map((x) => x.version)).toEqual(["0.2.0", "0.1.0"]);
    expect(v[0]).toMatchObject({ datum: "2026-12-03", zusatz: "Phase 2, noch nicht veröffentlicht" });
    expect(v[1]).toMatchObject({ datum: null, zusatz: "" });
    // Was vor der ersten Version steht, gehört zu keiner.
    expect(JSON.stringify(v)).not.toContain("Vorspann");
  });

  it("kennt Listen, Absätze, Überschriften, Fettdruck und Code, sonst nichts", () => {
    const [neu] = leseChangelog(BEISPIEL);
    expect(neu!.bloecke.map((b) => b.art)).toEqual(["liste", "absatz", "ueberschrift"]);
    const liste = neu!.bloecke[0]!;
    expect(liste.art === "liste" && liste.punkte).toHaveLength(2);
    expect(liste.art === "liste" && liste.punkte[0]).toEqual([
      { art: "text", text: "Erster Punkt mit " },
      { art: "fett", text: "Fettdruck" },
      { art: "text", text: " und " },
      { art: "code", text: "Code" },
      { art: "text", text: "." },
    ]);
    // Alles andere bleibt Text: kein Link, kein HTML.
    expect(liste.art === "liste" && liste.punkte[1]).toEqual([
      { art: "text", text: "Zweiter Punkt mit <script>alert(1)</script> und [Link](https://example.org)." },
    ]);
    expect(neu!.bloecke[1]).toEqual({ art: "absatz", teile: [{ art: "text", text: "Ein Absatz über zwei Zeilen." }] });
  });

  it("liest einzelne Zeilen und Blöcke", () => {
    expect(leseZeile("ohne alles")).toEqual([{ art: "text", text: "ohne alles" }]);
    expect(leseZeile("`a` **b**")).toEqual([
      { art: "code", text: "a" },
      { art: "text", text: " " },
      { art: "fett", text: "b" },
    ]);
    // Code im Fettdruck bleibt Code, der Rest bleibt fett. Keine Rückstriche im Text.
    expect(leseZeile("**Alle Seiten unter `/pruefer` liegen hinter der Anmeldung.**")).toEqual([
      { art: "fett", text: "Alle Seiten unter " },
      { art: "code", text: "/pruefer" },
      { art: "fett", text: " liegen hinter der Anmeldung." },
    ]);
    expect(leseBloecke("# Titel\n\n- eins\n- zwei\n\nText")).toEqual([
      { art: "ueberschrift", stufe: 1, teile: [{ art: "text", text: "Titel" }] },
      { art: "liste", punkte: [[{ art: "text", text: "eins" }], [{ art: "text", text: "zwei" }]] },
      { art: "absatz", teile: [{ art: "text", text: "Text" }] },
    ]);
    expect(datumDeutsch("2026-12-03")).toBe("03.12.2026");
  });

  it("liest den echten Changelog: neueste Version oben, passend zur package.json", () => {
    const versionen = leseChangelog(readFileSync(path.join(WURZEL, "CHANGELOG.md"), "utf8"));
    const paket = JSON.parse(readFileSync(path.join(WURZEL, "package.json"), "utf8")) as { version: string };
    expect(versionen.length).toBeGreaterThanOrEqual(5);
    expect(versionen[0]!.version).toBe(paket.version);
    expect(versionen[0]!.datum).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(versionen.every((v) => v.bloecke.length > 0)).toBe(true);
  });
});

describe("Versions-Stand", () => {
  it("baut die Zeile aus Version, Commit und Datum", () => {
    writeFileSync(path.join(ordner, "package.json"), JSON.stringify({ version: "0.2.0" }));
    writeFileSync(path.join(ordner, "CHANGELOG.md"), BEISPIEL);
    const s = ladeVersionsStand({ wurzel: ordner, commit: "abc1234" });
    expect(s).toMatchObject({ version: "0.2.0", commit: "abc1234", datum: "03.12.2026", zeile: "v0.2.0 · abc1234 · 03.12.2026" });
  });

  it("schreibt ohne Git „lokal“ und kommt ohne Changelog aus", () => {
    // Der Ordner ist kein Git-Repo und liegt in keinem.
    writeFileSync(path.join(ordner, "package.json"), JSON.stringify({ version: "9.9.9" }));
    const s = ladeVersionsStand({ wurzel: ordner });
    expect(s.commit).toBe("lokal");
    expect(s.zeile).toBe("v9.9.9 · lokal");
    expect(s.versionen).toEqual([]);
  });
});

describe("Seite /version und Vermerk im Fuß", () => {
  it("zeigt im Fuß jeder Seite die Versionszeile mit Link auf /version", async () => {
    const { app } = baueApp({ ordner });
    const zeile = versionsStand().zeile;
    expect(zeile).toMatch(/^v\d+\.\d+\.\d+ · ([0-9a-f]{4,40}|lokal) · \d\d\.\d\d\.\d{4}$/);
    for (const pfad of ["/", "/postfach", "/anmelden", "/version", "/gibt-es-nicht"]) {
      const html = await (await app.request(pfad)).text();
      expect(html).toContain(`<a href="/version" title="Versionen und Änderungen">${zeile}</a>`);
    }
  });

  it("listet alle Versionen aus dem Changelog, die neueste zuerst", async () => {
    const { app } = baueApp({ ordner });
    const res = await app.request("/version");
    expect(res.status).toBe(200);
    const html = await res.text();
    const stand = versionsStand();
    const stellen = stand.versionen.map((v) => html.indexOf(`<h2>Version ${v.version}</h2>`));
    expect(stellen.every((s) => s > 0)).toBe(true);
    expect([...stellen].sort((a, b) => a - b)).toEqual(stellen);
    expect(html).toContain(`id="v${stand.version}"`);
    expect(html).toContain("läuft gerade");
    // Fettdruck und Code aus der Datei kommen als Auszeichnung an, HTML aus der Datei nie als Markup.
    expect(html).toContain("<code>pdf-lib</code>");
    expect(html).toContain("<strong>");
    expect(html).not.toContain("**");
    expect(html).not.toContain("`");
  });

  it("maskiert HTML aus einer Markdown-Datei", async () => {
    const { Textseite } = await import("../src/views/version.js");
    const seite = Textseite({ titel: "Probe", bloecke: leseBloecke("# Probe\n\n- <img src=x onerror=alert(1)> **fett <b>**") });
    const html = await Promise.resolve(seite.toString());
    // Das Logo im Kopf ist ein Bild. Aus der Markdown-Datei darf keines entstehen.
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("<strong>fett &lt;b&gt;</strong>");
  });

  it("zeigt die Bildnachweise als Seite", async () => {
    const { app } = baueApp({ ordner });
    const html = await (await app.request("/bildnachweise")).text();
    expect(html).toContain("Bildnachweise und Schriften</h1>");
    expect(html).toContain("Pixabay 794364");
    expect(html).toContain("SIL Open Font License");
    expect(html).toContain("mit Google Gemini");
  });
});

describe("Statische Dateien", () => {
  it("liefert Stile, Schriften und die zwei Fotos der Startseite, sonst nichts", async () => {
    const { app } = baueApp({ ordner });
    const erwartet: Record<string, string> = {
      "stil.css": "text/css; charset=utf-8",
      "fonts/fraunces-latin.woff2": "font/woff2",
      "fonts/nunito-sans-latin.woff2": "font/woff2",
      "fonts/caveat-latin.woff2": "font/woff2",
      "img/haus-vorher.jpg": "image/jpeg",
      "img/haus-nachher.jpg": "image/jpeg",
      "favicon.svg": "image/svg+xml",
    };
    for (const [pfad, typ] of Object.entries(erwartet)) {
      const res = await app.request(`/static/${pfad}`);
      expect(res.status, pfad).toBe(200);
      expect(res.headers.get("content-type"), pfad).toBe(typ);
      expect((await res.arrayBuffer()).byteLength, pfad).toBeGreaterThan(100);
    }
    for (const pfad of ["druck.css", "fonts/gibt-es-nicht.woff2", "..%2Fserver.ts", "fonts/..%2F..%2Fserver.ts", "constructor", "img/"]) {
      expect((await app.request(`/static/${pfad}`)).status, pfad).toBe(404);
    }
  });

  it("lädt keine Schrift und kein Bild von einem fremden Server", async () => {
    const { app } = baueApp({ ordner });
    const css = await (await app.request(`/static/stil.css?v=${STAND}`)).text();
    const adressen = [...css.matchAll(/url\(([^)]+)\)/g)].map((t) => t[1]!.replace(/["']/g, ""));
    expect(adressen.length).toBeGreaterThanOrEqual(3);
    for (const a of adressen) expect(a.startsWith("/static/fonts/") || a.startsWith("data:image/svg+xml")).toBe(true);
    const start = await (await app.request("/")).text();
    expect(start).not.toMatch(/(src|href)="(https?:)?\/\//);
  });
});
