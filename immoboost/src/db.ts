import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

// Jede Migration läuft genau einmal, in dieser Reihenfolge. Neue Tabellen kommen als neuer Eintrag ans Ende.
const MIGRATIONEN: string[] = [
  `
  CREATE TABLE einstellung (
    schluessel TEXT PRIMARY KEY,
    wert TEXT NOT NULL
  );
  CREATE TABLE makler (
    kennung TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    firma TEXT NOT NULL,
    login TEXT UNIQUE,
    passwort_hash TEXT
  );
  CREATE TABLE vorgang (
    id TEXT PRIMARY KEY,
    zustand TEXT NOT NULL,
    makler_kennung TEXT REFERENCES makler(kennung),
    fehler TEXT,
    fehler_detail TEXT,
    erstellt_am TEXT NOT NULL,
    geaendert_am TEXT NOT NULL
  );
  CREATE TABLE anzeige (
    vorgang_id TEXT PRIMARY KEY REFERENCES vorgang(id) ON DELETE CASCADE,
    quelle TEXT NOT NULL CHECK (quelle IN ('text', 'demo', 'link')),
    link TEXT,
    rohtext TEXT NOT NULL,
    eckdaten_json TEXT
  );
  CREATE TABLE bild (
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    nummer INTEGER NOT NULL,
    datei TEXT NOT NULL,
    ki_datei TEXT NOT NULL,
    breite INTEGER NOT NULL,
    hoehe INTEGER NOT NULL,
    PRIMARY KEY (vorgang_id, nummer)
  );
  CREATE TABLE bewertung (
    vorgang_id TEXT PRIMARY KEY REFERENCES vorgang(id) ON DELETE CASCADE,
    score INTEGER NOT NULL,
    bereiche_json TEXT NOT NULL,
    verworfen_json TEXT NOT NULL,
    hebel_json TEXT NOT NULL,
    kurzurteil TEXT NOT NULL,
    marktband_json TEXT,
    gewichte_fassung TEXT NOT NULL,
    pruefer TEXT NOT NULL,
    erstellt_am TEXT NOT NULL
  );
  CREATE TABLE ki_lauf (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT,
    zweck TEXT NOT NULL,
    modell TEXT NOT NULL,
    eingabe_tokens INTEGER NOT NULL,
    ausgabe_tokens INTEGER NOT NULL,
    cache_lese_tokens INTEGER NOT NULL,
    cache_schreib_tokens INTEGER NOT NULL,
    kosten_usd REAL,
    dauer_ms INTEGER NOT NULL,
    stop_reason TEXT,
    erstellt_am TEXT NOT NULL
  );
  `,
  // 2: Report gegen bestätigte E-Mail, Postfach, simulierte Zahlung, erzeugte Dokumente
  `
  ALTER TABLE bewertung ADD COLUMN fragen_json TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE bewertung ADD COLUMN bilder_json TEXT NOT NULL DEFAULT '[]';
  CREATE TABLE kontakt (
    vorgang_id TEXT PRIMARY KEY REFERENCES vorgang(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    bestaetigung_hash TEXT NOT NULL,
    bestaetigung_bis TEXT NOT NULL,
    bestaetigt_am TEXT,
    mails_gesendet INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX kontakt_bestaetigung ON kontakt(bestaetigung_hash);
  CREATE TABLE einwilligung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    art TEXT NOT NULL CHECK (art IN ('report_mail', 'makler_weitergabe')),
    fassung TEXT NOT NULL,
    textfassung TEXT NOT NULL,
    erteilt_am TEXT NOT NULL,
    widerrufen_am TEXT
  );
  CREATE TABLE zahlung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    stufe TEXT NOT NULL CHECK (stufe IN ('anzeige', 'expose', 'dossier')),
    betrag_eur INTEGER NOT NULL,
    simuliert INTEGER NOT NULL DEFAULT 1 CHECK (simuliert = 1),
    erstellt_am TEXT NOT NULL,
    UNIQUE (vorgang_id, stufe)
  );
  CREATE TABLE mail (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    art TEXT NOT NULL,
    empfaenger TEXT NOT NULL,
    betreff TEXT NOT NULL,
    text TEXT NOT NULL,
    erstellt_am TEXT NOT NULL
  );
  CREATE TABLE dokument (
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    art TEXT NOT NULL CHECK (art IN ('neue_anzeige')),
    inhalt_json TEXT NOT NULL,
    erstellt_am TEXT NOT NULL,
    PRIMARY KEY (vorgang_id, art)
  );
  `,
  // 3: Hausdossier (Eingabe für PriceHubble mit Herkunft je Feld) und Protokoll der Läufe
  `
  CREATE TABLE dossier (
    vorgang_id TEXT PRIMARY KEY REFERENCES vorgang(id) ON DELETE CASCADE,
    titel TEXT NOT NULL,
    eingabe_json TEXT NOT NULL,
    ph_pdf TEXT,
    ph_pdf_quelle TEXT CHECK (ph_pdf_quelle IN ('skript', 'hand')),
    ph_url TEXT,
    freigabe_durch TEXT,
    freigabe_am TEXT,
    erstellt_am TEXT NOT NULL,
    geaendert_am TEXT NOT NULL
  );
  CREATE TABLE ph_lauf (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    ziel TEXT NOT NULL CHECK (ziel IN ('nachbau', 'echt')),
    status TEXT NOT NULL CHECK (status IN ('laeuft', 'fertig', 'mensch_uebernimmt')),
    grund TEXT,
    detail TEXT,
    dash_url TEXT,
    schritte_json TEXT NOT NULL DEFAULT '[]',
    gestartet_am TEXT NOT NULL,
    beendet_am TEXT
  );
  CREATE INDEX ph_lauf_vorgang ON ph_lauf(vorgang_id);
  `,
];

