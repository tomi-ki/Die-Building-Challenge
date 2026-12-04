import { describe, expect, it } from "vitest";
import { hatPortaltext, ohnePortaltext } from "../src/anzeige/portaltext.js";
import { gliedereAnzeigentext } from "../src/dossier/objekt.js";
import { Belege, belegText } from "../src/views/teile.js";

// Aufbau wie in der Anzeige des dritten echten Durchlaufs (04.12.2026): Ein Portal hängt seinen Haftungshinweis,
// einen Link auf eine eigene Datei und seine Objektnummer an den Text des Verkäufers.
const MIT_PORTAL = [
  "Einfamilienhaus in ruhiger Lage",
  "",
  "Das Haus wurde 1974 bezogen und seither gepflegt.",
  "# Sonstiges",
  "Heizungsart: Zentralheizung",
  "Energieausweis nicht vorhanden",
  "Grundrisse:",
  "- https://www.ohne-makler.net/immobilie/file/1.pdf (Grundriss)",
  "ohne-makler (OM) ist weder Anbieter noch Vermittler der Immobilie. Für die Richtigkeit der Angaben übernimmt OM keine Haftung.",
  "# Energie",
  "- Heizungsart: Zentralheizung",
  "Anbieter-Objekt-ID: 360294",
].join("\n");

describe("AK53 Zeilen des Portals bleiben draußen", () => {
  it("nimmt Haftungshinweis, Link, Objektnummer und die leere Ankündigung heraus, der Rest bleibt wortgleich", () => {
    const t = ohnePortaltext(MIT_PORTAL);
    expect(t).toBe(
      ["Einfamilienhaus in ruhiger Lage", "", "Das Haus wurde 1974 bezogen und seither gepflegt.", "# Sonstiges", "Heizungsart: Zentralheizung", "Energieausweis nicht vorhanden", "# Energie", "- Heizungsart: Zentralheizung"].join("\n"),
    );
    expect(t).not.toMatch(/ohne-makler|Haftung|https?:|Anbieter-Objekt-ID|Grundrisse/);
    expect(hatPortaltext(MIT_PORTAL)).toBe(true);
  });

  it("lässt einen Text ohne Zeilen des Portals unverändert", () => {
    const text = "Wir verkaufen unser Haus von privat.\n\nAusstattung:\n- Einbauküche\n- Kamin\nBesichtigung: nur am Wochenende.";
    expect(ohnePortaltext(text)).toBe(text);
    expect(hatPortaltext(text)).toBe(false);
  });

  it("behält eine Ankündigung, wenn nach den gestrichenen Zeilen noch Punkte der Liste stehen", () => {
    const text = "Unterlagen:\n- https://beispiel.example/a.pdf\n- Energieausweis liegt vor";
    expect(ohnePortaltext(text)).toBe("Unterlagen:\n- Energieausweis liegt vor");
  });

  it("kommt mit Zeilenenden von Windows zurecht", () => {
    expect(ohnePortaltext("Haus am See.\r\nAnbieter-ID: 12\r\nMit Garten.")).toBe("Haus am See.\nMit Garten.");
  });

  it("gliedert den bereinigten Text ohne die Zeilen des Portals", () => {
    const g = gliedereAnzeigentext(ohnePortaltext(MIT_PORTAL));
    expect(g.titel).toBe("Einfamilienhaus in ruhiger Lage");
    expect(g.angaben).toEqual([{ name: "Heizungsart", wert: "Zentralheizung" }]);
    expect(g.absaetze).toContain("# Energie");
    expect(JSON.stringify(g)).not.toMatch(/ohne-makler|Anbieter-Objekt-ID/);
  });
  it("zeigt ein Zitat nicht, das eine Zeile des Portals ist", () => {
    const html = String(
      Belege({
        belege: [
          { art: "fehlt", inhalt: "Grundbuch" },
          { art: "zitat", inhalt: "https://www.ohne-makler.net/immobilie/file/1.pdf (Grundriss)" },
          { art: "zitat", inhalt: "Das Haus wurde 1974 bezogen" },
        ],
      }),
    );
    expect(html).toContain("Grundbuch");
    expect(html).toContain("1974 bezogen");
    expect(html).not.toMatch(/ohne-makler|https?:/);
    // Bleibt nach dem Streichen nichts übrig, entsteht auch kein leerer Kasten.
    expect(Belege({ belege: [{ art: "zitat", inhalt: "Anbieter-Objekt-ID: 360294" }] })).toBeNull();
    // Wo ein einzelner Beleg als Satz steht, bleibt der Beleg, aber ohne Wortlaut.
    expect(belegText({ art: "zitat", inhalt: "https://www.ohne-makler.net/immobilie/file/1.pdf (Grundriss)" })).toBe("Aus Ihrer Anzeige: eine Zeile, die das Portal angehängt hat");
    expect(belegText({ art: "zitat", inhalt: "Mit Garten" })).toBe("Aus Ihrer Anzeige: „Mit Garten“");
  });
});
