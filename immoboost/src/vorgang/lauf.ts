import type { DatabaseSync } from "node:sqlite";
import { jetzt } from "../db.js";
import { neueSchritte, type Schritt, type Teil } from "../domain/fortschritt.js";
import { istLaufStatus, wechsleLauf, type LaufStatus } from "../domain/zustand.js";

// Fortschritt eines Laufs im Hintergrund (ADR 0009). Der Stand liegt in der Tabelle lauf, damit jede
// Seite und jeder Tab dasselbe sieht und ein Neuladen nichts verliert. Im Arbeitsspeicher liegt nur,
// was sich nicht speichern lässt: der Schalter zum Abbrechen.

export type LaufArt = "check" | "anzeige";

export interface Lauf {
  id: number;
  vorgangId: string;
  art: LaufArt;
  status: LaufStatus;
  schritte: Schritt[];
  gestartetAm: string;
  beendetAm: string | null;
}

export function legeLaufAn(db: DatabaseSync, vorgangId: string, art: LaufArt, plan: readonly string[]): number {
  const r = db
    .prepare("INSERT INTO lauf (vorgang_id, art, status, schritte_json, gestartet_am) VALUES (?, ?, 'laeuft', ?, ?)")
    .run(vorgangId, art, JSON.stringify(neueSchritte(plan)), jetzt());
  return Number(r.lastInsertRowid);
}

interface Zeile {
  id: number;
  vorgang_id: string;
  art: LaufArt;
  status: string;
  schritte_json: string;
  gestartet_am: string;
  beendet_am: string | null;
}

const alsLauf = (z: Zeile): Lauf => ({
  id: z.id,
  vorgangId: z.vorgang_id,
  art: z.art,
  status: istLaufStatus(z.status) ? z.status : "fehler",
  schritte: JSON.parse(z.schritte_json) as Schritt[],
  gestartetAm: z.gestartet_am,
  beendetAm: z.beendet_am,
});

/** Der neueste Lauf dieser Art zum Vorgang oder null. */
export function ladeLauf(db: DatabaseSync, vorgangId: string, art: LaufArt): Lauf | null {
  const z = db.prepare("SELECT * FROM lauf WHERE vorgang_id = ? AND art = ? ORDER BY id DESC LIMIT 1").get(vorgangId, art) as Zeile | undefined;
  return z ? alsLauf(z) : null;
}

/** Schreibt den Fortschritt eines Laufs. Jede Meldung steht sofort in der Datenbank. */
export interface LaufSchreiber {
  readonly id: number;
  /** false, sobald der Lauf beendet ist, auch von außen (Abbruch, Aufräumen nach einem Neustart, Löschen des Vorgangs). Fragt die Datenbank. */
  offen(): boolean;
  /** Der Schritt, der gerade läuft, oder null. */
  laufender(): string | null;
  beginne(key: string): void;
  teil(key: string, teil: Teil): void;
  /** Ein neutraler Fakt zum Schritt. Derselbe Text steht nur einmal da. */
  fakt(key: string, text: string): void;
  /** Ersetzt den Fakt, der mit diesem Anfang beginnt (zum Beispiel "Erkannt:"), statt einen zweiten anzuhängen. */
  setzeFakt(key: string, anfang: string, text: string): void;
  beende(key: string): void;
  /** Der Schritt ist gescheitert. Damit endet der Lauf mit Fehler. */
  scheitere(key: string, grund: string): void;
  schliesse(status: "fertig" | "abgebrochen"): void;
}

