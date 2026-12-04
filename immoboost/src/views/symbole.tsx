import type { BereichKey } from "../domain/bereiche.js";

// Kleine Strichzeichnungen für die Seiten. Selbst gezeichnet, 24 × 24, Farbe über currentColor.
// Keine Bilddateien und keine fremden Symbolsätze: Die Seite lädt nichts nach.

const PFADE = {
  // Prüfbereiche
  titel: ["M4 6h16", "M12 6v13", "M9 19h6"],
  bildwelt: ["M4 8h3l1.5-2h7L17 8h3v11H4z", "M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  story: ["M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4z", "M20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"],
  hard_facts: ["M4 17 17 4l3 3L7 20z", "M9 12l2 2", "M12 9l2 2", "M15 6l2 2"],
  preis: ["M17 6.5A6.5 6.5 0 1 0 17 17.5", "M5 10.5h8", "M5 13.5h8"],
  vertrauen: ["M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.500-7-10V6z", "M9 12l2 2 4-4"],
  unterlagen: ["M7 3h7l4 4v14H7z", "M14 3v4h4", "M10 12h5", "M10 16h5"],
  kanal: ["M4 10v4h3l7 4V6l-7 4z", "M17 9.500a4 4 0 0 1 0 5"],
  // Belege und Bedienung
  fehlt: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M8 12h8"],
  kamera: ["M4 8h3l1.5-2h7L17 8h3v11H4z", "M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  zitat: ["M9 7H5v5h4v1a3 3 0 0 1-3 3", "M19 7h-4v5h4v1a3 3 0 0 1-3 3"],
  haken: ["M5 12.500l4.500 4.500L19 7.500"],
  lupe: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M16 16l4.500 4.500", "M11 8v6", "M8 11h6"],
  pfeil: ["M5 12h14", "M13 6l6 6-6 6"],
  // Musterexposé
  flaeche: ["M4 4h16v16H4z", "M4 9h4", "M4 15h4", "M9 20v-4", "M15 20v-4"],
  grundstueck: ["M12 13a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9z", "M12 13v8", "M5 21h14"],
  zimmer: ["M6 21V4h10l2 1v16", "M4 21h16", "M14 12v1"],
  baujahr: ["M5 6h14v14H5z", "M5 10h14", "M9 4v4", "M15 4v4"],
  energie: ["M13 3 5 14h6l-1 7 8-11h-6z"],
  lage: ["M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z", "M12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z"],
  sonne: ["M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M12 2v2", "M12 20v2", "M2 12h2", "M20 12h2", "M5 5l1.500 1.500", "M17.500 17.500 19 19", "M5 19l1.500-1.500", "M17.500 6.500 19 5"],
  heizung: ["M12 21a6 6 0 0 0 6-6c0-4-3-5-3-9-3 1.500-4 4-4 6-1-1-1.500-2-1.500-3C7.500 11 6 13 6 15a6 6 0 0 0 6 6z"],
  fenster: ["M5 4h14v16H5z", "M12 4v16", "M5 12h14"],
  dach: ["M3 12 12 4l9 8", "M6 10v10h12V10"],
  garage: ["M3 11 12 5l9 6", "M5 10v10h14V10", "M8 20v-6h8v6", "M8 17h8"],
  garten: ["M12 21v-8", "M12 13c-3 0-5-2-5-5 3 0 5 2 5 5z", "M12 13c3 0 5-2 5-5-3 0-5 2-5 5z", "M5 21h14"],
  kalender: ["M5 6h14v14H5z", "M5 10h14", "M9 4v4", "M15 4v4", "M9 14h2", "M13 14h2"],
  schule: ["M3 9l9-4 9 4-9 4z", "M7 11v4c1.500 1.500 3 2 5 2s3.500-.500 5-2v-4"],
  einkauf: ["M5 7h14l-1.500 9h-11z", "M9 7a3 3 0 0 1 6 0", "M8 20h.010", "M16 20h.010"],
  bus: ["M6 4h12v13H6z", "M6 11h12", "M8 20v-3", "M16 20v-3", "M9 14h.010", "M15 14h.010"],
  stift: ["M4 20l1-4L16 5l3 3L8 19z", "M14 7l3 3"],
  schild: ["M12 3l7 3v5c0 4.500-3 8-7 10-4-2-7-5.500-7-10V6z"],
  uhr: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  mensch: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21c0-4 4-6 8-6s8 2 8 6"],
} as const;

export type SymbolName = keyof typeof PFADE;

export const BEREICH_SYMBOL: Record<BereichKey, SymbolName> = {
  titel: "titel",
  bildwelt: "bildwelt",
  story: "story",
  hard_facts: "hard_facts",
  preis: "preis",
  vertrauen: "vertrauen",
  unterlagen: "unterlagen",
  kanal: "kanal",
};

/** Ein Symbol als Zierde: Vorleseprogramme überspringen es, der Text daneben trägt die Aussage. */
export function Symbol(p: { name: SymbolName; gross?: boolean }) {
  return (
    <svg class={`sym-bild${p.gross ? " sym-gross" : ""}`} viewBox="0 0 24 24" width={p.gross ? "28" : "20"} height={p.gross ? "28" : "20"} aria-hidden="true" focusable="false">
      {PFADE[p.name].map((d) => (
        <path d={d} />
      ))}
    </svg>
  );
}
