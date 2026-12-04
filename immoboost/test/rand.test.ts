import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { verarbeiteBild } from "../src/anzeige/bilder.js";
import { entferneWeissenRand } from "../src/bild/rand.js";
import { baueApp, besuche, DEMO, demo, formular } from "./hilfe.js";

// Weißer Rand um ein Foto (Fund aus dem zweiten echten Durchlauf, 04.12.2026): Bildschirmfotos kamen mit Rand
// bis ins Deckblatt. Alle Bilder hier sind mit sharp gerechnet, kein echtes Foto liegt im Repo.

type Farbe = [number, number, number];
const WEISS: Farbe = [255, 255, 255];

/** Ein Rechteck auf der Leinwand. Ohne Farbe ist es „Motiv“: bunt, dunkel, ohne weiße Stellen. */
interface Flaeche {
  x: number;
  y: number;
  b: number;
  h: number;
  farbe?: Farbe;
}

/** Motiv: Verlauf mit Streifen, jeder Kanal unter 190. So verwechselt es niemand mit Rand. */
function motiv(x: number, y: number): Farbe {
  return [40 + ((x * 7) % 140), 30 + ((y * 5) % 150), 60 + (((x + y) * 3) % 120)];
}

/** Baut ein Bild als rohe Pixel. Spätere Flächen liegen über früheren. `rauschen` streut jeden Kanal um so viele Stufen. */
function leinwand(breite: number, hoehe: number, grund: Farbe, flaechen: Flaeche[], rauschen = 0): Buffer {
  const roh = Buffer.alloc(breite * hoehe * 3);
  let saat = 12345;
  const zufall = (): number => {
    // Fester Zufall, damit jeder Lauf dasselbe Bild rechnet.
    saat = (saat * 1103515245 + 12345) & 0x7fffffff;
    return saat / 0x7fffffff;
  };
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      let farbe = grund;
      for (const f of flaechen) {
        if (x >= f.x && x < f.x + f.b && y >= f.y && y < f.y + f.h) farbe = f.farbe ?? motiv(x, y);
      }
      const i = (y * breite + x) * 3;
      for (let k = 0; k < 3; k++) {
        const wert = farbe[k]! + (rauschen > 0 ? Math.round((zufall() * 2 - 1) * rauschen) : 0);
        roh[i + k] = Math.max(0, Math.min(255, wert));
      }
    }
  }
  return roh;
}

const alsPng = (roh: Buffer, breite: number, hoehe: number): Promise<Buffer> => sharp(roh, { raw: { width: breite, height: hoehe, channels: 3 } }).png().toBuffer();
const alsJpg = (roh: Buffer, breite: number, hoehe: number, guete = 85): Promise<Buffer> =>
  sharp(roh, { raw: { width: breite, height: hoehe, channels: 3 } }).jpeg({ quality: guete }).toBuffer();

/** Mittlere Helligkeit der vier äußersten Linien eines Bildes: Bleibt irgendwo ein weißer Streifen stehen, ist sie dort hoch. */
async function kanten(daten: Buffer): Promise<{ oben: number; unten: number; links: number; rechts: number; breite: number; hoehe: number }> {
  const { data, info } = await sharp(daten).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const mittel = (punkte: [number, number][]): number => {
    let summe = 0;
    for (const [x, y] of punkte) {
      const i = (y * w + x) * c;
      summe += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
    }
    return summe / punkte.length;
  };
  const zeile = (y: number): [number, number][] => Array.from({ length: w }, (_, x) => [x, y]);
  const spalte = (x: number): [number, number][] => Array.from({ length: h }, (_, y) => [x, y]);
  return { oben: mittel(zeile(0)), unten: mittel(zeile(h - 1)), links: mittel(spalte(0)), rechts: mittel(spalte(w - 1)), breite: w, hoehe: h };
}

/** Der Beschnitt darf am Motiv höchstens so viele Pixel je Seite mitnehmen. */
const SPIEL = 3;

