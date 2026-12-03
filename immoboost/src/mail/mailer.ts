import type { DatabaseSync } from "node:sqlite";
import { jetzt } from "../db.js";

export type MailArt = "bestaetigung" | "report" | "weitergabe" | "dossier";

export interface Mail {
  vorgangId: string;
  art: MailArt;
  empfaenger: string;
  betreff: string;
  text: string;
}

/**
 * Versand einer Mail. In der Demo gibt es nur das Postfach (ADR 0004):
 * Die Mail wird gespeichert und in der Postfach-Ansicht gezeigt, nichts verlässt den Rechner.
 * Ein echter Versender (zum Beispiel Kit) bekäme dieselbe Schnittstelle.
 */
export interface Mailer {
  readonly name: "postfach";
  sende(mail: Mail): Promise<void>;
}

export const ABSENDER = "ImmoBoost Demo <demo@immoboost.invalid>";

export function erstellePostfachMailer(db: DatabaseSync): Mailer {
  return {
    name: "postfach",
    async sende(m: Mail): Promise<void> {
      db.prepare(
        "INSERT INTO mail (vorgang_id, art, empfaenger, betreff, text, erstellt_am) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(m.vorgangId, m.art, m.empfaenger, m.betreff, m.text, jetzt());
    },
  };
}

export interface GespeicherteMail extends Mail {
  id: number;
  erstelltAm: string;
}

interface Zeile {
  id: number;
  vorgang_id: string;
  art: MailArt;
  empfaenger: string;
  betreff: string;
  text: string;
  erstellt_am: string;
}

const alsMail = (z: Zeile): GespeicherteMail => ({
  id: z.id,
  vorgangId: z.vorgang_id,
  art: z.art,
  empfaenger: z.empfaenger,
  betreff: z.betreff,
  text: z.text,
  erstelltAm: z.erstellt_am,
});

/** Alle gespeicherten Mails, neueste zuerst. */
export function listeMails(db: DatabaseSync, hoechstens = 200): GespeicherteMail[] {
  const zeilen = db.prepare("SELECT * FROM mail ORDER BY id DESC LIMIT ?").all(hoechstens) as unknown as Zeile[];
  return zeilen.map(alsMail);
}

export function ladeMail(db: DatabaseSync, id: number): GespeicherteMail | null {
  if (!Number.isInteger(id) || id < 1) return null;
  const zeile = db.prepare("SELECT * FROM mail WHERE id = ?").get(id) as unknown as Zeile | undefined;
  return zeile ? alsMail(zeile) : null;
}
