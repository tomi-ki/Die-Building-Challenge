import { describe, expect, it } from "vitest";
import { ladeKonfig, waehleKi } from "../src/config.js";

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