describe("Weißer Rand um ein Foto wird entfernt", () => {
  it("schneidet einen weißen Rand ringsum ab und lässt keinen hellen Streifen stehen", async () => {
    const bild = await alsPng(leinwand(800, 600, WEISS, [{ x: 80, y: 70, b: 640, h: 450 }]), 800, 600);
    const e = await entferneWeissenRand(bild, "png");
    expect(e).not.toBeNull();
    expect(e!.rand.oben).toBeGreaterThanOrEqual(70);
    expect(e!.rand.oben).toBeLessThanOrEqual(70 + SPIEL);
    expect(e!.rand.links).toBeGreaterThanOrEqual(80);
    expect(e!.rand.links).toBeLessThanOrEqual(80 + SPIEL);
    expect(e!.rand.rechts).toBeGreaterThanOrEqual(80);
    expect(e!.rand.unten).toBeGreaterThanOrEqual(80);
    const k = await kanten(e!.daten);
    expect(k.breite).toBe(e!.breite);
    expect(k.hoehe).toBe(e!.hoehe);
    expect(k.breite).toBeGreaterThanOrEqual(640 - 2 * SPIEL);
    expect(k.breite).toBeLessThanOrEqual(640);
    expect(k.hoehe).toBeGreaterThanOrEqual(450 - 2 * SPIEL);
    expect(k.hoehe).toBeLessThanOrEqual(450);
    for (const seite of ["oben", "unten", "links", "rechts"] as const) expect(k[seite], seite).toBeLessThan(200);
    expect((await sharp(e!.daten).metadata()).format).toBe("png");
  });

  it("schneidet einen Rand an nur zwei Seiten ab und lässt die anderen Kanten, wie sie sind", async () => {
    const bild = await alsPng(leinwand(800, 600, WEISS, [{ x: 110, y: 0, b: 580, h: 600 }]), 800, 600);
    const e = await entferneWeissenRand(bild, "png");
    expect(e).not.toBeNull();
    expect(e!.rand.oben).toBe(0);
    expect(e!.rand.unten).toBe(0);
    expect(e!.hoehe).toBe(600);
    expect(e!.breite).toBeGreaterThanOrEqual(580 - 2 * SPIEL);
    expect(e!.breite).toBeLessThanOrEqual(580);
  });

  it("lässt ein Foto ohne Rand unverändert", async () => {
    const bild = await alsJpg(leinwand(640, 480, WEISS, [{ x: 0, y: 0, b: 640, h: 480 }]), 640, 480);
    expect(await entferneWeissenRand(bild, "jpg")).toBeNull();
    // Auch die Fotos der Beispiel-Anzeige haben keinen Rand.
    for (const b of demo.bilder) {
      const daten = readFileSync(path.join(DEMO, "bilder", b.datei));
      expect(await entferneWeissenRand(daten, "jpg"), b.datei).toBeNull();
    }
  });

  it("schneidet eine weiße Wand bis zur Kante nicht an: ein heller Streifen an nur einer Seite ist kein Rand", async () => {
    // Die Wand links ist rein weiß, reicht über die ganze Höhe und endet an einer geraden Kante.
    const bild = await alsJpg(leinwand(800, 600, WEISS, [{ x: 260, y: 0, b: 540, h: 600 }]), 800, 600);
    expect(await entferneWeissenRand(bild, "jpg")).toBeNull();
  });

  it("schneidet ausgebrannten Himmel und Schnee nicht an: Ihre Kante zum Motiv ist keine gerade Linie", async () => {
    // Oben weißer Himmel bis zu einer Dachlinie mit Giebel, unten Schnee mit welliger Kante. Beides reicht über die ganze Breite.
    const flaechen: Flaeche[] = [];
    for (let x = 0; x < 800; x += 4) {
      const dach = 150 + Math.round(Math.abs(x - 400) * 0.35);
      const schnee = 470 + Math.round(18 * Math.sin(x / 37));
      flaechen.push({ x, y: dach, b: 4, h: schnee - dach });
    }
    const bild = await alsJpg(leinwand(800, 600, WEISS, flaechen), 800, 600);
    expect(await entferneWeissenRand(bild, "jpg")).toBeNull();
  });

  it("erkennt auch leicht graues Weiß mit dem Rauschen eines JPEG als Rand", async () => {
    const grau: Farbe = [243, 243, 244];
    const bild = await alsJpg(leinwand(900, 650, grau, [{ x: 60, y: 50, b: 780, h: 550 }], 4), 900, 650, 70);
    const e = await entferneWeissenRand(bild, "jpg");
    expect(e).not.toBeNull();
    expect(e!.breite).toBeGreaterThanOrEqual(780 - 2 * SPIEL - 2);
    expect(e!.breite).toBeLessThanOrEqual(780);
    expect(e!.hoehe).toBeGreaterThanOrEqual(550 - 2 * SPIEL - 2);
    expect(e!.hoehe).toBeLessThanOrEqual(550);
    const k = await kanten(e!.daten);
    for (const seite of ["oben", "unten", "links", "rechts"] as const) expect(k[seite], seite).toBeLessThan(200);
    expect((await sharp(e!.daten).metadata()).format).toBe("jpeg");
  });

  it("findet den Rand auch, wenn das Foto selbst am Rand weißen Himmel zeigt (so im echten Durchlauf)", async () => {
    // Wie Foto 1 des Durchlaufs: weißer Rahmen ringsum, unten eine hellgraue Leiste, im Foto oben links ausgebrannter Himmel,
    // der ohne sichtbare Kante in den Rahmen übergeht. Das Motiv berührt jede Kante des Fotos nur auf einem Teil ihrer Länge.
    const bild = await alsJpg(
      leinwand(960, 740, WEISS, [
        { x: 64, y: 45, b: 866, h: 664 },
        { x: 64, y: 45, b: 480, h: 330, farbe: WEISS },
        { x: 0, y: 709, b: 960, h: 31, farbe: [243, 243, 245] },
      ]),
      960,
      740,
      80,
    );
    const e = await entferneWeissenRand(bild, "jpg");
    expect(e).not.toBeNull();
    expect(e!.rand.oben).toBeGreaterThanOrEqual(45);
    expect(e!.rand.oben).toBeLessThanOrEqual(45 + SPIEL);
    expect(e!.rand.links).toBeGreaterThanOrEqual(64);
    expect(e!.rand.links).toBeLessThanOrEqual(64 + SPIEL);
    expect(e!.rand.rechts).toBeGreaterThanOrEqual(30);
    expect(e!.rand.rechts).toBeLessThanOrEqual(30 + SPIEL);
    expect(e!.rand.unten).toBeGreaterThanOrEqual(31);
    expect(e!.rand.unten).toBeLessThanOrEqual(31 + SPIEL);
  });

  it("lässt schmale helle Linien stehen: Unter der Mindestbreite ist es kein Rand", async () => {
    const bild = await alsPng(leinwand(800, 600, WEISS, [{ x: 3, y: 3, b: 794, h: 594 }]), 800, 600);
    expect(await entferneWeissenRand(bild, "png")).toBeNull();
  });

  it("lässt das Bild unverändert, wenn vom Foto zu wenig übrig bliebe", async () => {
    // Ein kleines Bild auf einer großen weißen Seite: Das ist kein Foto mit Rand, sondern etwas anderes.
    const klein = await alsPng(leinwand(800, 600, WEISS, [{ x: 300, y: 220, b: 200, h: 150 }]), 800, 600);
    expect(await entferneWeissenRand(klein, "png")).toBeNull();
    // Eine ganz weiße Fläche hat keinen Rand, den man abschneiden könnte.
    const leer = await alsPng(leinwand(400, 300, WEISS, []), 400, 300);
    expect(await entferneWeissenRand(leer, "png")).toBeNull();
  });

  it("richtet ein gedrehtes Foto erst auf und schneidet dann", async () => {
    // Die Kamera hat hochkant fotografiert und die Drehung nur in den Bilddaten vermerkt (Orientierung 6).
    const quer = leinwand(600, 800, WEISS, [{ x: 70, y: 90, b: 460, h: 620 }]);
    const gedreht = await sharp(quer, { raw: { width: 600, height: 800, channels: 3 } }).rotate(-90).withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer();
    expect((await sharp(gedreht).metadata()).width).toBe(800);
    const e = await entferneWeissenRand(gedreht, "jpg");
    expect(e).not.toBeNull();
    expect(e!.breite).toBeGreaterThanOrEqual(460 - 2 * SPIEL);
    expect(e!.breite).toBeLessThanOrEqual(460);
    expect(e!.hoehe).toBeGreaterThanOrEqual(620 - 2 * SPIEL);
    expect(e!.hoehe).toBeLessThanOrEqual(620);
    const meta = await sharp(e!.daten).metadata();
    expect([meta.width, meta.height]).toEqual([e!.breite, e!.hoehe]);
    expect(meta.orientation ?? 1).toBe(1);
  });
});

