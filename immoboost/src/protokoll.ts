import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import path from "node:path";
import type { Protokoll } from "./vorgang/dienst.js";

// Das Log des Servers. Laufende Meldungen gehen nur in die Datei, und zwar ohne zu warten.
//
// Warum nicht mehr auf die Konsole (gemessen am 03.12.2026): Ein Klick ins schwarze Fenster von
// start.cmd schaltet Windows in den Markier-Modus (Fenstertitel "Auswählen …"). Jede Ausgabe auf die
// Konsole blockiert dann, bis jemand Esc drückt. console.log schreibt dort synchron: Der ganze Server
// stand, 0 % CPU, keine Antwort auf keine Seite. Seitdem steht auf der Konsole nur, was beim Start
// dort stehen soll. Danach schreibt der Server nichts mehr dorthin, also kann ihn das Fenster nicht anhalten.

/** Diese Ereignisse stehen zusätzlich auf der Konsole. Alle kommen nur beim Start vor. */
const AUF_KONSOLE: readonly string[] = ["start"];

const ENTFERNT = "[entfernt]";
/** Felder mit diesen Namen kommen nie ins Log, egal was drinsteht. Zähler wie eingabeTokens trifft das Muster nicht. */
const GEHEIMER_NAME = /passwor[dt]|cookie|authorization|api[-_]?key|geheimnis|secret|schluessel|schlüssel|sitzung|^_t$|^token$/i;
/** Was in einem Text wie ein Geheimnis aussieht: API-Schlüssel, Cookies dieser App, Bearer-Token. */
const GEHEIMER_TEXT = /sk-ant-[A-Za-z0-9_-]+|\bib_[a-z]+=[^\s;,"']+|Bearer\s+[A-Za-z0-9._~+/=-]+/g;

/** Nimmt Geheimnisse aus den Daten einer Meldung. Das Log soll man weitergeben können, ohne nachzudenken. */
export function ohneGeheimnisse(wert: unknown, tiefe = 0): unknown {
  if (typeof wert === "string") return wert.replace(GEHEIMER_TEXT, ENTFERNT);
  if (wert === null || typeof wert !== "object" || tiefe > 6) return wert;
  if (Array.isArray(wert)) return wert.map((x) => ohneGeheimnisse(x, tiefe + 1));
  const sauber: Record<string, unknown> = {};
  for (const [name, inhalt] of Object.entries(wert)) {
    sauber[name] = GEHEIMER_NAME.test(name) ? ENTFERNT : ohneGeheimnisse(inhalt, tiefe + 1);
  }
  return sauber;
}

export interface DateiProtokoll {
  log: Protokoll;
  datei: string;
  /** Schreibt zu Ende, was noch aussteht. Vor dem Beenden des Servers. */
  schliesse(): Promise<void>;
}

export interface ProtokollOptionen {
  /** Wohin die Startmeldung zusätzlich geht. Standard: die Konsole. */
  konsole?: (zeile: string) => void;
}

/**
 * Das Log in einer Datei. log() kehrt sofort zurück: Die Zeile geht in einen Strom, der im Hintergrund
 * schreibt. Nichts hier wirft. Ein Log, das sich nicht schreiben lässt, darf den Server nicht aufhalten.
 */
export function erstelleProtokoll(datei: string, o: ProtokollOptionen = {}): DateiProtokoll {
  const konsole = o.konsole ?? ((zeile: string): void => console.log(zeile));
  let strom: WriteStream | null = null;
  try {
    mkdirSync(path.dirname(datei), { recursive: true });
    strom = createWriteStream(datei, { flags: "a", encoding: "utf8" });
    strom.on("error", () => {
      strom = null;
    });
  } catch {
    strom = null;
  }

  return {
    datei,
    log(ereignis, daten = {}) {
      let zeile: string;
      try {
        zeile = JSON.stringify({ zeit: new Date().toISOString(), ereignis, ...(ohneGeheimnisse(daten) as Record<string, unknown>) });
      } catch {
        zeile = JSON.stringify({ zeit: new Date().toISOString(), ereignis, hinweis: "Die Daten dieser Meldung ließen sich nicht schreiben." });
      }
      try {
        strom?.write(zeile + "\n");
      } catch {
        // Der Strom ist zu. Die Meldung geht verloren, der Server läuft weiter.
      }
      if (AUF_KONSOLE.includes(ereignis)) {
        try {
          konsole(zeile);
        } catch {
          // Keine Konsole da. Die Zeile steht im Log.
        }
      }
    },
    schliesse() {
      return new Promise<void>((fertig) => {
        const s = strom;
        if (!s || s.destroyed) return fertig();
        s.once("error", () => fertig());
        s.end(() => fertig());
      });
    },
  };
}
