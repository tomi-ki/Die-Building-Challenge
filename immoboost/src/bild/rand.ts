import sharp from "sharp";

// Weißer Rand um ein Foto: Wer ein Bildschirmfoto statt des Fotos hochlädt, bringt einen weißen Rahmen mit.
// Im zweiten echten Durchlauf (04.12.2026) wanderte er bis ins Deckblatt des Hausdossiers.
// Hier wird er gefunden und abgeschnitten. Vorsicht geht vor: Im Zweifel bleibt das Bild, wie es ist.
//
// Ein Streifen gilt nur als Rand, wenn alles zugleich stimmt:
// 1. Er ist über die ganze Kantenlänge einfarbig und fast weiß.
// 2. Er ist breit genug (MIN_BREITE_PX, MIN_BREITE_ANTEIL).
// 3. Er endet an einer geraden Linie: Direkt dahinter beginnt auf mindestens einem Viertel der Länge das Motiv.
//    Ausgebrannter Himmel, Schnee oder eine weiße Wand enden an Dach, Baum oder Möbel, also nicht auf einer Linie.
// 4. Mindestens zwei Seiten haben einen solchen Rand in derselben Farbe. Ein heller Streifen an nur einer Seite
//    (weiße Wand bis zur Bildkante) ist kein Rand.
// 5. Vom Bild bleibt mindestens die Hälfte jeder Kante.
//
// Grenze, die bleibt: Geht der Rand ohne sichtbare Kante in gleich weißen Himmel über, lässt sich sein Ende an
// dieser Seite nicht belegen. Dann bleibt diese Seite stehen, die anderen werden geschnitten.

/** Fast weiß: Jeder Kanal der Randfarbe liegt mindestens hier. */
const MIN_HELL = 225;
/** Neutral: So weit dürfen die Kanäle der Randfarbe auseinanderliegen. */
const MAX_FARBSTICH = 14;
/** So weit darf ein Pixel je Kanal von der Randfarbe abweichen (Rauschen eines JPEG, weicher Schatten). */
const TOLERANZ = 14;
/** Anteil einer Linie, der die Randfarbe haben muss, damit sie als Rand zählt. */
const REINHEIT = 0.99;
const MIN_BREITE_PX = 6;
const MIN_BREITE_ANTEIL = 0.006;
/** Weiter als bis hier sucht keine Seite. */
const MAX_BREITE_ANTEIL = 0.45;
/** Hinter dem Rand muss auf diesem Anteil der Länge Motiv stehen. */
const MIN_KANTE = 0.25;
/** So viele Linien hinter dem Rand werden auf Motiv geprüft. */
const KANTE_LINIEN = 3;
/** So viele Linien zwischen reinem Rand und Motiv dürfen Übergang sein: ein Block eines JPEG. */
const MAX_UEBERGANG = 16;
/** Davon dürfen so viele Linien weicher Schatten sein: einfarbig, hell, aber dunkler als der Rand. */
const MAX_SCHATTEN = 5;
const MIN_SCHATTEN_HELL = 170;
/** So viele Pixel des Motivs nimmt der Schnitt je Seite mit, damit kein heller Saum stehen bleibt. */
const SAUM = 2;
/** Zwei Seiten haben dieselbe Randfarbe, wenn sie je Kanal höchstens so weit auseinanderliegen. */
const GLEICHE_FARBE = 10;
const MIN_REST_ANTEIL = 0.5;
const MIN_REST_PX = 200;
/** Gesucht wird auf höchstens so vielen Pixeln an der langen Kante. Größere Bilder werden zum Suchen verkleinert. */
const MAX_SUCH_KANTE = 3000;

export interface Rand {
  oben: number;
  rechts: number;
  unten: number;
  links: number;
}

export interface OhneRand {
  /** Das Bild ohne Rand, im Format der Eingabe. */
  daten: Buffer;
  breite: number;
  hoehe: number;
  /** So viele Pixel wurden je Seite abgeschnitten. */
  rand: Rand;
}

type Seite = keyof Rand;
type Farbe = [number, number, number];

interface Pixel {
  daten: Buffer;
  breite: number;
  hoehe: number;
}

/**
 * Sucht den Rand in rohen Pixeln (3 Kanäle). Liefert, wie viele Pixel je Seite wegfallen, oder null,
 * wenn das Bild keinen Rand hat, der alle Bedingungen erfüllt.
 */
