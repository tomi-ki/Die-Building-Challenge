import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { erstelleAbrufer } from "./anzeige/abruf.js";
import { erstelleApp } from "./app.js";
import { ladeDemoZugaenge, ladeKonfig, WURZEL } from "./config.js";
import { holeGeheimnis, oeffneDb, saeeDemoDaten } from "./db.js";
import { erstelleAttrappe, erstelleSchreibAttrappe } from "./ki/attrappe.js";
import { erstelleClaudePruefer, erstelleClaudeSchreiber } from "./ki/claude.js";
import { erstellePostfachMailer } from "./mail/mailer.js";
import { erstellePlaywrightPdf } from "./pdf/erzeuger.js";
import { erstellePlaywrightTreiber } from "./ph/treiber.js";
import { Mengenbegrenzer } from "./sitzung.js";
import type { Protokoll } from "./vorgang/dienst.js";
import { raeumeHaengendeLaeufeAuf } from "./vorgang/dossier.js";
import { loescheUnbestaetigte } from "./vorgang/loeschen.js";

const envDatei = path.join(WURZEL, ".env");
if (existsSync(envDatei)) process.loadEnvFile(envDatei);

const konfig = ladeKonfig();
mkdirSync(path.join(konfig.datenOrdner, "log"), { recursive: true });
const logDatei = path.join(konfig.datenOrdner, "log", "immoboost.log");

const log: Protokoll = (ereignis, daten = {}) => {
  const zeile = JSON.stringify({ zeit: new Date().toISOString(), ereignis, ...daten });
  console.log(zeile);
  appendFileSync(logDatei, zeile + "\n");
};

const db = oeffneDb(path.join(konfig.datenOrdner, "immoboost.sqlite"));
// Zugänge für Makler und Prüfer kommen aus der Umgebung. In der Datenbank steht nur der Hash.
const zugaenge = ladeDemoZugaenge();
saeeDemoDaten(db, zugaenge);
// Die Klartext-Passwörter braucht danach niemand mehr. Aus dem Umfeld des Prozesses nehmen, damit
// Kindprozesse (die Browser für PDF und Lauf) sie nicht erben.
delete process.env.DEMO_MAKLER_PASSWORT;
delete process.env.DEMO_PRUEFER_PASSWORT;
for (const hinweis of zugaenge.hinweise) log("zugang_hinweis", { hinweis });

const demo = (datei: string): string => path.join(konfig.demoOrdner, datei);
const pruefer = konfig.ki === "claude"
  ? erstelleClaudePruefer(konfig.modell)
  : erstelleAttrappe({ check: demo("attrappe-bewertung.json"), nachher: demo("attrappe-nachher.json") });
const schreiber = konfig.ki === "claude"
  ? erstelleClaudeSchreiber(konfig.modell)
  : erstelleSchreibAttrappe(demo("attrappe-anzeige.json"));
const pdf = erstellePlaywrightPdf();
const ph = erstellePlaywrightTreiber(konfig.ph);

// Läufe, die ein früherer Prozess nicht beendet hat, gehen an einen Menschen.
raeumeHaengendeLaeufeAuf({ db, log });

const app = erstelleApp({
  db,
  konfig,
  pruefer,
  schreiber,
  mailer: erstellePostfachMailer(db),
  pdf,
  ph,
  phSperre: { aktiv: null },
  log,
  geheimnis: holeGeheimnis(db),
  begrenzer: new Mengenbegrenzer(konfig.checksProStunde, 60 * 60 * 1000),
  abrufer: erstelleAbrufer(),
  abrufBegrenzer: new Mengenbegrenzer(konfig.abrufeProStunde, 60 * 60 * 1000),
  anmeldeBegrenzer: new Mengenbegrenzer(5, 15 * 60 * 1000),
});

// Vorgänge ohne bestätigte E-Mail leben höchstens 24 Stunden: beim Start und danach stündlich aufräumen.
const raeumeAuf = (): void => {
  try {
    const anzahl = loescheUnbestaetigte(db, konfig.datenOrdner);
    if (anzahl > 0) log("geloescht", { unbestaetigte_vorgaenge: anzahl });
  } catch (fehler) {
    log("loesch_fehler", { fehler: String(fehler) });
  }
};
raeumeAuf();
setInterval(raeumeAuf, 60 * 60 * 1000).unref();

const server = serve({ fetch: app.fetch, hostname: konfig.host, port: konfig.port }, (info) => {
  log("start", { adresse: `http://${konfig.host}:${info.port}`, ki: pruefer.name, modell: konfig.modell, pricehubble: konfig.ph.ziel });
  if (process.env.PH_ZIEL?.trim() === "echt" && konfig.ph.ziel !== "echt") {
    console.log("Hinweis: PH_ZIEL=echt gilt erst mit PH_VERTRAG_GEPRUEFT=ja. Der Lauf geht an die nachgebaute Seite.");
  }
  if (konfig.ph.ziel === "echt") {
    console.log("Achtung: Der PriceHubble-Lauf geht an das echte Dash. Anmeldung nur durch den Konto-Inhaber im Fenster.");
  }
  const ohneZugang = (["makler", "pruefer"] as const).filter((r) => !zugaenge[r]);
  if (ohneZugang.length > 0) {
    console.log(`Hinweis: Kein Zugang für ${ohneZugang.join(" und ")}. In .env DEMO_…_LOGIN und DEMO_…_PASSWORT setzen (Vorlage: .env.example).`);
  }
  if (pruefer.name === "attrappe") {
    console.log(
      konfig.apiSchluesselDa
        ? "Hinweis: IMMOBOOST_KI=attrappe. Trotz Schlüssel arbeitet die Demo nur mit der Beispiel-Anzeige und festen Antworten. Es geht kein KI-Aufruf raus."
        : "Hinweis: Kein ANTHROPIC_API_KEY gesetzt. Die Demo arbeitet nur mit der Beispiel-Anzeige und festen Antworten.",
    );
  } else {
    console.log("Achtung: Echte KI. Jeder Check und jede neue Anzeige kostet Geld, auch mit der Beispiel-Anzeige. Ohne Kosten: IMMOBOOST_KI=attrappe.");
  }
  console.log(`ImmoBoost läuft: http://${konfig.host}:${info.port}`);
});

// Beim Beenden den Browser der PDF-Erzeugung schließen, sonst bleibt er als Prozess zurück.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void pdf.schliesse().finally(() => {
      server.close();
      process.exit(0);
    });
  });
}
