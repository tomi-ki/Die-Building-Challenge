import path from "node:path";
import { describe, expect, it } from "vitest";
import { ladeKonfig, waehleKi, WURZEL } from "../src/config.js";

// Der Schalter IMMOBOOST_DATEN trennt zwei Server auf einem Rechner: Jeder bekommt seine eigene Datenbank,
// seine eigenen Uploads und sein eigenes Browser-Profil für die nachgebaute PriceHubble-Seite.
describe("Schalter IMMOBOOST_DATEN", () => {
  it("nimmt ohne Schalter den Ordner data im Projekt", () => {
    const k = ladeKonfig({});
    expect(k.datenOrdner).toBe(path.join(WURZEL, "data"));
    expect(k.ph.profilOrdner).toBe(path.join(WURZEL, "data", "pw-nachbau"));
    expect(ladeKonfig({ IMMOBOOST_DATEN: "   " }).datenOrdner).toBe(path.join(WURZEL, "data"));
  });

  it("legt mit Schalter alles in den genannten Ordner, auch das Browser-Profil der nachgebauten Seite", () => {
    const eigener = path.resolve(WURZEL, "..", "anderswo", "daten-8811");
    const k = ladeKonfig({ IMMOBOOST_DATEN: ` ${eigener} `, IMMOBOOST_PORT: "8811" });
    expect(k.datenOrdner).toBe(eigener);
    expect(k.ph.profilOrdner).toBe(path.join(eigener, "pw-nachbau"));
    expect(k.ph.basisUrl).toBe("http://127.0.0.1:8811/ph-nachbau");
  });

  it("liest einen Pfad ohne Laufwerk vom Projektordner aus", () => {
    expect(ladeKonfig({ IMMOBOOST_DATEN: "data-probe" }).datenOrdner).toBe(path.join(WURZEL, "data-probe"));
  });

  it("lässt das Profil für das echte Dash, wo es ist: Dort liegt die Anmeldung des Konto-Inhabers", () => {
    const k = ladeKonfig({ IMMOBOOST_DATEN: "data-probe", PH_ZIEL: "echt", PH_VERTRAG_GEPRUEFT: "ja" });
    expect(k.ph.profilOrdner).toBe(path.join(WURZEL, ".pw-profile"));
  });
});

describe("Schalter IMMOBOOST_DEMO_PAUSE_MS", () => {
  it("steht ohne Angabe auf 5 Sekunden und lässt sich abschalten", () => {
    expect(ladeKonfig({}).demoPauseMs).toBe(5000);
    expect(ladeKonfig({ IMMOBOOST_DEMO_PAUSE_MS: "0" }).demoPauseMs).toBe(0);
    expect(ladeKonfig({ IMMOBOOST_DEMO_PAUSE_MS: "12000" }).demoPauseMs).toBe(12000);
    // Mehr als eine Minute Schaulauf ist ein Tippfehler.
    expect(ladeKonfig({ IMMOBOOST_DEMO_PAUSE_MS: "999999" }).demoPauseMs).toBe(60000);
  });
});

// Der Schalter IMMOBOOST_KI entscheidet, ob echte, bezahlte KI-Aufrufe rausgehen. Mit einem Schlüssel in
// der .env ginge sonst jeder Klick in der Demo an die echte API, auch mit der Beispiel-Anzeige.
const SCHLUESSEL = "nur-im-test-kein-echter-schluessel";

describe("Schalter IMMOBOOST_KI", () => {
  it("nimmt ohne Schalter die echte KI nur, wenn ein Schlüssel da ist", () => {
    expect(waehleKi({})).toBe("attrappe");
    expect(waehleKi({ ANTHROPIC_API_KEY: "   " })).toBe("attrappe");
    expect(waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL })).toBe("claude");
    expect(waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: "" })).toBe("claude");
    expect(waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: "echt" })).toBe("claude");
  });

  it("erzwingt mit attrappe die festen Demo-Antworten, auch wenn ein Schlüssel da ist", () => {
    expect(waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: "attrappe" })).toBe("attrappe");
    expect(waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: " Attrappe " })).toBe("attrappe");
    const k = ladeKonfig({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: "attrappe" });
    expect(k.ki).toBe("attrappe");
    // Dass ein Schlüssel da ist, bleibt sichtbar: Die Startmeldung sagt dann, warum trotzdem die Attrappe läuft.
    expect(k.apiSchluesselDa).toBe(true);
    expect(ladeKonfig({ ANTHROPIC_API_KEY: SCHLUESSEL }).ki).toBe("claude");
  });

  it("macht aus echt ohne Schlüssel keine echte KI", () => {
    expect(waehleKi({ IMMOBOOST_KI: "echt" })).toBe("attrappe");
  });

  it("bricht bei einem unbekannten Wert ab, statt still Geld auszugeben, und nennt den Schlüssel nicht", () => {
    for (const wert of ["atrappe", "aus", "nein", "demo"]) {
      expect(() => waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: wert }), wert).toThrow(/IMMOBOOST_KI/);
    }
    try {
      waehleKi({ ANTHROPIC_API_KEY: SCHLUESSEL, IMMOBOOST_KI: "atrappe" });
    } catch (fehler) {
      expect(String(fehler)).not.toContain(SCHLUESSEL);
    }
  });
});
