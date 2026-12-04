import { describe, expect, it } from "vitest";
import { darfWechseln, UnerlaubterWechsel, wechsle, ZUSTAENDE } from "../src/domain/zustand.js";

describe("Zustände", () => {
  it("erlaubt den Hauptweg Schritt für Schritt", () => {
    const weg = [
      "eingegeben", "geprueft", "mail_offen", "bestaetigt", "report_fertig", "anzeige_bezahlt",
      "anzeige_fertig", "dossier_bezahlt", "bilder_fertig", "ph_laeuft", "dossier_entwurf", "freigegeben", "gesendet",
    ] as const;
    for (let i = 0; i < weg.length - 1; i++) expect(darfWechseln(weg[i]!, weg[i + 1]!)).toBe(true);
  });

  it("überspringt keinen Zustand", () => {
    expect(darfWechseln("eingegeben", "report_fertig")).toBe(false);
    expect(darfWechseln("geprueft", "bestaetigt")).toBe(false);
    expect(darfWechseln("dossier_bezahlt", "freigegeben")).toBe(false);
    expect(() => wechsle("dossier_entwurf", "gesendet")).toThrow(UnerlaubterWechsel);
  });

  it("kennt den Ausweg 'Mensch übernimmt' und den Zweig 'kein Ergebnis'", () => {
    expect(darfWechseln("ph_laeuft", "mensch_uebernimmt")).toBe(true);
    expect(darfWechseln("mensch_uebernimmt", "dossier_entwurf")).toBe(true);
    expect(darfWechseln("mensch_uebernimmt", "ph_laeuft")).toBe(true);
    expect(darfWechseln("mensch_uebernimmt", "freigegeben")).toBe(false);
    expect(darfWechseln("eingegeben", "kein_ergebnis")).toBe(true);
    for (const z of ZUSTAENDE) expect(darfWechseln("kein_ergebnis", z)).toBe(false);
  });

  it("lässt den Prüfer einen Entwurf zurückweisen: Dann übernimmt wieder ein Mensch", () => {
    expect(darfWechseln("dossier_entwurf", "mensch_uebernimmt")).toBe(true);
    // Nach der Freigabe gibt es kein Zurück mehr, und ohne Freigabe geht nichts raus.
    expect(darfWechseln("freigegeben", "mensch_uebernimmt")).toBe(false);
    expect(darfWechseln("freigegeben", "dossier_entwurf")).toBe(false);
    expect(darfWechseln("dossier_entwurf", "gesendet")).toBe(false);
    expect(darfWechseln("mensch_uebernimmt", "gesendet")).toBe(false);
  });

  it("geht nie rückwärts", () => {
    expect(darfWechseln("geprueft", "eingegeben")).toBe(false);
    expect(darfWechseln("gesendet", "freigegeben")).toBe(false);
  });
});
