import path from "node:path";
import { fileURLToPath } from "node:url";

// Playwright sucht seine Browser sonst im Benutzerordner (unter Windows AppData/Local/ms-playwright).
// Startet der Server aus einer verpackten Windows-App heraus, zum Beispiel aus der Claude-App, ist
// dieser Ordner umgeleitet. Der sichtbare Chromium findet dann seine Manifest-Datei nicht und startet
// nicht ("spawn UNKNOWN", Side-by-Side-Fehler, gemessen am 03.12.2026). Deshalb liegen die Browser im
// Projektordner. Dieses Modul muss geladen sein, bevor "playwright" geladen wird.
const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(WURZEL, ".pw-browsers");

export const BROWSER_ORDNER: string = process.env.PLAYWRIGHT_BROWSERS_PATH;
