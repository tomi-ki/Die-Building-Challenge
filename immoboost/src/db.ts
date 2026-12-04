import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hashePasswort, pruefePasswort, type ScryptKosten } from "./konto/passwort.js";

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
  // 4: Anmeldung für Prüfer, Entscheidungen des Prüfers, fertiges Hausdossier, Leads für den Makler
  `
  CREATE TABLE pruefer (
    kennung TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    login TEXT UNIQUE,
    passwort_hash TEXT
  );
  ALTER TABLE dossier ADD COLUMN hausdossier_pdf TEXT;
  ALTER TABLE dossier ADD COLUMN gesendet_am TEXT;
  CREATE TABLE dossier_pruefung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    entscheidung TEXT NOT NULL CHECK (entscheidung IN ('freigegeben', 'zurueckgewiesen')),
    grund TEXT,
    durch TEXT NOT NULL,
    erstellt_am TEXT NOT NULL
  );
  CREATE INDEX dossier_pruefung_vorgang ON dossier_pruefung(vorgang_id);
  CREATE TABLE lead (
    vorgang_id TEXT PRIMARY KEY REFERENCES vorgang(id) ON DELETE CASCADE,
    makler_kennung TEXT NOT NULL REFERENCES makler(kennung),
    einwilligung_id INTEGER NOT NULL REFERENCES einwilligung(id),
    status TEXT NOT NULL DEFAULT 'neu' CHECK (status IN ('neu', 'kontaktiert', 'termin', 'kein_interesse')),
    notiz TEXT NOT NULL DEFAULT '',
    kontakt_email TEXT,
    kontakt_name TEXT,
    kontakt_telefon TEXT,
    erstellt_am TEXT NOT NULL,
    geaendert_am TEXT NOT NULL,
    widerrufen_am TEXT
  );
  CREATE INDEX lead_makler ON lead(makler_kennung);
  `,
  // 5: Der Makler arbeitet mit einer eigenen Kennung des Leads. Die Vorgangs-ID ist der Schlüssel des
  //    Verkäufers zu seinen Seiten und darf im Dashboard nie auftauchen.
  `
  ALTER TABLE lead ADD COLUMN kennung TEXT;
  CREATE UNIQUE INDEX lead_kennung ON lead(kennung);
  `,
  // 6: Marktwert mit Grenzen aus dem PriceHubble-PDF, vom Prüfer eingetragen (AK22, ADR 0008).
  //    Grundlage der Preisempfehlung. Verfällt, wenn ein neues PriceHubble-PDF kommt.
  `
  ALTER TABLE dossier ADD COLUMN marktwert_eur INTEGER;
  ALTER TABLE dossier ADD COLUMN marktwert_unten_eur INTEGER;
  ALTER TABLE dossier ADD COLUMN marktwert_oben_eur INTEGER;
  ALTER TABLE dossier ADD COLUMN marktwert_durch TEXT;
  ALTER TABLE dossier ADD COLUMN marktwert_am TEXT;
  `,
  // 7: Fortschritt langer Läufe (Check, neue Anzeige; AK25 bis AK30, ADR 0009). Nur eine neue Tabelle:
  //    Vorhandene Daten bleiben, wie sie sind. Der Hausdossier-Lauf steht weiter in ph_lauf.
  `
  CREATE TABLE lauf (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    art TEXT NOT NULL CHECK (art IN ('check', 'anzeige')),
    status TEXT NOT NULL CHECK (status IN ('laeuft', 'fertig', 'fehler', 'abgebrochen')),
    schritte_json TEXT NOT NULL,
    gestartet_am TEXT NOT NULL,
    beendet_am TEXT
  );
  CREATE INDEX lauf_vorgang ON lauf(vorgang_id, art);
  `,
  // 8: Bildwerkstatt (AK31 bis AK39, ADR 0010). Nur neue Tabellen und Spalten. KI-Bilder je Vorgang, das Buch
  //    über jede Erzeugung (ohne Fremdschlüssel: Es überlebt das Löschen eines Vorgangs) und die Auswahl des Prüfers.
  `
  ALTER TABLE dossier ADD COLUMN bilder_stand TEXT NOT NULL DEFAULT 'offen' CHECK (bilder_stand IN ('offen', 'freigegeben', 'ohne_ki'));
  ALTER TABLE dossier ADD COLUMN galerie_json TEXT;
  ALTER TABLE dossier ADD COLUMN bilder_durch TEXT;
  ALTER TABLE dossier ADD COLUMN bilder_am TEXT;
  CREATE TABLE bild_buchung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL,
    tag TEXT NOT NULL,
    modell TEXT NOT NULL,
    credits REAL NOT NULL CHECK (credits >= 0),
    status TEXT NOT NULL CHECK (status IN ('reserviert', 'eingelesen', 'verworfen', 'storniert')),
    notiz TEXT,
    erstellt_am TEXT NOT NULL
  );
  CREATE INDEX bild_buchung_tag ON bild_buchung(tag);
  CREATE INDEX bild_buchung_vorgang ON bild_buchung(vorgang_id);
  CREATE TABLE ki_bild (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    art TEXT NOT NULL CHECK (art IN ('aufgewertet', 'vorlage')),
    bezug_bild INTEGER,
    motiv TEXT,
    datei TEXT NOT NULL,
    breite INTEGER NOT NULL,
    hoehe INTEGER NOT NULL,
    modell TEXT NOT NULL,
    credits REAL NOT NULL,
    herkunft TEXT NOT NULL CHECK (herkunft IN ('sitzung', 'hand', 'demo')),
    buchung_id INTEGER NOT NULL REFERENCES bild_buchung(id),
    status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'angenommen', 'verworfen')),
    entschieden_durch TEXT,
    entschieden_am TEXT,
    erstellt_am TEXT NOT NULL,
    CHECK ((art = 'aufgewertet' AND bezug_bild IS NOT NULL AND motiv IS NULL) OR (art = 'vorlage' AND motiv IS NOT NULL AND bezug_bild IS NULL))
  );
  CREATE INDEX ki_bild_vorgang ON ki_bild(vorgang_id);
  `,
  // 9: Entscheidung des Prüfers zur letzten Seite des PriceHubble-Reports (AK31, ADR 0010, Nachtrag 0.8.1).
  //    Dort steht im echten Export die Preisstrategie mit dem Ansprechpartner des Kontos. Leer = noch nicht entschieden.
  `
  ALTER TABLE dossier ADD COLUMN ph_letzte_seite TEXT CHECK (ph_letzte_seite IN ('entfernen', 'behalten'));
  ALTER TABLE dossier ADD COLUMN ph_letzte_seite_durch TEXT;
  ALTER TABLE dossier ADD COLUMN ph_letzte_seite_am TEXT;
  `,
  // 10: Ist und Soll in der Bildwerkstatt (0.9.0, ADR 0010, Nachtrag). Neue Art "einrichtung" (Soll-Bild) und neue
  //     Herkunft "lokal" (nur aufgehellt, ohne KI, ohne Buchung). SQLite ändert keine CHECK-Regel: Die Tabelle
  //     wird neu angelegt, die Zeilen ziehen um. Spaltenfolge bleibt gleich.
  `
  CREATE TABLE ki_bild_neu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vorgang_id TEXT NOT NULL REFERENCES vorgang(id) ON DELETE CASCADE,
    art TEXT NOT NULL CHECK (art IN ('aufgewertet', 'vorlage', 'einrichtung')),
    bezug_bild INTEGER,
    motiv TEXT,
    datei TEXT NOT NULL,
    breite INTEGER NOT NULL,
    hoehe INTEGER NOT NULL,
    modell TEXT NOT NULL,
    credits REAL NOT NULL,
    herkunft TEXT NOT NULL CHECK (herkunft IN ('sitzung', 'hand', 'demo', 'lokal')),
    buchung_id INTEGER REFERENCES bild_buchung(id),
    status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'angenommen', 'verworfen')),
    entschieden_durch TEXT,
    entschieden_am TEXT,
    erstellt_am TEXT NOT NULL,
    CHECK ((art IN ('aufgewertet', 'einrichtung') AND bezug_bild IS NOT NULL AND motiv IS NULL) OR (art = 'vorlage' AND motiv IS NOT NULL AND bezug_bild IS NULL)),
    CHECK (buchung_id IS NOT NULL OR herkunft = 'lokal')
  );
  INSERT INTO ki_bild_neu SELECT id, vorgang_id, art, bezug_bild, motiv, datei, breite, hoehe, modell, credits, herkunft, buchung_id, status, entschieden_durch, entschieden_am, erstellt_am FROM ki_bild;
  DROP TABLE ki_bild;
  ALTER TABLE ki_bild_neu RENAME TO ki_bild;
  CREATE INDEX ki_bild_vorgang ON ki_bild(vorgang_id);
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

export interface Zugang {
  login: string;
  passwort: string;
}

/** Zugänge für die Demo-Konten. Sie kommen aus der Umgebung (.env), nie aus dem Code. null = kein Zugang. */
export interface DemoZugaenge {
  makler: Zugang | null;
  pruefer: Zugang | null;
}

export const DEMO_MAKLER = "demo-makler";
export const DEMO_PRUEFER = "demo-pruefer";

function setzeZugang(db: DatabaseSync, tabelle: "makler" | "pruefer", kennung: string, z: Zugang | null, kosten?: ScryptKosten): void {
  if (!z) {
    db.prepare(`UPDATE ${tabelle} SET login = NULL, passwort_hash = NULL WHERE kennung = ?`).run(kennung);
    return;
  }
  const alt = db.prepare(`SELECT login, passwort_hash FROM ${tabelle} WHERE kennung = ?`).get(kennung) as
    | { login: string | null; passwort_hash: string | null }
    | undefined;
  // Stimmt alles schon, bleibt der Hash, wie er ist. Sonst gilt, was in der Umgebung steht.
  if (alt?.login === z.login && alt.passwort_hash && pruefePasswort(z.passwort, alt.passwort_hash)) return;
  db.prepare(`UPDATE ${tabelle} SET login = ?, passwort_hash = ? WHERE kennung = ?`).run(z.login, hashePasswort(z.passwort, kosten), kennung);
}

/**
 * Legt die Demo-Konten an, falls sie fehlen. Mit Zugängen setzt die Saat Login und Passwort-Hash
 * so, wie die Umgebung sie vorgibt: Ein neues Passwort ersetzt das alte, ein fehlender Zugang sperrt
 * das Konto. Ohne das Argument bleiben vorhandene Zugänge unberührt.
 */
export function saeeDemoDaten(db: DatabaseSync, zugaenge?: DemoZugaenge, kosten?: ScryptKosten): void {
  db.prepare("INSERT OR IGNORE INTO makler (kennung, name, firma) VALUES (?, ?, ?)").run(
    DEMO_MAKLER,
    "Maria Beispiel",
    "Beispiel Immobilien Erfurt",
  );
  db.prepare("INSERT OR IGNORE INTO pruefer (kennung, name) VALUES (?, ?)").run(DEMO_PRUEFER, "Prüfer im Team");
  if (!zugaenge) return;
  setzeZugang(db, "makler", DEMO_MAKLER, zugaenge.makler, kosten);
  setzeZugang(db, "pruefer", DEMO_PRUEFER, zugaenge.pruefer, kosten);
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
