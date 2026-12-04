import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Liest Marktwert, untere und obere Grenze aus einem PriceHubble-Report (0.9.0).
//
// Wo die Werte stehen (gemessen am 03.12.2026 an einem echten Export mit 20 Seiten): nur auf der Seite
// „Preisstrategie“. Dort zweimal: als Zeile mit drei Beträgen (Mindestpreis, Ihre Immobilie, Maximalpreis)
// und im Satz der Empfehlung („… auf X € geschätzt. Der Preis wird wahrscheinlich zwischen Y € und Z € liegen.“).
// Der Text ist im PDF gesperrt gesetzt („2 96 . 80 0 €“), deshalb wird ohne Leerzeichen gesucht.
//
// Regel: Beide Stellen müssen dieselben drei Zahlen ergeben. Sonst gibt es kein Ergebnis, und der Prüfer
// trägt von Hand ein. Die Funktion gibt nur die drei Zahlen und die Seitennummer zurück. Vom übrigen Text
// der Seite (dort steht auch der Ansprechpartner des Kontos) verlässt nichts diese Datei.

export interface PhWerte {
  wertEur: number;
  untenEur: number;
  obenEur: number;
  /** Seite des PDF, auf der die Werte stehen. */
  seite: number;
}

const BETRAG = String.raw`(\d{1,3}(?:\.\d{3})+)€`;
const SATZ_WERT = new RegExp(`auf${BETRAG}gesch`, "iu");
const SATZ_SPANNE = new RegExp(`zwischen${BETRAG}und${BETRAG}`, "iu");
const ALLE_BETRAEGE = new RegExp(BETRAG, "gu");

const zahl = (s: string): number => Number(s.replace(/\./g, ""));

/** Die drei Werte aus dem Text einer Seite. zeilen: der Text je Zeile, schon ohne Leerzeichen. */
export function werteAusSeite(zeilen: string[]): Omit<PhWerte, "seite"> | null {
  const ganz = zeilen.join("");
  const w = SATZ_WERT.exec(ganz);
  const s = SATZ_SPANNE.exec(ganz);
  if (!w || !s) return null;
  const wertEur = zahl(w[1]!);
  const untenEur = zahl(s[1]!);
  const obenEur = zahl(s[2]!);
  if (!(untenEur <= wertEur && wertEur <= obenEur)) return null;
  // Gegenprobe: eine Zeile mit genau diesen drei Beträgen.
  const soll = [untenEur, wertEur, obenEur].join("|");
  const dreier = zeilen.some((z) => {
    const b = [...z.matchAll(ALLE_BETRAEGE)].map((m) => zahl(m[1]!));
    return b.length === 3 && [...b].sort((x, y) => x - y).join("|") === soll;
  });
  return dreier ? { wertEur, untenEur, obenEur } : null;
}

/**
 * Sucht die Werte im PDF, von der letzten Seite her. null = nicht eindeutig gefunden (anderes Format,
 * Seite fehlt, PDF nicht lesbar). Wirft nie: Ein unlesbares PDF ist hier kein Fehler, sondern „nichts gefunden“.
 */
export async function liesPhWerte(pdf: Buffer): Promise<PhWerte | null> {
  const aufgabe = getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 });
  try {
    const doc = await aufgabe.promise;
    for (let n = doc.numPages; n >= 1; n--) {
      const inhalt = await (await doc.getPage(n)).getTextContent();
      // Textstücke gleicher Höhe bilden eine Zeile, von links nach rechts.
      const zeilen = new Map<number, { x: number; s: string }[]>();
      for (const stueck of inhalt.items) {
        if (!("str" in stueck) || stueck.str.trim() === "") continue;
        const y = Math.round(stueck.transform[5] as number);
        const hoehe = [...zeilen.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
        const liste = zeilen.get(hoehe) ?? [];
        liste.push({ x: stueck.transform[4] as number, s: stueck.str });
        zeilen.set(hoehe, liste);
      }
      const text = [...zeilen.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, teile]) =>
          teile
            .sort((a, b) => a.x - b.x)
            .map((t) => t.s)
            .join("")
            .replace(/\s+/g, ""),
        );
      const werte = werteAusSeite(text);
      if (werte) return { ...werte, seite: n };
    }
    return null;
  } catch {
    return null;
  } finally {
    await aufgabe.destroy().catch(() => undefined);
  }
}
