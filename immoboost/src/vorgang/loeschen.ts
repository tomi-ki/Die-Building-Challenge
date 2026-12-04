import { rmSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Zustand } from "../domain/zustand.js";
import { istVorgangsId } from "./dienst.js";

/** Zustände ohne bestätigte E-Mail. Solche Vorgänge leben höchstens 24 Stunden. */
export const UNBESTAETIGT: readonly Zustand[] = ["eingegeben", "kein_ergebnis", "geprueft", "mail_offen"];
export const LOESCHFRIST_MS = 24 * 60 * 60 * 1000;

/** Löscht einen Vorgang mit allem, was daran hängt: Zeilen in der Datenbank, Bilder, PDFs. */
export function loescheVorgang(db: DatabaseSync, datenOrdner: string, id: string): void {
  if (!istVorgangsId(id)) throw new Error("Ungültige Vorgangs-ID");
  db.prepare("DELETE FROM vorgang WHERE id = ?").run(id);
  for (const ordner of ["uploads", "pdf"]) {
    rmSync(path.join(datenOrdner, ordner, id), { recursive: true, force: true });
  }
}

/**
 * Löscht alle Vorgänge ohne bestätigte E-Mail, die seit 24 Stunden nicht mehr bewegt wurden.
 * Gibt die Zahl der gelöschten Vorgänge zurück.
 */
export function loescheUnbestaetigte(db: DatabaseSync, datenOrdner: string, jetztMs: number = Date.now()): number {
  const grenze = new Date(jetztMs - LOESCHFRIST_MS).toISOString();
  const platzhalter = UNBESTAETIGT.map(() => "?").join(", ");
  const zeilen = db
    .prepare(`SELECT id FROM vorgang WHERE zustand IN (${platzhalter}) AND geaendert_am < ?`)
    .all(...UNBESTAETIGT, grenze) as { id: string }[];
  for (const z of zeilen) loescheVorgang(db, datenOrdner, z.id);
  return zeilen.length;
}