export function findeWeissenRand(p: Pixel): Rand | null {
  const { daten, breite: w, hoehe: h } = p;
  if (w < MIN_REST_PX || h < MIN_REST_PX) return null;

  /** Pixel t Linien vom Rand der Seite entfernt, an der Stelle k entlang der Kante. */
  const stelle = (seite: Seite, t: number, k: number): number => {
    const x = seite === "links" ? t : seite === "rechts" ? w - 1 - t : k;
    const y = seite === "oben" ? t : seite === "unten" ? h - 1 - t : k;
    return (y * w + x) * 3;
  };
  const tiefe = (seite: Seite): number => (seite === "oben" || seite === "unten" ? h : w);

  /** Mittlere Farbe einer Linie zwischen von und bis. */
  const mittel = (seite: Seite, t: number, von: number, bis: number): Farbe => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let k = von; k < bis; k++) {
      const i = stelle(seite, t, k);
      r += daten[i]!;
      g += daten[i + 1]!;
      b += daten[i + 2]!;
    }
    const n = Math.max(1, bis - von);
    return [r / n, g / n, b / n];
  };
  /** Anteil der Linie, der von der Farbe abweicht. */
  const fremd = (seite: Seite, t: number, von: number, bis: number, farbe: Farbe): number => {
    let n = 0;
    for (let k = von; k < bis; k++) {
      const i = stelle(seite, t, k);
      if (Math.abs(daten[i]! - farbe[0]) > TOLERANZ || Math.abs(daten[i + 1]! - farbe[1]) > TOLERANZ || Math.abs(daten[i + 2]! - farbe[2]) > TOLERANZ) n++;
    }
    return n / Math.max(1, bis - von);
  };
  const fastWeiss = (f: Farbe): boolean => Math.min(...f) >= MIN_HELL && Math.max(...f) - Math.min(...f) <= MAX_FARBSTICH;

  interface Streifen {
    /** Linien, die Rand sind, samt weichem Übergang. */
    breite: number;
    farbe: Farbe | null;
  }

  /** Der Streifen an einer Seite: Linien in der Farbe der äußersten Linie, über die Länge von..bis. */
  const streifen = (seite: Seite, von: number, bis: number): Streifen => {
    if (bis - von < MIN_REST_PX / 2) return { breite: 0, farbe: null };
    const farbe = mittel(seite, 0, von, bis);
    if (!fastWeiss(farbe) || fremd(seite, 0, von, bis, farbe) > 1 - REINHEIT) return { breite: 0, farbe: null };
    const grenze = Math.floor(tiefe(seite) * MAX_BREITE_ANTEIL);
    let t = 1;
    while (t < grenze && fremd(seite, t, von, bis, farbe) <= 1 - REINHEIT) t++;
    // Übergang zwischen Rand und Motiv. Zwei Arten kommen vor (gemessen an den Fotos des Durchlaufs und an Testbildern):
    // - Ein JPEG rechnet in Blöcken von bis zu 16 Pixeln. Im Block an der Kante ist der Rand nicht mehr rein,
    //   aber noch überwiegend randfarben.
    // - Eine Leiste wirft einen weichen Schatten: ein paar Linien, einfarbig und hell, aber dunkler als der Rand.
    // Der Übergang endet an der ersten Linie, auf der das Motiv beginnt.
    let weiter = 0;
    let schatten = 0;
    while (weiter < MAX_UEBERGANG && t + weiter < grenze) {
      if (fremd(seite, t + weiter, von, bis, farbe) >= MIN_KANTE) {
        const m = mittel(seite, t + weiter, von, bis);
        const istSchatten = schatten < MAX_SCHATTEN && Math.min(...m) >= MIN_SCHATTEN_HELL && fremd(seite, t + weiter, von, bis, m) <= 0.03;
        if (!istSchatten) break;
        schatten++;
      }
      weiter++;
    }
    return { breite: t + weiter, farbe };
  };

  // Zwei Durchgänge: Erst über die volle Länge, dann nur noch über das Stück, das die anderen Seiten übrig lassen.
  // So stört eine graue Leiste unten die Suche links und rechts nicht.
  const s: Record<Seite, Streifen> = { oben: { breite: 0, farbe: null }, rechts: { breite: 0, farbe: null }, unten: { breite: 0, farbe: null }, links: { breite: 0, farbe: null } };
  for (let durchgang = 0; durchgang < 2; durchgang++) {
    s.oben = streifen("oben", s.links.breite, w - s.rechts.breite);
    s.unten = streifen("unten", s.links.breite, w - s.rechts.breite);
    s.links = streifen("links", s.oben.breite, h - s.unten.breite);
    s.rechts = streifen("rechts", s.oben.breite, h - s.unten.breite);
  }

  /** Beginnt direkt hinter dem Streifen auf genug Länge das Motiv? */
  const hatKante = (seite: Seite): boolean => {
    const st = s[seite];
    if (!st.farbe) return false;
    const laengs = seite === "oben" || seite === "unten";
    const von = laengs ? s.links.breite : s.oben.breite;
    const bis = laengs ? w - s.rechts.breite : h - s.unten.breite;
    if (bis - von < MIN_REST_PX / 2) return false;
    let summe = 0;
    let linien = 0;
    for (let n = 0; n < KANTE_LINIEN; n++) {
      const t = st.breite + SAUM + n;
      if (t >= tiefe(seite)) break;
      summe += fremd(seite, t, von, bis, st.farbe);
      linien++;
    }
    return linien > 0 && summe / linien >= MIN_KANTE;
  };

  const seiten: Seite[] = ["oben", "rechts", "unten", "links"];
  const gilt = seiten.filter((seite) => {
    const mindest = Math.max(MIN_BREITE_PX, Math.ceil(tiefe(seite) * MIN_BREITE_ANTEIL));
    return s[seite].breite >= mindest && hatKante(seite);
  });
  // Mindestens zwei Seiten in derselben Farbe: Das ist der Rahmen. Weitere Seiten in anderer Farbe (Leiste) gehen mit.
  const gleich = (a: Farbe, b: Farbe): boolean => a.every((wert, i) => Math.abs(wert - b[i]!) <= GLEICHE_FARBE);
  const paar = gilt.some((a) => gilt.some((b) => a !== b && gleich(s[a].farbe!, s[b].farbe!)));
  if (!paar) return null;

  const schnitt = (seite: Seite): number => (gilt.includes(seite) ? s[seite].breite + SAUM : 0);
  const rand: Rand = { oben: schnitt("oben"), rechts: schnitt("rechts"), unten: schnitt("unten"), links: schnitt("links") };
  const restB = w - rand.links - rand.rechts;
  const restH = h - rand.oben - rand.unten;
  if (restB < Math.max(MIN_REST_PX, w * MIN_REST_ANTEIL) || restH < Math.max(MIN_REST_PX, h * MIN_REST_ANTEIL)) return null;
  return rand;
}

