import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Ein Stück Text in einer Zeile: normal, fett oder als Code. Mehr kennt der Leser nicht. */
export interface TextTeil {
  art: "text" | "fett" | "code";
  text: string;
}

export type Block =
  | { art: "ueberschrift"; stufe: 1 | 2 | 3; teile: TextTeil[] }
  | { art: "liste"; punkte: TextTeil[][] }
  | { art: "absatz"; teile: TextTeil[] };

export interface ChangelogVersion {
  version: string;
  /** Datum aus der Überschrift, JJJJ-MM-TT. null, wenn dort keines steht. */
  datum: string | null;
  /** Was in der Überschrift hinter dem Datum steht, ohne Klammern. */
  zusatz: string;
  bloecke: Block[];
}

/**
 * Zerlegt eine Zeile in normalen Text, **fett** und `Code`. Alles andere bleibt Text,
 * auch HTML: Die Seite gibt die Teile maskiert aus, aus der Datei kommt nie Markup.
 */
export function leseZeile(zeile: string): TextTeil[] {
  const teile: TextTeil[] = [];
  const muster = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let stelle = 0;
  for (const treffer of zeile.matchAll(muster)) {
    if (treffer.index > stelle) teile.push({ art: "text", text: zeile.slice(stelle, treffer.index) });
    if (treffer[1] !== undefined) {
      // Code im Fettdruck: Der Code bleibt Code, der Text davor und dahinter bleibt fett.
      treffer[1].split("`").forEach((stueck, i) => {
        if (stueck !== "") teile.push({ art: i % 2 === 1 ? "code" : "fett", text: stueck });
      });
    } else {
      teile.push({ art: "code", text: treffer[2]! });
    }
    stelle = treffer.index + treffer[0].length;
  }
  if (stelle < zeile.length) teile.push({ art: "text", text: zeile.slice(stelle) });
  return teile;
}

/** Kleiner Leser für die eigenen Markdown-Dateien: Überschriften, Listen, Absätze. Kein neues Paket. */
export function leseBloecke(text: string): Block[] {
  const bloecke: Block[] = [];
  let absatz: string[] = [];
  const schliesseAbsatz = (): void => {
    if (absatz.length > 0) bloecke.push({ art: "absatz", teile: leseZeile(absatz.join(" ")) });
    absatz = [];
  };
  for (const roh of text.split(/\r?\n/)) {
    const zeile = roh.trim();
    const kopf = /^(#{1,3})\s+(.*)$/.exec(zeile);
    const punkt = /^[-*]\s+(.*)$/.exec(zeile);
    if (zeile === "") {
      schliesseAbsatz();
    } else if (kopf) {
      schliesseAbsatz();
      bloecke.push({ art: "ueberschrift", stufe: kopf[1]!.length as 1 | 2 | 3, teile: leseZeile(kopf[2]!) });
    } else if (punkt) {
      schliesseAbsatz();
      const letzter = bloecke.at(-1);
      if (letzter?.art === "liste") letzter.punkte.push(leseZeile(punkt[1]!));
      else bloecke.push({ art: "liste", punkte: [leseZeile(punkt[1]!)] });
    } else {
      absatz.push(zeile);
    }
  }
  schliesseAbsatz();
  return bloecke;
}

const VERSIONS_KOPF = /^##\s+(\d+\.\d+\.\d+)(?:\s+-\s+(\d{4}-\d{2}-\d{2}))?\s*(.*)$/;

/** Liest CHANGELOG.md: je Überschrift "## X.Y.Z - JJJJ-MM-TT …" eine Version, in der Reihenfolge der Datei. */
export function leseChangelog(text: string): ChangelogVersion[] {
  const versionen: ChangelogVersion[] = [];
  let zeilen: string[] = [];
  let offen: Omit<ChangelogVersion, "bloecke"> | null = null;
  const schliesse = (): void => {
    if (offen) versionen.push({ ...offen, bloecke: leseBloecke(zeilen.join("\n")) });
    zeilen = [];
  };
  for (const zeile of text.split(/\r?\n/)) {
    const kopf = VERSIONS_KOPF.exec(zeile.trim());
    if (kopf) {
      schliesse();
      offen = { version: kopf[1]!, datum: kopf[2] ?? null, zusatz: kopf[3]!.replace(/^\((.*)\)$/, "$1").trim() };
    } else if (offen) {
      zeilen.push(zeile);
    }
  }
  schliesse();
  return versionen;
}

/** "2026-12-03" wird "03.12.2026". */
export function datumDeutsch(iso: string): string {
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return t ? `${t[3]}.${t[2]}.${t[1]}` : iso;
}

export interface VersionsStand {
  version: string;
  /** Kurzer Commit aus Git. Ohne Git steht hier "lokal". */
  commit: string;
  /** Datum der laufenden Version aus dem Changelog, TT.MM.JJJJ. null, wenn sie dort fehlt. */
  datum: string | null;
  /** Die Zeile im Seitenfuß, zum Beispiel "v0.5.0 · 65c30b1 · 03.12.2026". */
  zeile: string;
  versionen: ChangelogVersion[];
}

function liesCommit(ordner: string): string {
  try {
    const aus = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ordner,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
      windowsHide: true,
    }).trim();
    return /^[0-9a-f]{4,40}$/.test(aus) ? aus : "lokal";
  } catch {
    return "lokal";
  }
}

/** Baut den Stand aus package.json, CHANGELOG.md und Git. commit lässt sich für Tests vorgeben. */
export function ladeVersionsStand(o: { wurzel?: string; commit?: string } = {}): VersionsStand {
  const wurzel = o.wurzel ?? WURZEL;
  const paket = JSON.parse(readFileSync(path.join(wurzel, "package.json"), "utf8")) as { version?: unknown };
  const version = typeof paket.version === "string" ? paket.version : "0.0.0";
  let versionen: ChangelogVersion[] = [];
  try {
    versionen = leseChangelog(readFileSync(path.join(wurzel, "CHANGELOG.md"), "utf8"));
  } catch {
    // Ohne Changelog bleibt die Liste leer, die Seite sagt das.
  }
  const commit = o.commit ?? liesCommit(wurzel);
  const eintrag = versionen.find((v) => v.version === version);
  const datum = eintrag?.datum ? datumDeutsch(eintrag.datum) : null;
  const zeile = [`v${version}`, commit, datum].filter(Boolean).join(" · ");
  return { version, commit, datum, zeile, versionen };
}

let stand: VersionsStand | null = null;

/** Der Stand dieses Servers. Git wird einmal gefragt, beim ersten Aufruf nach dem Start. */
export function versionsStand(): VersionsStand {
  stand ??= ladeVersionsStand();
  return stand;
}
