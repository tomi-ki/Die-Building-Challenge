import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { findeMakler, jetzt, type Makler } from "../db.js";
import { istMindestens, type Zustand } from "../domain/zustand.js";
import type { Eckdaten } from "../ki/schema.js";
import { weitergabeMail } from "../mail/vorlagen.js";
import { istVorgangsId, leseZustand, type Abhaengigkeiten } from "./dienst.js";

// S7: Der Kontakt des Verkäufers geht nur mit eigener, freiwilliger Einwilligung an den Makler,
// der ImmoBoost empfohlen hat (AK16). Der Makler sieht ausschließlich solche Kontakte (AK17).
// Ein Widerruf löscht die Kontaktdaten beim Lead, der Nachweis der Einwilligung bleibt (AK18).

/** Wortlaut, dem der Verkäufer zustimmt. Bei jeder Änderung des Textes die Fassung hochzählen. */
export const EINWILLIGUNG_MAKLER = { fassung: "makler-1" };

export function weitergabeText(m: Makler): string {
  return `Ich bin einverstanden, dass ImmoBoost meine E-Mail-Adresse, die hier freiwillig angegebenen Kontaktdaten (Name, Telefon) und die Eckdaten meiner Anzeige mit Score und Stand an ${m.name}, ${m.firma}, weitergibt, damit ich zum Verkauf meiner Immobilie kontaktiert werden kann. Die Einwilligung ist freiwillig. Report und Hausdossier erhalte ich auch ohne sie. Ich kann sie jederzeit widerrufen.`;
}

export const LEAD_STATUS = ["neu", "kontaktiert", "termin", "kein_interesse"] as const;
export type LeadStatus = (typeof LEAD_STATUS)[number];
export const LEAD_STATUS_TEXT: Record<LeadStatus, string> = {
  neu: "neu",
  kontaktiert: "kontaktiert",
  termin: "Termin",
  kein_interesse: "kein Interesse",
};

export const MAX_NOTIZ = 1000;
const MAX_NAME = 80;
const TELEFON_FORM = /^\+?[0-9][0-9 ()/-]{4,24}$/;

/** Signatur für den Widerrufs-Link in Mails. Eigener Zweck, damit sie zu keinem anderen Link passt. */
function signatur(geheimnis: string, id: string): string {
  return createHmac("sha256", geheimnis).update(`weitergabe:${id}`).digest("hex");
}

export function weitergabeLink(basisUrl: string, geheimnis: string, id: string): string {
  return `${basisUrl}/weitergabe-widerrufen/${id}/${signatur(geheimnis, id)}`;
}

export function weitergabeSignaturStimmt(geheimnis: string, id: string, s: string): boolean {
  if (!istVorgangsId(id) || !/^[0-9a-f]{64}$/.test(s)) return false;
  return timingSafeEqual(Buffer.from(signatur(geheimnis, id), "hex"), Buffer.from(s, "hex"));
}

export interface WeitergabeAnsicht {
  makler: Makler;
  /** Der Wortlaut, wie er jetzt zur Einwilligung angeboten wird. */
  text: string;
  /** Die geltende Einwilligung oder null. */
  aktiv: { erteiltAm: string; text: string } | null;
  /** false = Es gibt keine bestätigte E-Mail-Adresse, die weitergegeben werden könnte. */
  moeglich: boolean;
}

function maklerDesVorgangs(d: Pick<Abhaengigkeiten, "db">, id: string): Makler | null {
  if (!istVorgangsId(id)) return null;
  const v = d.db.prepare("SELECT makler_kennung FROM vorgang WHERE id = ?").get(id) as { makler_kennung: string | null } | undefined;
  return v?.makler_kennung ? findeMakler(d.db, v.makler_kennung) : null;
}

function bestaetigteEmail(d: Pick<Abhaengigkeiten, "db">, id: string): string | null {
  const k = d.db.prepare("SELECT email FROM kontakt WHERE vorgang_id = ? AND bestaetigt_am IS NOT NULL").get(id) as { email: string } | undefined;
  return k?.email ?? null;
}

