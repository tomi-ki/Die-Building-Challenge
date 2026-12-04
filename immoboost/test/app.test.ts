import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AnzeigenAbrufer } from "../src/anzeige/abruf.js";
import { leseAnzeigenSeite } from "../src/anzeige/kleinanzeigen.js";
import { filtereBereiche } from "../src/domain/belege.js";
import type { AnzeigenPruefer } from "../src/ki/pruefer.js";
import { pruefeForm } from "../src/ki/schema.js";
import { BEISPIEL } from "../src/views/landing.js";
import { nachgebauteSeite } from "./anzeigenseite.js";
import { baueApp, besuche, DEMO, demo, demoAntwort, falscherAbrufer, festerPruefer, formular } from "./hilfe.js";

let ordner: string;

function baue(
  pruefer?: AnzeigenPruefer,
  checksProStunde = 50,
  abrufer: AnzeigenAbrufer = falscherAbrufer(),
  abrufeProStunde = 10,
) {
  return baueApp({ ordner, pruefer, checksProStunde, abrufer, abrufeProStunde });
}

beforeEach(() => {
  ordner = mkdtempSync(path.join(tmpdir(), "immoboost-test-"));
});
afterEach(() => {
  rmSync(ordner, { recursive: true, force: true });
});

describe("Demo-Daten", () => {
  it("die feste Demo-Antwort besteht Formprüfung und Belegprüfung in allen 8 Bereichen", () => {
    expect(pruefeForm(demoAntwort)).toEqual([]);
    const r = filtereBereiche(demoAntwort.bereiche, { text: demo.text, bildAnzahl: demo.bilder.length });
    expect(r.verworfen).toEqual([]);
    for (const b of r.gueltig) {
      const original = demoAntwort.bereiche.find((x) => x.bereich === b.bereich)!;
      expect(b.belege).toHaveLength(original.belege.length);
    }
  });
});

describe("AK1 Landingpage", () => {
  it("zeigt Versprechen, Ehrlichkeitssatz und Formular", async () => {
    const { app } = baue();
    const { res, html, token } = await besuche(app);
    expect(res.status).toBe(200);
    expect(html).toContain("Anzeige kostenlos prüfen");
    expect(html).toContain("Bessere Anzeige, keine Verkaufsgarantie.");
    expect(html).toContain("Für alle, die selbst verkaufen");
    // Die Hauptzeile steht wörtlich da, die zweite Hälfte in einem eigenen <span>.
    expect(html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ")).toContain(
      "Bessere Immobilienanzeigen für private Verkäufer. Mit Punktzahl statt Bauchgefühl.",
    );
    // Der Check läuft ohne E-Mail: Das Formular der Startseite fragt keine ab.
    expect(html).not.toContain('type="email"');
    expect(html).toContain("ohne Anmeldung, ohne E-Mail");
    // Drei Preisstufen, und kein Werben gegen den Makler: Er ist der Vertriebsweg.
    for (const preis of ["0 €", "15 €", "300 €"]) expect(html).toContain(`<div class="betrag">${preis}</div>`);
    expect(html.toLowerCase()).not.toContain("ohne makler");
    // Der Entwurf versprach Zahlen, die die Demo nicht misst. Auf der Seite stehen die gemessenen.
    expect(html).not.toContain("Score 28");
    expect(html).toContain(`${BEISPIEL.vorher.score} von 100`);
    expect(html).toContain(`${BEISPIEL.nachher.score} von 100`);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
  });
});

describe("AK2 Makler-Kennung", () => {
  it("merkt sich den Makler aus ?m= und speichert ihn am Vorgang", async () => {
    const { app, db } = baue();
    const { html, cookies, token } = await besuche(app, "/?m=demo-makler");
    expect(html).toContain("Maria Beispiel");
    expect(cookies).toContain("ib_m=demo-makler");
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: demo.link, text: "" }),
    });
    expect(res.status).toBe(303);
    const zeile = db.prepare("SELECT makler_kennung FROM vorgang").get() as { makler_kennung: string };
    expect(zeile.makler_kennung).toBe("demo-makler");
  });

  it("ignoriert eine unbekannte Kennung", async () => {
    const { app } = baue();
    const { html, cookies } = await besuche(app, "/?m=gibt-es-nicht");
    expect(html).not.toContain("Empfohlen von");
    expect(cookies).not.toContain("ib_m=");
  });
});

