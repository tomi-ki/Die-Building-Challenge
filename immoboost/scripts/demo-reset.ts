// Setzt die lokale Demo zurück: löscht Datenbank, Uploads, PDFs, Dossiers und Lauf-Protokolle im Ordner data/.
// Rührt nichts außerhalb von immoboost/data an.
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const daten = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
if (!existsSync(daten)) {
  console.log("Nichts zu tun: data/ gibt es noch nicht.");
} else {
  for (const name of readdirSync(daten)) {
    if (name.startsWith("immoboost.sqlite") || ["uploads", "pdf", "dossier", "ph-protokolle", "pw-nachbau"].includes(name)) {
      rmSync(path.join(daten, name), { recursive: true, force: true });
      console.log("gelöscht:", path.join("data", name));
    }
  }
  console.log("Demo zurückgesetzt. Beim nächsten Start legt der Server alles neu an.");
}