/** Stand der Weitergabe für die Seiten des Verkäufers. null, wenn kein Makler ImmoBoost empfohlen hat. */
export function ladeWeitergabe(d: Pick<Abhaengigkeiten, "db">, id: string): WeitergabeAnsicht | null {
  const makler = maklerDesVorgangs(d, id);
  if (!makler) return null;
  const e = d.db
    .prepare(
      "SELECT erteilt_am, textfassung FROM einwilligung WHERE vorgang_id = ? AND art = 'makler_weitergabe' AND widerrufen_am IS NULL ORDER BY id DESC LIMIT 1",
    )
    .get(id) as { erteilt_am: string; textfassung: string } | undefined;
  return {
    makler,
    text: weitergabeText(makler),
    aktiv: e ? { erteiltAm: e.erteilt_am, text: e.textfassung } : null,
    moeglich: bestaetigteEmail(d, id) !== null,
  };
}

export type EinwilligungErgebnis = { ok: true } | { ok: false; grund: "kein_makler" | "kein_kontakt" | "haken" | "telefon" | "schon" };

const ohneSteuerzeichen = (s: string): string => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/ {2,}/g, " ").trim();

/**
 * Der Verkäufer willigt ein: Die Einwilligung wird mit Wortlaut, Fassung und Zeitpunkt gespeichert,
 * der Lead entsteht mit einer Kopie der Kontaktdaten. Ohne gesetztes Häkchen passiert nichts.
 */