describe("Der Beschnitt wirkt an der einen Stelle, die alle Folgeschritte speist", () => {
  let ordner: string;
  beforeEach(() => {
    ordner = mkdtempSync(path.join(tmpdir(), "immoboost-rand-"));
  });
  afterEach(() => {
    rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("liefert aus verarbeiteBild das beschnittene Foto, die kleine Fassung daraus und die gelieferte Datei unverändert", async () => {
    const mitRand = await alsJpg(leinwand(800, 600, WEISS, [{ x: 80, y: 70, b: 640, h: 450 }]), 800, 600);
    const b = await verarbeiteBild(mitRand);
    expect(b.unbeschnitten).not.toBeNull();
    expect(b.unbeschnitten!.equals(mitRand)).toBe(true);
    expect(b.original.equals(mitRand)).toBe(false);
    expect(b.breite).toBeLessThanOrEqual(640);
    expect(b.hoehe).toBeLessThanOrEqual(450);
    const gespeichert = await sharp(b.original).metadata();
    expect([gespeichert.width, gespeichert.height]).toEqual([b.breite, b.hoehe]);
    // Die kleine Fassung für die KI entsteht aus dem beschnittenen Foto: gleiches Seitenverhältnis, kein weißer Streifen.
    const ki = await kanten(b.ki);
    expect(ki.breite / ki.hoehe).toBeCloseTo(b.breite / b.hoehe, 1);
    for (const seite of ["oben", "unten", "links", "rechts"] as const) expect(ki[seite], seite).toBeLessThan(200);

    const ohneRand = await alsJpg(leinwand(640, 480, WEISS, [{ x: 0, y: 0, b: 640, h: 480 }]), 640, 480);
    const c = await verarbeiteBild(ohneRand);
    expect(c.unbeschnitten).toBeNull();
    expect(c.original.equals(ohneRand)).toBe(true);
    expect([c.breite, c.hoehe]).toEqual([640, 480]);
  });

  it("speichert beim Check das beschnittene Foto als Datei des Vorgangs und daneben die gelieferte Datei unverändert", async () => {
    const mitRand = await alsJpg(leinwand(800, 600, WEISS, [{ x: 80, y: 70, b: 640, h: 450 }]), 800, 600);
    const ohneRand = await alsJpg(leinwand(640, 480, WEISS, [{ x: 0, y: 0, b: 640, h: 480 }]), 640, 480);
    const a = baueApp({ ordner });
    const { cookies, token } = await besuche(a.app);
    const res = await a.app.request("/pruefen", {
      method: "POST",
      headers: { cookie: cookies },
      body: formular({ _t: token, link: "", text: demo.text }, [
        { name: "bildschirmfoto.jpg", daten: mitRand, typ: "image/jpeg" },
        { name: "foto.jpg", daten: ohneRand, typ: "image/jpeg" },
      ]),
    });
    expect(res.status).toBe(303);
    const id = (res.headers.get("location") ?? "").slice(3);
    const zeilen = a.db.prepare("SELECT nummer, datei, ki_datei, breite, hoehe FROM bild WHERE vorgang_id = ? ORDER BY nummer").all(id) as unknown as {
      nummer: number;
      datei: string;
      ki_datei: string;
      breite: number;
      hoehe: number;
    }[];
    expect(zeilen).toHaveLength(2);
    const uploads = path.join(ordner, "uploads", id);
    // Foto 1: Die Datei, die Bildwerkstatt, Galerie, Upload und Dossier lesen, ist beschnitten.
    const eins = zeilen[0]!;
    const meta = await sharp(readFileSync(path.join(uploads, eins.datei))).metadata();
    expect([meta.width, meta.height]).toEqual([eins.breite, eins.hoehe]);
    expect(eins.breite).toBeLessThanOrEqual(640);
    expect(eins.breite).toBeGreaterThanOrEqual(640 - 2 * SPIEL);
    expect(eins.hoehe).toBeLessThanOrEqual(450);
    // Daneben liegt die gelieferte Datei, Byte für Byte.
    const roh = eins.datei.replace(/\.jpg$/, ".roh.jpg");
    expect(readFileSync(path.join(uploads, roh)).equals(mitRand)).toBe(true);
    // Foto 2 hatte keinen Rand: Es liegt unverändert da, eine zweite Datei gibt es nicht.
    const zwei = zeilen[1]!;
    expect(readFileSync(path.join(uploads, zwei.datei)).equals(ohneRand)).toBe(true);
    expect(readdirSync(uploads).filter((n) => n.includes(".roh.")).sort()).toEqual([roh]);
    expect([zwei.breite, zwei.hoehe]).toEqual([640, 480]);
    // Die Fortschrittsanzeige nennt es als neutrale Tatsache, das Log nennt die Nummer.
    expect(a.ereignisse.find((e) => e.ereignis === "rand_entfernt")?.daten).toMatchObject({ vorgang: id, fotos: [1] });
    const lauf = a.db.prepare("SELECT schritte_json FROM lauf WHERE vorgang_id = ?").get(id) as { schritte_json: string } | undefined;
    expect(lauf?.schritte_json ?? "").toContain("Bei 1 Foto den weißen Rand entfernt");
  });
});