export function oeffneSchreiber(db: DatabaseSync, laufId: number): LaufSchreiber {
  const zeile = db.prepare("SELECT status, schritte_json FROM lauf WHERE id = ?").get(laufId) as { status: string; schritte_json: string } | undefined;
  const schritte: Schritt[] = zeile ? (JSON.parse(zeile.schritte_json) as Schritt[]) : [];
  let status: LaufStatus = zeile && istLaufStatus(zeile.status) ? zeile.status : "fehler";
  let offen = status === "laeuft";
  const merke = db.prepare("UPDATE lauf SET schritte_json = ?, status = ?, beendet_am = ? WHERE id = ? AND status = 'laeuft'");
  const lies = db.prepare("SELECT status FROM lauf WHERE id = ?");

  // Ein Lauf schreibt nur, solange er selbst noch läuft. Hat ihn jemand anderes beendet oder gibt es
  // den Vorgang nicht mehr, kommt nichts mehr in die Datenbank.
  const schreibe = (): void => {
    if (!offen) return;
    const r = merke.run(JSON.stringify(schritte), status, status === "laeuft" ? null : jetzt(), laufId);
    if (Number(r.changes) === 0 || status !== "laeuft") offen = false;
  };
  const finde = (key: string): Schritt | undefined => schritte.find((x) => x.key === key);

  return {
    id: laufId,
    offen() {
      if (offen && (lies.get(laufId) as { status: string } | undefined)?.status !== "laeuft") offen = false;
      return offen;
    },
    laufender: () => schritte.find((x) => x.status === "laeuft")?.key ?? null,
    beginne(key) {
      const x = finde(key);
      if (!x || !offen) return;
      x.status = "laeuft";
      x.von = jetzt();
      schreibe();
    },
    teil(key, teil) {
      const x = finde(key);
      if (!x || !offen) return;
      if (x.teil && x.teil.fertig === teil.fertig && x.teil.gesamt === teil.gesamt && x.teil.name === teil.name) return;
      x.teil = teil;
      schreibe();
    },
    fakt(key, text) {
      const x = finde(key);
      if (!x || !offen || x.fakten.includes(text)) return;
      x.fakten.push(text);
      schreibe();
    },
    setzeFakt(key, anfang, text) {
      const x = finde(key);
      if (!x || !offen) return;
      const stelle = x.fakten.findIndex((f) => f.startsWith(anfang));
      if (stelle >= 0 && x.fakten[stelle] === text) return;
      if (stelle >= 0) x.fakten[stelle] = text;
      else x.fakten.push(text);
      schreibe();
    },
    beende(key) {
      const x = finde(key);
      if (!x || !offen) return;
      const zeit = jetzt();
      x.status = "fertig";
      x.von ??= zeit;
      x.bis = zeit;
      schreibe();
    },
    scheitere(key, grund) {
      const x = finde(key) ?? schritte.find((s) => s.status === "laeuft") ?? schritte.find((s) => s.status === "offen");
      if (!offen) return;
      if (x) {
        const zeit = jetzt();
        x.status = "fehler";
        x.fehler = grund;
        x.von ??= zeit;
        x.bis = zeit;
      }
      status = wechsleLauf(status, "fehler");
      schreibe();
    },
    schliesse(ende) {
      if (!offen) return;
      status = wechsleLauf(status, ende);
      schreibe();
    },
  };
}

/** Die Läufe dieses Prozesses mit ihrem Schalter zum Abbrechen. Die App hält genau ein solches Objekt. */
export interface LaufRegister {
  aktiv: Map<string, { abbruch: AbortController; fertig: Promise<unknown> }>;
}

export const neuesRegister = (): LaufRegister => ({ aktiv: new Map() });

export const laufSchluessel = (art: LaufArt | "dossier", vorgangId: string): string => `${art}:${vorgangId}`;

/** Trägt einen Lauf ein. Er trägt sich selbst wieder aus, sobald er fertig ist. */
export function registriere(reg: LaufRegister, schluessel: string, abbruch: AbortController, fertig: Promise<unknown>): void {
  reg.aktiv.set(schluessel, { abbruch, fertig });
  const raus = (): void => {
    if (reg.aktiv.get(schluessel)?.abbruch === abbruch) reg.aktiv.delete(schluessel);
  };
  void fertig.then(raus, raus);
}

/** Wartet, bis kein Lauf mehr arbeitet. Für Tests und für ein geordnetes Ende. */
export async function ruhe(reg: LaufRegister): Promise<void> {
  while (reg.aktiv.size > 0) await Promise.allSettled([...reg.aktiv.values()].map((x) => x.fertig));
}

export type Stopp = "gestoppt" | "laeuft_noch" | "kein_lauf";

/**
 * Bricht einen Lauf ab und wartet höchstens so lange, bis er wirklich steht (AK29: 2 Sekunden).
 * "laeuft_noch" heißt: Das Signal ist raus, der Lauf hat aber in der Frist noch nicht geantwortet.
 */
export async function stoppe(reg: LaufRegister, schluessel: string, wartenMs = 2000): Promise<Stopp> {
  const lauf = reg.aktiv.get(schluessel);
  if (!lauf) return "kein_lauf";
  lauf.abbruch.abort();
  let uhr: NodeJS.Timeout | undefined;
  const frist = new Promise<"frist">((fertig) => {
    uhr = setTimeout(() => fertig("frist"), wartenMs);
  });
  const ende = await Promise.race([lauf.fertig.then(() => "ende" as const, () => "ende" as const), frist]);
  clearTimeout(uhr);
  return ende === "ende" ? "gestoppt" : "laeuft_noch";
}