/**
 * Entfernt einen weißen Rand. Liefert null, wenn das Bild keinen hat: Dann bleibt die gelieferte Datei, wie sie ist.
 * Die Drehung aus den Kameradaten wird vorher angewandt. Das Ergebnis hat das Format der Eingabe.
 */
export async function entferneWeissenRand(eingabe: Buffer, endung: "jpg" | "png" | "webp", maxPixel?: number): Promise<OhneRand | null> {
  const offen = () => sharp(eingabe, maxPixel ? { limitInputPixels: maxPixel } : undefined).rotate();
  // Gesucht wird auf weißem Grund: Ein durchsichtiger Rand zählt wie ein weißer.
  const such = await offen()
    .flatten({ background: "#ffffff" })
    .resize({ width: MAX_SUCH_KANTE, height: MAX_SUCH_KANTE, fit: "inside", withoutEnlargement: true, kernel: "nearest" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (such.info.channels !== 3) return null;
  const gefunden = findeWeissenRand({ daten: such.data, breite: such.info.width, hoehe: such.info.height });
  if (!gefunden) return null;

  // Die Suche lief vielleicht auf einem verkleinerten Bild. Zurückgerechnet wird nach innen gerundet.
  const voll = await offen().toBuffer({ resolveWithObject: true });
  const fx = voll.info.width / such.info.width;
  const fy = voll.info.height / such.info.height;
  const rand: Rand = {
    oben: Math.ceil(gefunden.oben * fy),
    unten: Math.ceil(gefunden.unten * fy),
    links: Math.ceil(gefunden.links * fx),
    rechts: Math.ceil(gefunden.rechts * fx),
  };
  const breite = voll.info.width - rand.links - rand.rechts;
  const hoehe = voll.info.height - rand.oben - rand.unten;
  if (breite < MIN_REST_PX || hoehe < MIN_REST_PX) return null;

  const schnitt = offen().extract({ left: rand.links, top: rand.oben, width: breite, height: hoehe });
  const fertig = endung === "png" ? schnitt.png() : endung === "webp" ? schnitt.webp({ quality: 92 }) : schnitt.jpeg({ quality: 92, mozjpeg: true });
  const { data, info } = await fertig.toBuffer({ resolveWithObject: true });
  return { daten: data, breite: info.width, hoehe: info.height, rand };
}
