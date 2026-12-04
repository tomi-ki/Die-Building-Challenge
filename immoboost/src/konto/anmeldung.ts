import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { hashePasswort, pruefePasswort } from "./passwort.js";

// Anmeldung für Makler und Prüfer (ADR 0007). Die Sitzung steht in einem signierten Cookie.
// Der Server prüft bei jedem Aufruf, ob es das Konto noch gibt und das Passwort noch dasselbe ist.

export type Rolle = "makler" | "pruefer";

export const ANMELDE_COOKIE = "ib_a";
export const SITZUNG_DAUER_MS = 8 * 60 * 60 * 1000;
export const LOGIN_FORM = /^[a-z0-9._-]{3,40}$/;
export const MIN_PASSWORT = 10;
export const MAX_PASSWORT = 200;

export const START: Record<Rolle, string> = { makler: "/makler", pruefer: "/pruefer" };
export const ROLLE_TEXT: Record<Rolle, string> = { makler: "Makler", pruefer: "Prüfer" };

export interface Konto {
  rolle: Rolle;
  kennung: string;
  name: string;
  /** Nur beim Makler. */
  firma: string | null;
  /** Kurzer Abdruck des Passwort-Hashs. Ändert sich das Passwort, gelten alte Sitzungen nicht mehr. */
  stempel: string;
}

const stempelVon = (passwortHash: string): string => createHash("sha256").update(passwortHash).digest("hex").slice(0, 16);

interface KontoZeile {
  kennung: string;
  name: string;
  firma?: string;
  login: string | null;
  passwort_hash: string | null;
}

function alsKonto(rolle: Rolle, z: KontoZeile | undefined): (Konto & { hash: string }) | null {
  if (!z?.login || !z.passwort_hash) return null;
  return { rolle, kennung: z.kennung, name: z.name, firma: z.firma ?? null, stempel: stempelVon(z.passwort_hash), hash: z.passwort_hash };
}

const TABELLE: Record<Rolle, string> = {
  makler: "SELECT kennung, name, firma, login, passwort_hash FROM makler",
  pruefer: "SELECT kennung, name, login, passwort_hash FROM pruefer",
};

/** Das Konto zu einer Sitzung. null, wenn es gesperrt ist oder nicht existiert. */
export function ladeKonto(db: DatabaseSync, rolle: Rolle, kennung: string): Konto | null {
  const z = db.prepare(`${TABELLE[rolle]} WHERE kennung = ?`).get(kennung) as KontoZeile | undefined;
  const k = alsKonto(rolle, z);
  if (!k) return null;
  const { hash: _hash, ...konto } = k;
  return konto;
}

/** Welche Rollen haben überhaupt einen Zugang? Die Anmeldeseite sagt es, wenn keiner eingerichtet ist. */
export function eingerichteteRollen(db: DatabaseSync): Rolle[] {
  return (["pruefer", "makler"] as const).filter(
    (r) => db.prepare(`SELECT 1 AS da FROM ${r} WHERE login IS NOT NULL AND passwort_hash IS NOT NULL LIMIT 1`).get() !== undefined,
  );
}

// Unbekannte Logins rechnen gegen diesen Hash. So dauert die Antwort gleich lang, ob es das Konto gibt oder nicht.
let leerlauf: string | null = null;

/** Prüft Login und Passwort. null bei jedem Fehler, ohne zu sagen, woran es lag. */
export function pruefeAnmeldung(db: DatabaseSync, loginRoh: string, passwort: string): Konto | null {
  const login = loginRoh.trim().toLowerCase();
  if (passwort.length > MAX_PASSWORT) return null;
  let treffer: (Konto & { hash: string }) | null = null;
  if (LOGIN_FORM.test(login)) {
    for (const rolle of ["pruefer", "makler"] as const) {
      treffer ??= alsKonto(rolle, db.prepare(`${TABELLE[rolle]} WHERE login = ?`).get(login) as KontoZeile | undefined);
    }
  }
  if (!treffer) {
    leerlauf ??= hashePasswort("kein-konto-nur-zeitausgleich");
    pruefePasswort(passwort, leerlauf);
    return null;
  }
  if (!pruefePasswort(passwort, treffer.hash)) return null;
  const { hash: _hash, ...konto } = treffer;
  return konto;
}

const signiere = (geheimnis: string, daten: string): Buffer => createHmac("sha256", geheimnis).update(`anmeldung:${daten}`).digest();

/** Der Wert des Sitzungs-Cookies: Rolle, Kennung, Ablauf und Passwort-Stempel, signiert mit dem Geheimnis des Servers. */
export function schreibeSitzung(geheimnis: string, k: Pick<Konto, "rolle" | "kennung" | "stempel">, jetztMs: number = Date.now()): string {
  const daten = Buffer.from(JSON.stringify({ r: k.rolle, k: k.kennung, e: jetztMs + SITZUNG_DAUER_MS, p: k.stempel })).toString("base64url");
  return `${daten}.${signiere(geheimnis, daten).toString("base64url")}`;
}

export interface SitzungsInhalt {
  rolle: Rolle;
  kennung: string;
  stempel: string;
}

/** Liest den Cookie. null, wenn die Signatur nicht stimmt, die Sitzung abgelaufen ist oder die Form nicht passt. */
export function leseSitzung(geheimnis: string, wert: string | undefined, jetztMs: number = Date.now()): SitzungsInhalt | null {
  if (!wert || wert.length > 600) return null;
  const teile = wert.split(".");
  if (teile.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(teile[0]!) || !/^[A-Za-z0-9_-]{43}$/.test(teile[1]!)) return null;
  const soll = signiere(geheimnis, teile[0]!);
  const ist = Buffer.from(teile[1]!, "base64url");
  if (ist.length !== soll.length || !timingSafeEqual(ist, soll)) return null;
  try {
    const d = JSON.parse(Buffer.from(teile[0]!, "base64url").toString("utf8")) as Record<string, unknown>;
    if ((d.r !== "makler" && d.r !== "pruefer") || typeof d.k !== "string" || typeof d.p !== "string") return null;
    if (typeof d.e !== "number" || d.e <= jetztMs) return null;
    return { rolle: d.r, kennung: d.k, stempel: d.p };
  } catch {
    return null;
  }
}

/** Das angemeldete Konto zu einem Cookie. Prüft gegen die Datenbank: gesperrt oder neues Passwort heißt abgemeldet. */
export function kontoAusCookie(db: DatabaseSync, geheimnis: string, wert: string | undefined, jetztMs: number = Date.now()): Konto | null {
  const s = leseSitzung(geheimnis, wert, jetztMs);
  if (!s) return null;
  const konto = ladeKonto(db, s.rolle, s.kennung);
  return konto && konto.stempel === s.stempel ? konto : null;
}

/** Wohin nach der Anmeldung? Nur auf eine Seite der eigenen Rolle, nie nach außen. */
export function zielNachAnmeldung(rolle: Rolle, weiter: unknown): string {
  const start = START[rolle];
  if (typeof weiter !== "string" || weiter.length > 200) return start;
  if (!/^\/[A-Za-z0-9_\-/.]*$/.test(weiter) || weiter.includes("//") || weiter.includes("..")) return start;
  return weiter === start || weiter.startsWith(`${start}/`) ? weiter : start;
}
