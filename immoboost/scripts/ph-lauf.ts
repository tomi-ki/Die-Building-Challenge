// Startet einen PriceHubble-Lauf ohne Klicken: legt einen Vorgang mit der Beispiel-Anzeige an, führt ihn
// bis zum bezahlten Hausdossier (alles simuliert) und startet dann den Lauf. Das Ziel bestimmen die Schalter
// der Umgebung, genau wie beim Server. Der Server darf dabei nicht laufen.
//
//   npm run ph:lauf              neuer Vorgang, dann Lauf
//   npm run ph:lauf -- <Vorgang> vorhandenen Vorgang noch einmal laufen lassen (nach "Mensch übernimmt")
//   npm run ph:lauf -- <Vorgang> --dossier <Link>   nur exportieren: Das Dossier liegt schon im Dash
//
// Gegen das echte Dash nur mit dem Konto-Inhaber am Rechner: Er meldet sich im Fenster selbst an.
import { existsSync } from "node:fs";
import path from "node:path";
import { erstelleAbrufer } from "../src/anzeige/abruf.js";
import { ladeKonfig, WURZEL } from "../src/config.js";
import { holeGeheimnis, oeffneDb, saeeDemoDaten } from "../src/db.js";
import { erstelleAttrappe, erstelleSchreibAttrappe } from "../src/ki/attrappe.js";
import { erstellePostfachMailer, listeMails } from "../src/mail/mailer.js";
import { erstellePlaywrightTreiber } from "../src/ph/treiber.js";
import { starteCheck } from "../src/vorgang/check.js";
import { leseZustand } from "../src/vorgang/dienst.js";
import { schliesseBildwerkstatt } from "../src/vorgang/bildwerkstatt.js";
import { kaufeDossier, ladeLaeufe, starteLauf, type DossierTeile } from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { neuesRegister } from "../src/vorgang/lauf.js";
import { bestaetige, fordereReportAn } from "../src/vorgang/kontakt.js";

const envDatei = path.join(WURZEL, ".env");
if (existsSync(envDatei)) process.loadEnvFile(envDatei);
const konfig = ladeKonfig();
const demoDatei = (name: string): string => path.join(konfig.demoOrdner, name);

const db = oeffneDb(path.join(konfig.datenOrdner, "immoboost.sqlite"));
saeeDemoDaten(db);
const d: DossierTeile = {
  db,
  konfig,
  // Die Beispiel-Anzeige läuft immer mit den festen Demo-Antworten. Dieser Befehl kostet keine KI-Aufrufe.
  pruefer: erstelleAttrappe({ check: demoDatei("attrappe-bewertung.json"), nachher: demoDatei("attrappe-nachher.json") }),
  schreiber: erstelleSchreibAttrappe(demoDatei("attrappe-anzeige.json")),
  mailer: erstellePostfachMailer(db),
  geheimnis: holeGeheimnis(db),
  log: (ereignis, daten = {}) => console.log(`  [${ereignis}]`, JSON.stringify(daten).slice(0, 200)),
  ph: erstellePlaywrightTreiber(konfig.ph),
  phSperre: { aktiv: null },
  laeufe: neuesRegister(),
};

async function neuerVorgang(): Promise<string> {
  // Die Beispiel-Anzeige liegt im Repo: Der Abrufer wird dafür nie gerufen.
  const check = starteCheck({ ...d, abrufer: erstelleAbrufer() }, { quelle: "demo", maklerKennung: null });
  await check.fertig;
  const id = check.id;
  if (leseZustand(db, id) !== "geprueft") throw new Error("Der Check der Beispiel-Anzeige ist gescheitert.");
  const angefordert = await fordereReportAn(d, id, "herr.k@beispiel.example");
  if (!angefordert.ok) throw new Error(`Report nicht angefordert: ${angefordert.grund}`);
  const mail = listeMails(db).find((m) => m.art === "bestaetigung" && m.text.includes("/bestaetigen/"));
  const token = mail ? /\/bestaetigen\/([A-Za-z0-9_-]+)/.exec(mail.text)?.[1] : undefined;
  if (!token || !(await bestaetige(d, token)).ok) throw new Error("Bestätigung gescheitert.");
  if (!(await kaufeAnzeige(d, id)).ok) throw new Error("Neue Anzeige gescheitert.");
  const kauf = kaufeDossier(d, id, "");
  if (!kauf.ok) throw new Error(`Hausdossier nicht gekauft: ${kauf.grund}`);
  // Der Lauf startet erst nach der Bildwerkstatt (ADR 0010). Dieser Befehl schließt sie ohne KI-Bilder ab.
  const bilder = await schliesseBildwerkstatt(d, id, "ph:lauf", "ohne_ki");
  if (!bilder.ok) throw new Error(`Bildwerkstatt nicht abgeschlossen: ${bilder.grund}`);
  return id;
}

console.log(`Ziel: ${konfig.ph.ziel} (${konfig.ph.basisUrl})${konfig.ph.trocken ? " · Probelauf, legt nichts an" : ""}`);
// Aufruf: [Vorgang] [--dossier <Link>]. Mit Link wird nur das vorhandene Dossier exportiert.
const argumente = process.argv.slice(2);
const linkStelle = argumente.indexOf("--dossier");
const vorhandenesDossier = linkStelle >= 0 ? argumente[linkStelle + 1] : undefined;
const kennung = argumente.find((x, n) => !x.startsWith("--") && n !== linkStelle + 1);
const id = kennung ?? (await neuerVorgang());
console.log(`Vorgang: ${id} (${leseZustand(db, id)})`);
if (konfig.ph.ziel === "echt") console.log("Ein Fenster öffnet sich. Falls nötig, dort selbst anmelden. Das Skript tippt kein Passwort.");

const start = starteLauf(d, id, { vorhandenesDossier });
if (!start.ok) {
  console.error(`Der Lauf startet nicht: ${start.grund}`);
  process.exit(1);
}
await start.fertig;

const lauf = ladeLaeufe(d, id)[0]!;
console.log(`\nLauf ${lauf.id}: ${lauf.status}${lauf.grund ? ` (${lauf.grund})` : ""}`);
if (lauf.detail) console.log(`  ${lauf.detail}`);
for (const s of lauf.schritte) console.log(`  ${s.ok ? "ok " : "!! "} ${s.name}: ${s.text}`);
console.log(`Zustand: ${leseZustand(db, id)}`);
console.log(`Protokoll: ${path.join(konfig.datenOrdner, "ph-protokolle", id, `lauf-${lauf.id}`)}`);
db.close();