export function oeffneDb(pfad: string): DatabaseSync {
  const db = new DatabaseSync(pfad);
  db.exec("PRAGMA foreign_keys = ON");
  if (pfad !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)");
  const zeile = db.prepare("SELECT MAX(version) AS v FROM schema_version").get() as { v: number | null } | undefined;
  const stand = zeile?.v ?? 0;
  for (let i = stand; i < MIGRATIONEN.length; i++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONEN[i]!);
      db.prepare("INSERT INTO schema_version (version) VALUES (?)").run(i + 1);
      db.exec("COMMIT");
    } catch (fehler) {
      db.exec("ROLLBACK");
      throw fehler;
    }
  }
  return db;
}

export function jetzt(): string {
  return new Date().toISOString();
}

/** Legt die Demo-Makler an, falls sie fehlen. Anmeldung und Passwörter kommen mit dem Makler-Dashboard. */
export function saeeDemoDaten(db: DatabaseSync): void {
  db.prepare("INSERT OR IGNORE INTO makler (kennung, name, firma) VALUES (?, ?, ?)").run(
    "demo-makler",
    "Maria Beispiel",
    "Beispiel Immobilien Erfurt",
  );
}

/** Geheimnis für Formular-Token. Wird beim ersten Start erzeugt und in der Datenbank gehalten. */
export function holeGeheimnis(db: DatabaseSync): string {
  const zeile = db.prepare("SELECT wert FROM einstellung WHERE schluessel = 'geheimnis'").get() as
    | { wert: string }
    | undefined;
  if (zeile) return zeile.wert;
  const wert = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO einstellung (schluessel, wert) VALUES ('geheimnis', ?)").run(wert);
  return wert;
}

export interface Makler {
  kennung: string;
  name: string;
  firma: string;
}

export function findeMakler(db: DatabaseSync, kennung: string): Makler | null {
  if (!/^[a-z0-9-]{3,40}$/.test(kennung)) return null;
  const zeile = db.prepare("SELECT kennung, name, firma FROM makler WHERE kennung = ?").get(kennung) as
    | Makler
    | undefined;
  return zeile ?? null;
}