describe("AK3 Eingabe", () => {
  it("lädt für den Link der Beispiel-Anzeige die Demo-Daten", async () => {
    const { app, db } = baue();
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: demo.link + "/?utm=x", text: "" }),
    });
    expect(res.status).toBe(303);
    const a = db.prepare("SELECT quelle, rohtext FROM anzeige").get() as { quelle: string; rohtext: string };
    expect(a.quelle).toBe("demo");
    expect(a.rohtext).toBe(demo.text);
    expect((db.prepare("SELECT COUNT(*) AS n FROM bild").get() as { n: number }).n).toBe(demo.bilder.length);
  });

  it("ruft die eigene Anzeige nach dem Häkchen genau einmal ab und prüft sie", async () => {
    const link = "https://www.kleinanzeigen.de/s-anzeige/helles-reihenhaus/1234567890-208-3744";
    const jpg = readFileSync(path.join(DEMO, "bilder", "01-aussen.jpg"));
    const abrufer = falscherAbrufer({
      ok: true,
      link,
      anzeige: leseAnzeigenSeite(nachgebauteSeite())!,
      bilder: [jpg, Buffer.from("kein bild"), jpg],
    });
    const { app, db, ereignisse } = baue(festerPruefer(demoAntwort), 50, abrufer);
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: link + "?utm=1", text: "", eigene: "ja" }),
    });
    expect(res.status).toBe(303);
    expect(abrufer.aufrufe).toEqual([link + "?utm=1"]);
    const a = db.prepare("SELECT quelle, link, rohtext FROM anzeige").get() as { quelle: string; link: string; rohtext: string };
    expect(a.quelle).toBe("link");
    expect(a.link).toBe(link);
    expect(a.rohtext).toContain("Helles Reihenhaus mit Garten");
    expect(a.rohtext).toContain("Wohnfläche: 118 m²");
    // Das kaputte Bild wird übersprungen, die zwei echten bleiben.
    expect((db.prepare("SELECT COUNT(*) AS n FROM bild").get() as { n: number }).n).toBe(2);
    expect(ereignisse.find((e) => e.ereignis === "abruf")?.daten).toEqual({ ok: true, grund: null, bilder: 3 });
  });

  it("ruft ohne das Häkchen 'meine eigene Anzeige' nichts ab", async () => {
    const abrufer = falscherAbrufer();
    const { app, db } = baue(undefined, 50, abrufer);
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "https://www.kleinanzeigen.de/s-anzeige/haus/1234567890-208-1", text: "" }),
    });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("dass es Ihre eigene Anzeige ist");
    expect(abrufer.aufrufe).toHaveLength(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM vorgang").get() as { n: number }).n).toBe(0);
  });

  it("ruft Links, die keine Kleinanzeige sind, nie ab", async () => {
    const abrufer = falscherAbrufer();
    const { app } = baue(undefined, 50, abrufer);
    const { cookies, token } = await besuche(app);
    for (const link of ["https://www.example.org/haus", "https://www.kleinanzeigen.de/s-haus-kaufen/erfurt/c208", "http://127.0.0.1:8810/"]) {
      const res = await app.request("/pruefen", {
        method: "POST",
        headers: { cookie: cookies },
        body: formular({ _t: token, link, text: "", eigene: "ja" }),
      });
      expect(res.status).toBe(422);
      expect(await res.text()).toContain("kein Link zu einer Anzeige auf kleinanzeigen.de");
    }
    expect(abrufer.aufrufe).toHaveLength(0);
  });

  it("zeigt bei einer Sperre den Fehler am Schritt und führt zur Texteingabe, in der der Link noch steht (AK28)", async () => {
    const link = "https://www.kleinanzeigen.de/s-anzeige/haus/1234567890-208-1";
    const abrufer = falscherAbrufer({ ok: false, grund: "gesperrt" });
    const { app, db } = baue(undefined, 50, abrufer);
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link, text: "", eigene: "ja" }),
    });
    // Der Aufruf antwortet sofort. Der Abruf läuft im Hintergrund und scheitert am Schritt "Anzeige lesen".
    expect(res.status).toBe(303);
    const ziel = res.headers.get("location")!;
    const html = await (await app.request(ziel)).text();
    expect(html).toContain("Wir umgehen solche Sperren nicht");
    expect(html).toContain("Text und Fotos selbst einfügen");
    expect(html).toMatch(/class="lauf-schritt ist-fertig" data-schritt="link"/);
    expect(html).toMatch(/class="lauf-schritt ist-fehler" data-schritt="lesen"/);
    expect(html).not.toContain("von 100");
    expect(db.prepare("SELECT zustand, fehler FROM vorgang").get()).toEqual({ zustand: "kein_ergebnis", fehler: "abruf_gesperrt" });
    expect((db.prepare("SELECT COUNT(*) AS n FROM bewertung").get() as { n: number }).n).toBe(0);
    // Der Weg zurück: Der Link steht noch im Formular, die Texteingabe ist aufgeklappt.
    const zurueck = /href="(\/\?aus=[A-Za-z0-9_-]{22})#pruefen"/.exec(html)![1]!;
    const formularSeite = await (await app.request(zurueck)).text();
    expect(formularSeite).toContain(`value="${link}"`);
    expect(formularSeite).toMatch(/<details class="selbst" open/);
  });

  it("begrenzt die Abrufe über alle Nutzer", async () => {
    const link = "https://www.kleinanzeigen.de/s-anzeige/haus/1234567890-208-1";
    const abrufer = falscherAbrufer({ ok: true, link, anzeige: leseAnzeigenSeite(nachgebauteSeite())!, bilder: [] });
    const { app } = baue(festerPruefer(demoAntwort), 50, abrufer, 2);
    const sende = async () => {
      const { cookies, token } = await besuche(app); // jedes Mal ein neuer Besucher
      return app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link, text: "", eigene: "ja" }) });
    };
    expect((await sende()).status).toBe(303);
    expect((await sende()).status).toBe(303);
    const dritte = await sende();
    expect(dritte.status).toBe(429);
    expect(await dritte.text()).toContain("schon viele Anzeigen abgerufen");
    expect(abrufer.aufrufe).toHaveLength(2);
  });

  it("ruft nichts ab, wenn der Verkäufer den Text selbst einfügt", async () => {
    const abrufer = falscherAbrufer();
    const { app, db } = baue(festerPruefer(demoAntwort), 50, abrufer);
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "https://www.kleinanzeigen.de/s-anzeige/haus/1234567890-208-1", text: demo.text, eigene: "ja" }),
    });
    expect(res.status).toBe(303);
    expect(abrufer.aufrufe).toHaveLength(0);
    expect((db.prepare("SELECT quelle FROM anzeige").get() as { quelle: string }).quelle).toBe("text");
  });

  it("verlangt mindestens 80 Zeichen Text", async () => {
    const { app } = baue();
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "", text: "Haus zu verkaufen" }),
    });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("mindestens 80 Zeichen");
  });

  it("lehnt eine Datei ab, die kein Bild ist, auch wenn sie .jpg heißt", async () => {
    const { app, db } = baue();
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "", text: demo.text }, [
        { name: "foto.jpg", daten: Buffer.from("<script>alert(1)</script>"), typ: "image/jpeg" },
      ]),
    });
    // Die Bilder prüft der Schritt "Fotos aufbereiten". Dort steht der Fehler, ein Ergebnis gibt es nicht.
    expect(res.status).toBe(303);
    const html = await (await app.request(res.headers.get("location")!)).text();
    expect(html).toContain("kein lesbares Bild");
    expect(html).toMatch(/class="lauf-schritt ist-fehler" data-schritt="fotos_aufbereiten"/);
    expect(html).toContain("Zurück zur Eingabe");
    expect(db.prepare("SELECT zustand, fehler FROM vorgang").get()).toEqual({ zustand: "kein_ergebnis", fehler: "bild_ungueltig" });
    expect((db.prepare("SELECT COUNT(*) AS n FROM bewertung").get() as { n: number }).n).toBe(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM bild").get() as { n: number }).n).toBe(0);
  });

  it("lehnt ein Formular ohne gültiges Token ab", async () => {
    const { app } = baue();
    const { cookies } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: "0".repeat(64), link: demo.link, text: "" }),
    });
    expect(res.status).toBe(403);
  });

  it("begrenzt die Zahl der Checks je Absender", async () => {
    const { app } = baue(undefined, 2);
    const { cookies, token } = await besuche(app);
    const sende = () =>
      app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link: demo.link, text: "" }) });
    expect((await sende()).status).toBe(303);
    expect((await sende()).status).toBe(303);
    expect((await sende()).status).toBe(429);
  });
});

