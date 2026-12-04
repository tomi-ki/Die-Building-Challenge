import { readFileSync } from "node:fs";
import path from "node:path";

export interface DemoAnzeige {
  link: string;
  text: string;
  bilder: { datei: string; motiv: string }[];
}

export function ladeDemoAnzeige(demoOrdner: string): DemoAnzeige {
  return JSON.parse(readFileSync(path.join(demoOrdner, "beispiel-anzeige.json"), "utf8")) as DemoAnzeige;
}

function kern(link: string): string | null {
  try {
    const u = new URL(link.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** Der Link der Beispiel-Anzeige lädt die Demo-Daten aus dem Repo. Abgerufen wird nichts. */
export function istDemoLink(link: string, demo: DemoAnzeige): boolean {
  const a = kern(link);
  return a !== null && a === kern(demo.link);
}

export function istWebLink(link: string): boolean {
  return kern(link) !== null;
}
