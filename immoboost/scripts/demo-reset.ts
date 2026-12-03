// Setzt die lokale Demo zurück: löscht Datenbank, Uploads, PDFs, Dossiers und Lauf-Protokolle im Datenordner.
// Ohne Schalter ist das der Ordner data/ im Projekt, mit IMMOBOOST_DATEN der dort genannte Ordner.
// Rührt nichts außerhalb dieses einen Ordners an.
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { liesDatenOrdner, WURZEL } from "../src/config.js";

const envDatei = path.join(WURZEL, ".env");
if (existsSync(envDatei)) process.loadEnvFile(envDatei);

const daten = liesDatenOrdner(process.env);
if (!existsSync(daten)) {
  console.log(`Nichts zu tun: ${daten} gibt es noch nicht.`);
} else {
  for (const name of readdirSync(daten)) {
    if (name.startsWith("immoboost.sqlite") || ["uploads", "pdf", "dossier", "ph-protokolle", "pw-nachbau"].includes(name)) {
      rmSync(path.join(daten, name), { recursive: true, force: true });
      console.log("gelöscht:", path.join(daten, name));
    }
  }
  console.log("Demo zurückgesetzt. Beim nächsten Start legt der Server alles neu an.");
}
