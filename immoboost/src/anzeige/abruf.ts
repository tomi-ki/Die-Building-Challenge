import { MAX_BILD_BYTES, MAX_BILDER } from "./bilder.js";
import { istBildLink, leseAnzeigenSeite, pruefeAnzeigenLink, type GeleseneAnzeige } from "./kleinanzeigen.js";

/**
 * Einzelabruf einer Anzeige auf Wunsch ihres Inhabers.
 * Regeln (ADR 0005): ein Abruf je Vorgang, ehrliche Kennung, keine Cookies, keine Wiederholung,
 * nur kleinanzeigen.de, und bei jeder Sperre Abbruch statt Umgehung.
 */
export const KENNUNG = "ImmoBoost-Demo/0.1 (Einzelabruf auf Wunsch des Anzeigen-Inhabers)";

const MAX_SEITE_BYTES = 3 * 1024 * 1024;
const ZEIT_MS = 15_000;
const MAX_UMLEITUNGEN = 2;

export type AbrufGrund = "kein_anzeigen_link" | "nicht_gefunden" | "gesperrt" | "nicht_lesbar" | "netz" | "abgebrochen";

export type AbrufErgebnis =
  | { ok: true; link: string; anzeige: GeleseneAnzeige; bilder: Buffer[] }
  | { ok: false; grund: AbrufGrund };

/** Was der Abruf unterwegs meldet (AK26, AK27): erst die gelesene Seite, dann jedes Foto. Nur neutrale Fakten. */
export type AbrufEreignis =
  | { art: "seite"; titelZeichen: number; preis: boolean; fotos: number }
  | { art: "foto"; nummer: number; von: number };

export interface AbrufOptionen {
  /** Bricht den Abruf ab: Die laufende Anfrage wird beendet, es folgt keine weitere (AK29). */
  signal?: AbortSignal;
  melde?: (ereignis: AbrufEreignis) => void;
}

export interface AnzeigenAbrufer {
  hole(link: string, o?: AbrufOptionen): Promise<AbrufErgebnis>;
}

type Holen = (adresse: string, init: RequestInit) => Promise<Response>;

export function erstelleAbrufer(holen: Holen = fetch): AnzeigenAbrufer {
  const kopf = { "User-Agent": KENNUNG, Accept: "text/html", "Accept-Language": "de" };
  /** Jede Anfrage endet nach 15 Sekunden oder mit dem Abbruch, je nachdem, was zuerst kommt. */
  const frist = (signal?: AbortSignal): AbortSignal => (signal ? AbortSignal.any([AbortSignal.timeout(ZEIT_MS), signal]) : AbortSignal.timeout(ZEIT_MS));

  async function holeSeite(start: URL, signal?: AbortSignal): Promise<{ html: string; link: string } | AbrufGrund> {
    let ziel = start;
    for (let i = 0; i <= MAX_UMLEITUNGEN; i++) {
      const antwort = await holen(ziel.href, { headers: kopf, redirect: "manual", signal: frist(signal) });
      if ([301, 302, 303, 307, 308].includes(antwort.status)) {
        // Umleitungen folgen wir nur, wenn sie wieder auf eine Anzeige bei Kleinanzeigen zeigen.
        const ort = antwort.headers.get("location");
        const neu = ort ? pruefeAnzeigenLink(new URL(ort, ziel).href) : null;
        if (!neu) return "nicht_gefunden";
        ziel = neu;
        continue;
      }
      if (antwort.status === 404 || antwort.status === 410) return "nicht_gefunden";
      if (antwort.status !== 200) return "gesperrt";
      const laenge = Number(antwort.headers.get("content-length") ?? "0");
      if (laenge > MAX_SEITE_BYTES) return "nicht_lesbar";
      const roh = Buffer.from(await antwort.arrayBuffer());
      if (roh.length > MAX_SEITE_BYTES) return "nicht_lesbar";
      return { html: roh.toString("utf8"), link: ziel.href };
    }
    return "nicht_gefunden";
  }

  async function holeBild(adresse: string, signal?: AbortSignal): Promise<Buffer | null> {
    if (!istBildLink(adresse)) return null;
    try {
      const antwort = await holen(adresse, {
        headers: { "User-Agent": KENNUNG, Accept: "image/*" },
        redirect: "error",
        signal: frist(signal),
      });
      if (antwort.status !== 200) return null;
      const roh = Buffer.from(await antwort.arrayBuffer());
      return roh.length > 0 && roh.length <= MAX_BILD_BYTES ? roh : null;
    } catch {
      return null;
    }
  }

  return {
    async hole(link: string, o: AbrufOptionen = {}): Promise<AbrufErgebnis> {
      const start = pruefeAnzeigenLink(link);
      if (!start) return { ok: false, grund: "kein_anzeigen_link" };
      const weg = (): boolean => o.signal?.aborted === true;
      if (weg()) return { ok: false, grund: "abgebrochen" };
      let seite: { html: string; link: string } | AbrufGrund;
      try {
        seite = await holeSeite(start, o.signal);
      } catch {
        return { ok: false, grund: weg() ? "abgebrochen" : "netz" };
      }
      if (weg()) return { ok: false, grund: "abgebrochen" };
      if (typeof seite === "string") return { ok: false, grund: seite };
      const anzeige = leseAnzeigenSeite(seite.html);
      if (!anzeige) return { ok: false, grund: "nicht_lesbar" };
      const adressen = anzeige.bildUrls.slice(0, MAX_BILDER);
      o.melde?.({ art: "seite", titelZeichen: anzeige.titel.length, preis: anzeige.preis !== null, fotos: adressen.length });
      const bilder: Buffer[] = [];
      for (const [i, adresse] of adressen.entries()) {
        const bild = await holeBild(adresse, o.signal); // nacheinander, nicht gleichzeitig
        if (weg()) return { ok: false, grund: "abgebrochen" };
        if (bild) bilder.push(bild);
        o.melde?.({ art: "foto", nummer: i + 1, von: adressen.length });
      }
      return { ok: true, link: seite.link, anzeige, bilder };
    },
  };
}
