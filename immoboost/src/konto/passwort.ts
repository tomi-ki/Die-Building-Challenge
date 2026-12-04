import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Passwörter stehen nie im Klartext in der Datenbank, nur als scrypt-Hash mit eigenem Salz (ADR 0007).
// Gespeicherte Form: scrypt$N$r$p$Salz$Hash, Salz und Hash in base64url. Die Kosten stehen im Hash,
// damit sie später steigen können, ohne alte Hashes ungültig zu machen.

export interface ScryptKosten {
  N: number;
  r: number;
  p: number;
}

/** Empfehlung von OWASP für scrypt: N = 2^17, r = 8, p = 1. Braucht rund 128 MB und einige Zehntelsekunden. */
export const STANDARD_KOSTEN: ScryptKosten = { N: 2 ** 17, r: 8, p: 1 };

const HASH_BYTES = 64;
const SALZ_BYTES = 16;
const MIN_N = 2 ** 10;
const MAX_N = 2 ** 20;
const FORM = /^scrypt\$(\d{1,8})\$(\d{1,2})\$(\d{1,2})\$([A-Za-z0-9_-]{8,64})\$([A-Za-z0-9_-]{20,128})$/;

function rechne(passwort: string, salz: Buffer, k: ScryptKosten, bytes: number): Buffer {
  // NFKC: Dasselbe Passwort ergibt denselben Hash, egal wie die Tastatur Umlaute zusammensetzt.
  return scryptSync(passwort.normalize("NFKC"), salz, bytes, { N: k.N, r: k.r, p: k.p, maxmem: 256 * k.N * k.r });
}

export function hashePasswort(passwort: string, kosten: ScryptKosten = STANDARD_KOSTEN): string {
  const salz = randomBytes(SALZ_BYTES);
  const hash = rechne(passwort, salz, kosten, HASH_BYTES);
  return `scrypt$${kosten.N}$${kosten.r}$${kosten.p}$${salz.toString("base64url")}$${hash.toString("base64url")}`;
}

/** Prüft ein Passwort gegen den gespeicherten Hash. Ein kaputter Hash ergibt false, nie einen Fehler. */
export function pruefePasswort(passwort: string, gespeichert: string): boolean {
  const m = FORM.exec(gespeichert);
  if (!m) return false;
  const kosten: ScryptKosten = { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) };
  // Kosten außerhalb des erwarteten Rahmens rechnet der Server nicht: zu billig wäre unsicher, zu teuer legt ihn lahm.
  const zweierpotenz = Number.isInteger(Math.log2(kosten.N));
  if (!zweierpotenz || kosten.N < MIN_N || kosten.N > MAX_N || kosten.r < 1 || kosten.r > 16 || kosten.p < 1 || kosten.p > 4) return false;
  const soll = Buffer.from(m[5]!, "base64url");
  if (soll.length < 32) return false;
  try {
    const ist = rechne(passwort, Buffer.from(m[4]!, "base64url"), kosten, soll.length);
    return timingSafeEqual(ist, soll);
  } catch {
    return false;
  }
}