describe("AK4-AK6 Gratis-Check", () => {
  it("zeigt Score, genau drei Hebel mit Beleg und sperrt den Rest", async () => {
    const { app, db } = baue();
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: demo.link, text: "" }),
    });
    const ziel = res.headers.get("location")!;
    expect(ziel).toMatch(/^\/v\/[A-Za-z0-9_-]{22}$/);
    const html = await (await app.request(ziel)).text();

    const b = db.prepare("SELECT score, hebel_json, gewichte_fassung, pruefer FROM bewertung").get() as {
      score: number; hebel_json: string; gewichte_fassung: string; pruefer: string;
    };
    expect(b.score).toBe(48);
    expect(JSON.parse(b.hebel_json)).toEqual(["titel", "unterlagen", "bildwelt"]);
    expect(b.gewichte_fassung).toBe("gleich-1");

    expect(html).toContain("Score 48 von 100");
    expect(html.match(/class="hebel-karte"/g)).toHaveLength(3);
    // 0.9.0: Belege stehen nach Art gebündelt, der Titel der Art einmal, die Funde als Marken daneben.
    expect(html).toMatch(/Aus Ihrer Anzeige\s*<\/span>\s*<ul class="zitate">\s*<li>„Freistehendes Einfamilienhaus mit Blick auf die Stadt“<\/li>/);
    expect(html).toMatch(/Fehlendes Foto\s*<\/span>\s*<ul class="chips chips-fehlt">[\s\S]*?<li>Küche<\/li>/);
    expect(html).not.toContain('<ul class="belege">');
    expect(html).toMatch(/class="aufwand aufwand-[123]"/);
    expect(html.match(/gesperrt\s*<\/span>/g)).toHaveLength(5);
    // Die Begründung eines gesperrten Bereichs steht nicht im HTML.
    expect(html).not.toContain("macht die Anzeige persönlich");
    expect(html).toContain("feste Beispielantwort");
    expect(html).toContain("3.464 € je m²");
    expect((db.prepare("SELECT zustand FROM vorgang").get() as { zustand: string }).zustand).toBe("geprueft");
  });

  it("verwirft Aussagen ohne Beleg und rechnet den Score ohne sie", async () => {
    const antwort = structuredClone(demoAntwort);
    const story = antwort.bereiche.find((b) => b.bereich === "story")!;
    story.belege = [{ art: "zitat", inhalt: "frisch saniert im Jahr 2021" }];
    story.punkte = 0;
    const { app, db } = baue(festerPruefer(antwort));
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "", text: demo.text }, [
        { name: "a.png", daten: await sharp({ create: { width: 40, height: 30, channels: 3, background: "#888" } }).png().toBuffer(), typ: "image/png" },
        ...Array.from({ length: 4 }, (_, i) => ({ name: `b${i}.jpg`, daten: readFileSync(path.join(DEMO, "bilder", demo.bilder[i % demo.bilder.length]!.datei)), typ: "image/jpeg" })),
      ]),
    });
    expect(res.status).toBe(303);
    const b = db.prepare("SELECT score, verworfen_json, bereiche_json FROM bewertung").get() as {
      score: number; verworfen_json: string; bereiche_json: string;
    };
    expect(JSON.parse(b.verworfen_json)).toEqual(["story"]);
    expect(b.bereiche_json).not.toContain("frisch saniert");
    // 7 Bereiche: (3+4+6+8+4+3+5) / 70 = 47,1
    expect(b.score).toBe(47);
    const html = await (await app.request(res.headers.get("location")!)).text();
    expect(html).toContain("nicht bewertet");
    expect(html).not.toContain("frisch saniert");
  });

  it("endet in 'kein Ergebnis', wenn zu viele Bereiche ohne Beleg sind, statt Nullen zu zeigen", async () => {
    const antwort = structuredClone(demoAntwort);
    for (const b of antwort.bereiche.slice(0, 3)) b.belege = [];
    const { app, db } = baue(festerPruefer(antwort));
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "", text: demo.text }),
    });
    const html = await (await app.request(res.headers.get("location")!)).text();
    expect(html).toContain("Kein verlässliches Ergebnis");
    expect(html).not.toContain("von 100");
    const v = db.prepare("SELECT zustand, fehler FROM vorgang").get() as { zustand: string; fehler: string };
    expect(v).toEqual({ zustand: "kein_ergebnis", fehler: "zu_wenig_belege" });
    expect((db.prepare("SELECT COUNT(*) AS n FROM bewertung").get() as { n: number }).n).toBe(0);
  });

  it("lässt die Bildwelt aus der Rechnung, wenn keine Bilder hochgeladen wurden", async () => {
    const { app, db } = baue(festerPruefer(demoAntwort));
    const { cookies, token } = await besuche(app);
    await app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link: "", text: demo.text }) });
    const b = db.prepare("SELECT score, verworfen_json FROM bewertung").get() as { score: number; verworfen_json: string };
    expect(JSON.parse(b.verworfen_json)).toEqual(["bildwelt"]);
    // 7 Bereiche ohne Bildwelt: (3+5+6+8+4+3+5) / 70 = 48,6
    expect(b.score).toBe(49);
  });

  it("schreibt Tokens und Kosten jedes KI-Aufrufs in ki_lauf und ins Log", async () => {
    const { app, db, ereignisse } = baue(festerPruefer(demoAntwort));
    const { cookies, token } = await besuche(app);
    await app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link: "", text: demo.text }) });
    const lauf = db.prepare("SELECT zweck, modell, eingabe_tokens, ausgabe_tokens, kosten_usd FROM ki_lauf").get();
    expect(lauf).toEqual({ zweck: "gratis_check", modell: "claude-opus-5-5", eingabe_tokens: 25_000, ausgabe_tokens: 4_000, kosten_usd: 0.18 });
    expect(ereignisse.find((e) => e.ereignis === "ki_lauf")?.daten).toMatchObject({ kosten_usd: 0.18, eingabeTokens: 25_000 });
  });

  it("meldet ohne KI-Schlüssel ehrlich 'nicht eingerichtet' für eigene Anzeigen", async () => {
    const { app } = baue();
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", { method: "POST", headers: { cookie: cookies }, body: formular({ _t: token, link: "", text: demo.text }) });
    const html = await (await app.request(res.headers.get("location")!)).text();
    expect(html).toContain("noch nicht eingerichtet");
  });

  it("gibt Anzeigentext nur maskiert aus", async () => {
    const antwort = structuredClone(demoAntwort);
    const boese = "<img src=x onerror=alert(1)> Freistehendes Einfamilienhaus";
    antwort.eckdaten.titel = boese;
    antwort.bereiche[0]!.belege = [{ art: "zitat", inhalt: boese }];
    const { app } = baue(festerPruefer(antwort));
    const { cookies, token } = await besuche(app);
    const res = await app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "", text: boese + "\n" + demo.text }),
    });
    const html = await (await app.request(res.headers.get("location")!)).text();
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });
});

describe("Sonstiges", () => {
  it("liefert 404 für unbekannte Vorgänge und Seiten", async () => {
    const { app } = baue();
    expect((await app.request("/v/AAAAAAAAAAAAAAAAAAAAAA")).status).toBe(404);
    expect((await app.request("/v/../../etc")).status).toBe(404);
    expect((await app.request("/gibt-es-nicht")).status).toBe(404);
    expect((await app.request("/static/../server.ts")).status).toBe(404);
  });
});
