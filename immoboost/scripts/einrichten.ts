// Lädt Chromium für PDF-Erzeugung und PriceHubble-Lauf in den Projektordner .pw-browsers (rund 300 MB).
// Aufruf: npm run einrichten
import { BROWSER_ORDNER } from "../src/pw-pfad.js";
import { spawnSync } from "node:child_process";

console.log(`Browser-Ordner: ${BROWSER_ORDNER}`);
const r = spawnSync("npx", ["playwright", "install", "chromium"], { stdio: "inherit", shell: true, env: process.env });
process.exit(r.status ?? 1);