export async function willigeEin(
  d: Abhaengigkeiten,
  id: string,
  e: { haken: boolean; name?: string; telefon?: string },
): Promise<EinwilligungErgebnis> {
  const makler = maklerDesVorgangs(d, id);
  if (!makler) return { ok: false, grund: "kein_makler" };
  if (!e.haken) return { ok: false, grund: "haken" };
  const name = ohneSteuerzeichen(e.name ?? "").slice(0, MAX_NAME);
  const telefon = ohneSteuerzeichen(e.telefon ?? "");
  if (telefon && !TELEFON_FORM.test(telefon)) return { ok: false, grund: "telefon" };
  const email = bestaetigteEmail(d, id);
  const zustand = leseZustand(d.db, id);
  if (!email || !zustand || !istMindestens(zustand, "report_fertig")) return { ok: false, grund: "kein_kontakt" };
  if (ladeWeitergabe(d, id)?.aktiv) return { ok: false, grund: "schon" };

  const zeit = jetzt();
  d.db.exec("BEGIN");
  try {
    const r = d.db
      .prepare("INSERT INTO einwilligung (vorgang_id, art, fassung, textfassung, erteilt_am) VALUES (?, 'makler_weitergabe', ?, ?, ?)")
      .run(id, EINWILLIGUNG_MAKLER.fassung, weitergabeText(makler), zeit);
    // Nach einem Widerruf gibt es die Zeile noch, ohne Kontaktdaten. Eine neue Einwilligung füllt sie wieder.
    d.db
      .prepare(
        `INSERT INTO lead (vorgang_id, kennung, makler_kennung, einwilligung_id, status, notiz, kontakt_email, kontakt_name, kontakt_telefon, erstellt_am, geaendert_am)
         VALUES (?, ?, ?, ?, 'neu', '', ?, ?, ?, ?, ?)
         ON CONFLICT (vorgang_id) DO UPDATE SET kennung = excluded.kennung, makler_kennung = excluded.makler_kennung,
           einwilligung_id = excluded.einwilligung_id, status = 'neu', notiz = '', kontakt_email = excluded.kontakt_email,
           kontakt_name = excluded.kontakt_name, kontakt_telefon = excluded.kontakt_telefon, erstellt_am = excluded.erstellt_am,
           geaendert_am = excluded.geaendert_am, widerrufen_am = NULL`,
      )
      // Die Kennung ist zufällig und hat nichts mit der Vorgangs-ID zu tun. Jede neue Einwilligung bekommt eine neue.
      .run(id, randomBytes(16).toString("base64url"), makler.kennung, Number(r.lastInsertRowid), email, name || null, telefon || null, zeit, zeit);
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  d.log("einwilligung", { vorgang: id, art: "makler_weitergabe", makler: makler.kennung });

  // Bestätigung mit dem Weg zum Widerruf. Scheitert die Mail, gilt die Einwilligung trotzdem:
  // Der Widerruf steht auch auf jeder Seite des Vorgangs.
  try {
    const m = weitergabeMail({ makler, text: weitergabeText(makler), widerrufLink: weitergabeLink(d.konfig.basisUrl, d.geheimnis, id) });
    await d.mailer.sende({ vorgangId: id, art: "weitergabe", empfaenger: email, betreff: m.betreff, text: m.text });
    d.log("mail", { vorgang: id, art: "weitergabe" });
  } catch (fehler) {
    d.log("mail_fehler", { vorgang: id, art: "weitergabe", fehler: String(fehler).split("\n")[0] });
  }
  return { ok: true };
}

/**
 * Widerruf: Der Kontakt verschwindet aus dem Dashboard, Kontaktdaten und Notiz beim Lead werden gelöscht.
 * Der Nachweis der früheren Einwilligung (Wortlaut, Zeitpunkte) bleibt. false, wenn nichts zu widerrufen war.
 */
export function widerrufeWeitergabe(d: Pick<Abhaengigkeiten, "db" | "log">, id: string): boolean {
  if (!istVorgangsId(id)) return false;
  const zeit = jetzt();
  d.db.exec("BEGIN");
  let geaendert: number;
  try {
    const r = d.db
      .prepare("UPDATE einwilligung SET widerrufen_am = ? WHERE vorgang_id = ? AND art = 'makler_weitergabe' AND widerrufen_am IS NULL")
      .run(zeit, id);
    geaendert = Number(r.changes);
    d.db
      .prepare(
        "UPDATE lead SET kontakt_email = NULL, kontakt_name = NULL, kontakt_telefon = NULL, notiz = '', widerrufen_am = ?, geaendert_am = ? WHERE vorgang_id = ? AND widerrufen_am IS NULL",
      )
      .run(zeit, zeit, id);
    d.db.exec("COMMIT");
  } catch (fehler) {
    d.db.exec("ROLLBACK");
    throw fehler;
  }
  if (geaendert > 0) d.log("widerruf", { vorgang: id, art: "makler_weitergabe" });
  return geaendert > 0;
}

export interface LeadAnsicht {
  /** Unter dieser Kennung arbeitet der Makler mit dem Lead. Nur sie steht im Dashboard. */
  kennung: string;
  /** Nur für den Server. Die Vorgangs-ID gehört dem Verkäufer und darf nie auf eine Seite des Maklers. */
  vorgangId: string;
  objekt: string | null;
  ort: string | null;
  score: number | null;
  scoreNachher: number | null;
  stufe: string;
  kontaktEmail: string;
  kontaktName: string | null;
  kontaktTelefon: string | null;
  einwilligungAm: string;
  einwilligungFassung: string;
  einwilligungText: string;
  status: LeadStatus;
  notiz: string;
  erstelltAm: string;
}

/** Wie weit der Verkäufer auf der Treppe ist, in Worten für den Makler. */
export function stufeText(z: Zustand): string {
  if (z === "gesendet") return "Hausdossier geliefert";
  if (istMindestens(z, "dossier_bezahlt")) return "Hausdossier bestellt (300 €)";
  if (istMindestens(z, "anzeige_bezahlt")) return "Neue Anzeige (15 €)";
  return "Report";
}

/**
 * Die Leads eines Maklers, der neueste zuerst. Die Abfrage hängt an der Kennung des angemeldeten
 * Maklers und an einer geltenden Einwilligung: Fremde und widerrufene Kontakte kommen nie heraus.
 */
export function listeLeads(d: Pick<Abhaengigkeiten, "db">, maklerKennung: string): LeadAnsicht[] {
  const zeilen = d.db
    .prepare(
      `SELECT l.vorgang_id, l.kennung, l.status, l.notiz, l.kontakt_email, l.kontakt_name, l.kontakt_telefon, l.erstellt_am,
              v.zustand, a.eckdaten_json, b.score, e.erteilt_am, e.fassung, e.textfassung,
              (SELECT inhalt_json FROM dokument x WHERE x.vorgang_id = l.vorgang_id AND x.art = 'neue_anzeige') AS anzeige_json
         FROM lead l
         JOIN vorgang v ON v.id = l.vorgang_id
         JOIN anzeige a ON a.vorgang_id = l.vorgang_id
         JOIN einwilligung e ON e.id = l.einwilligung_id AND e.widerrufen_am IS NULL
         LEFT JOIN bewertung b ON b.vorgang_id = l.vorgang_id
        WHERE l.makler_kennung = ? AND l.widerrufen_am IS NULL AND l.kontakt_email IS NOT NULL AND l.kennung IS NOT NULL
        ORDER BY l.erstellt_am DESC, l.vorgang_id`,
    )
    .all(maklerKennung) as unknown as {
    vorgang_id: string;
    kennung: string;
    status: LeadStatus;
    notiz: string;
    kontakt_email: string;
    kontakt_name: string | null;
    kontakt_telefon: string | null;
    erstellt_am: string;
    zustand: Zustand;
    eckdaten_json: string | null;
    score: number | null;
    erteilt_am: string;
    fassung: string;
    textfassung: string;
    anzeige_json: string | null;
  }[];
  return zeilen.map((z) => {
    const e = z.eckdaten_json ? (JSON.parse(z.eckdaten_json) as Eckdaten) : null;
    const nachher = z.anzeige_json ? ((JSON.parse(z.anzeige_json) as { nachher: { score: number } | null }).nachher?.score ?? null) : null;
    return {
      kennung: z.kennung,
      vorgangId: z.vorgang_id,
      objekt: e?.titel ?? null,
      ort: e ? [e.plz, e.ort].filter(Boolean).join(" ") || null : null,
      score: z.score,
      scoreNachher: nachher,
      stufe: stufeText(z.zustand),
      kontaktEmail: z.kontakt_email,
      kontaktName: z.kontakt_name,
      kontaktTelefon: z.kontakt_telefon,
      einwilligungAm: z.erteilt_am,
      einwilligungFassung: z.fassung,
      einwilligungText: z.textfassung,
      status: z.status,
      notiz: z.notiz,
      erstelltAm: z.erstellt_am,
    };
  });
}

export type LeadAenderung = { ok: true } | { ok: false; grund: "unbekannt" | "status" };

/** Der Makler setzt Status und Notiz. Nur am eigenen Lead und nur, solange die Einwilligung gilt. */
export function aendereLead(
  d: Pick<Abhaengigkeiten, "db" | "log">,
  maklerKennung: string,
  leadKennung: string,
  e: { status: string; notiz: string },
): LeadAenderung {
  if (!/^[A-Za-z0-9_-]{22}$/.test(leadKennung)) return { ok: false, grund: "unbekannt" };
  const eigener = d.db
    .prepare("SELECT vorgang_id FROM lead WHERE kennung = ? AND makler_kennung = ? AND widerrufen_am IS NULL")
    .get(leadKennung, maklerKennung) as { vorgang_id: string } | undefined;
  if (!eigener) return { ok: false, grund: "unbekannt" };
  if (!(LEAD_STATUS as readonly string[]).includes(e.status)) return { ok: false, grund: "status" };
  const notiz = e.notiz.replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, MAX_NOTIZ);
  d.db
    .prepare("UPDATE lead SET status = ?, notiz = ?, geaendert_am = ? WHERE kennung = ? AND makler_kennung = ? AND widerrufen_am IS NULL")
    .run(e.status, notiz, jetzt(), leadKennung, maklerKennung);
  d.log("lead", { vorgang: eigener.vorgang_id, status: e.status });
  return { ok: true };
}
