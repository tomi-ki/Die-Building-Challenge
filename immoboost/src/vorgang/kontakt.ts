import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { jetzt } from "../db.js";
import { bestaetigungsMail, reportMail } from "../mail/vorlagen.js";
import { ladeVorgang, leseZustand, setzeZustand, type Abhaengigkeiten } from "./dienst.js";

/** Wortlaut, dem der Verkäufer zustimmt. Bei jeder Änderung des Textes die Fassung hochzählen. */
export const EINWILLIGUNG_REPORT = {
  fassung: "report-1",
  text: "Ich möchte den Report und das Angebot für eine neue Anzeige per E-Mail erhalten. Die Einwilligung kann ich jederzeit über den Link in jeder Mail widerrufen.",
};

export const BESTAETIGUNG_GUELTIG_MS = 24 * 60 * 60 * 1000;
export const MAX_BESTAETIGUNGSMAILS = 3;
export const PREIS_ANZEIGE_EUR = 15;

const TOKEN_FORM = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_FORM = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;.]{2,}$/;

export function istEmail(s: string): boolean {
  return s.length <= 254 && EMAIL_FORM.test(s);
}

/** "herr.k@beispiel.de" wird "he•••@beispiel.de". Die Seite zeigt nie die ganze Adresse. */
export function maskiereEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`;
}

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Abmelde-Links tragen keine gespeicherte Kennung, sondern eine Signatur über den Vorgang. */
export function abmeldeSignatur(geheimnis: string, id: string): string {
  return createHmac("sha256", geheimnis).update(`abmelden:${id}`).digest("hex");
}

export function abmeldeLink(basisUrl: string, geheimnis: string, id: string): string {
  return `${basisUrl}/abmelden/${id}/${abmeldeSignatur(geheimnis, id)}`;
}

export function signaturStimmt(geheimnis: string, id: string, signatur: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(signatur)) return false;
  return timingSafeEqual(Buffer.from(abmeldeSignatur(geheimnis, id), "hex"), Buffer.from(signatur, "hex"));
}

export interface KontaktAnsicht {
  emailMaskiert: string;
  bestaetigt: boolean;
  mailsGesendet: number;
}

export function ladeKontakt(d: Pick<Abhaengigkeiten, "db">, id: string): KontaktAnsicht | null {
  const k = d.db.prepare("SELECT email, bestaetigt_am, mails_gesendet FROM kontakt WHERE vorgang_id = ?").get(id) as
    | { email: string; bestaetigt_am: string | null; mails_gesendet: number }
    | undefined;
  if (!k) return null;
  return { emailMaskiert: maskiereEmail(k.email), bestaetigt: k.bestaetigt_am !== null, mailsGesendet: k.mails_gesendet };
}

export type AnforderungErgebnis = { ok: true } | { ok: false; grund: "unbekannt" | "zustand" | "email" | "zu_oft" };

/**
 * Schritt 1 des Double-Opt-in: Adresse merken, Bestätigungsmail schicken.
 * Die Adresse gilt erst nach dem Klick auf den Link. Bis dahin gibt es keinen Report.
 */
export async function fordereReportAn(
  d: Abhaengigkeiten,
  id: string,
  emailRoh: string,
  jetztMs: number = Date.now(),
): Promise<AnforderungErgebnis> {
  const zustand = leseZustand(d.db, id);
  if (!zustand) return { ok: false, grund: "unbekannt" };
  if (zustand !== "geprueft" && zustand !== "mail_offen") return { ok: false, grund: "zustand" };
  const email = emailRoh.trim();
  if (!istEmail(email)) return { ok: false, grund: "email" };
  const bisher = d.db.prepare("SELECT mails_gesendet FROM kontakt WHERE vorgang_id = ?").get(id) as
    | { mails_gesendet: number }
    | undefined;
  if (bisher && bisher.mails_gesendet >= MAX_BESTAETIGUNGSMAILS) return { ok: false, grund: "zu_oft" };

  const token = randomBytes(32).toString("base64url");
  const bis = new Date(jetztMs + BESTAETIGUNG_GUELTIG_MS).toISOString();
  d.db.exec("BEGIN");
  try {
    d.db
      .prepare(
        `INSERT INTO kontakt (vorgang_id, email, bestaetigung_hash, bestaetigung_bis, mails_gesendet)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT (vorgang_id) DO UPDATE SET email = excluded.email, bestaetigung_hash = excluded.bestaetigung_hash,
           bestaetigung_bis = excluded.bestaetigung_bis, mails_gesendet = mails_gesendet + 1`,
      )
      .run(id, email, hash(token), bis);
    if (zustand === "geprueft") setzeZustand(d.db, id, "mail_offen");
    // Die Löschfrist für unbestätigte Vorgänge zählt ab der letzten Anforderung.
    else d.db.prepare("UPDATE vorgang SET geaendert_am = ? WHERE id = ?").run(new Date(jetztMs).toISOString(), id);
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }

  const titel = ladeVorgang(d.db, id)?.eckdaten?.titel ?? null;
  const m = bestaetigungsMail({ basisUrl: d.konfig.basisUrl, token, titel });
  await d.mailer.sende({ vorgangId: id, art: "bestaetigung", empfaenger: email, betreff: m.betreff, text: m.text });
  d.log("mail", { vorgang: id, art: "bestaetigung" });
  return { ok: true };
}

/** Schickt die Report-Mail mit dem Angebot und schließt die Stufe ab. */
async function stelleReportZu(d: Abhaengigkeiten, id: string): Promise<void> {
  const v = ladeVorgang(d.db, id);
  const k = d.db.prepare("SELECT email FROM kontakt WHERE vorgang_id = ?").get(id) as { email: string } | undefined;
  if (!v?.bewertung || !k) throw new Error(`Report nicht zustellbar: ${id}`);
  const m = reportMail({
    basisUrl: d.konfig.basisUrl,
    id,
    score: v.bewertung.score,
    preisAnzeigeEur: PREIS_ANZEIGE_EUR,
    abmeldeLink: abmeldeLink(d.konfig.basisUrl, d.geheimnis, id),
  });
  await d.mailer.sende({ vorgangId: id, art: "report", empfaenger: k.email, betreff: m.betreff, text: m.text });
  setzeZustand(d.db, id, "report_fertig");
  d.log("mail", { vorgang: id, art: "report" });
}

export type BestaetigungErgebnis = { ok: true; id: string } | { ok: false; grund: "unbekannt" | "abgelaufen" };

/**
 * Schritt 2 des Double-Opt-in: Der Klick auf den Link bestätigt die Adresse,
 * speichert die Einwilligung mit Wortlaut und Zeitpunkt und stellt den Report zu.
 * Ein zweiter Klick auf denselben Link führt nur noch zum Report.
 */
export async function bestaetige(
  d: Abhaengigkeiten,
  token: string,
  jetztMs: number = Date.now(),
): Promise<BestaetigungErgebnis> {
  if (!TOKEN_FORM.test(token)) return { ok: false, grund: "unbekannt" };
  const k = d.db
    .prepare("SELECT vorgang_id, bestaetigung_bis, bestaetigt_am FROM kontakt WHERE bestaetigung_hash = ?")
    .get(hash(token)) as { vorgang_id: string; bestaetigung_bis: string; bestaetigt_am: string | null } | undefined;
  if (!k) return { ok: false, grund: "unbekannt" };
  const id = k.vorgang_id;
  const zustand = leseZustand(d.db, id);
  if (!zustand) return { ok: false, grund: "unbekannt" };

  if (k.bestaetigt_am === null) {
    if (Date.parse(k.bestaetigung_bis) < jetztMs) return { ok: false, grund: "abgelaufen" };
    if (zustand !== "mail_offen") return { ok: false, grund: "unbekannt" };
    d.db.exec("BEGIN");
    try {
      const zeit = new Date(jetztMs).toISOString();
      d.db.prepare("UPDATE kontakt SET bestaetigt_am = ? WHERE vorgang_id = ?").run(zeit, id);
      d.db
        .prepare(
          "INSERT INTO einwilligung (vorgang_id, art, fassung, textfassung, erteilt_am) VALUES (?, 'report_mail', ?, ?, ?)",
        )
        .run(id, EINWILLIGUNG_REPORT.fassung, EINWILLIGUNG_REPORT.text, zeit);
      setzeZustand(d.db, id, "bestaetigt");
      d.db.exec("COMMIT");
    } catch (fehler) {
      d.db.exec("ROLLBACK");
      throw fehler;
    }
    d.log("bestaetigt", { vorgang: id });
    await stelleReportZu(d, id);
    return { ok: true, id };
  }

  // Schon bestätigt. Ist die Report-Mail beim ersten Klick gescheitert, holt der zweite Klick sie nach.
  if (zustand === "bestaetigt") await stelleReportZu(d, id);
  return { ok: true, id };
}

/**
 * Widerruf der Einwilligung für Mails: Adresse und gespeicherte Mails werden gelöscht.
 * Der Nachweis der früheren Einwilligung (Wortlaut, Zeitpunkte) bleibt, ohne Adresse.
 */
export function widerrufe(d: Abhaengigkeiten, id: string, signatur: string): boolean {
  if (!leseZustand(d.db, id) || !signaturStimmt(d.geheimnis, id, signatur)) return false;
  d.db.exec("BEGIN");
  try {
    d.db
      .prepare(
        "UPDATE einwilligung SET widerrufen_am = ? WHERE vorgang_id = ? AND art = 'report_mail' AND widerrufen_am IS NULL",
      )
      .run(jetzt(), id);
    d.db.prepare("DELETE FROM mail WHERE vorgang_id = ?").run(id);
    d.db.prepare("DELETE FROM kontakt WHERE vorgang_id = ?").run(id);
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("widerruf", { vorgang: id, art: "report_mail" });
  return true;
}
