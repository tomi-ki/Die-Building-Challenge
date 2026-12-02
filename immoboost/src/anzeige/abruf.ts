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

export type AbrufGrund = "kein_anzeigen_link" | "nicht_gefunden" | "gesperrt" | "nicht_lesbar" | "netz";

export type AbrufErgebnis =
  | { ok: true; link: string; anzeige: GeleseneAnzeige; bilder: Buffer[] }
  | { ok: false; grund: AbrufGrund };

export interface AnzeigenAbrufer {
  hole(link: string): Promise<AbrufErgebnis>;
}

type Holen = (adresse: string, init: RequestInit) => Promise<Response>;

export function erstelleAbrufer(holen: Holen = fetch): AnzeigenAbrufer {
  const kopf = { "User-Agent": KENNUNG, Accept: "text/html", "Accept-Language": "de" };

  async function holeSeite(start: URL): Promise<{ html: string; link: string } | AbrufGrund> {
    let ziel = start;
    for (let i = 0; i <= MAX_UMLEITUNGEN; i++) {
      const antwort = await holen(ziel.href, { headers: kopf, redirect: "manual", signal: AbortSignal.timeout(ZEIT_MS) });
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

  async function holeBild(adresse: string): Promise<Buffer | null> {
    if (!istBildLink(adresse)) return null;
    try {
      const antwort = await holen(adresse, {
        headers: { "User-Agent": KENNUNG, Accept: "image/*" },
        redirect: "error",
        signal: AbortSignal.timeout(ZEIT_MS),
      });
      if (antwort.status !== 200) return null;
      const roh = Buffer.from(await antwort.arrayBuffer());
      return roh.length > 0 && roh.length <= MAX_BILD_BYTES ? roh : null;
    } catch {
      return null;
    }
  }

  return {
    async hole(link: string): Promise<AbrufErgebnis> {
      const start = pruefeAnzeigenLink(link);
      if (!start) return { ok: false, grund: "kein_anzeigen_link" };
      let seite: { html: string; link: string } | AbrufGrund;
      try {
        seite = await holeSeite(start);
      } catch {
        return { ok: false, grund: "netz" };
      }
      if (typeof seite === "string") return { ok: false, grund: seite };
      const anzeige = leseAnzeigenSeite(seite.html);
      if (!anzeige) return { ok: false, grund: "nicht_lesbar" };
      const bilder: Buffer[] = [];
      for (const adresse of anzeige.bildUrls.slice(0, MAX_BILDER)) {
        const bild = await holeBild(adresse); // nacheinander, nicht gleichzeitig
        if (bild) bilder.push(bild);
      }
      return { ok: true, link: seite.link, anzeige, bilder };
    },
  };
}
