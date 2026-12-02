import { describe, expect, it } from "vitest";
import { alsAnzeigentext, istBildLink, leseAnzeigenSeite, pruefeAnzeigenLink } from "../src/anzeige/kleinanzeigen.js";
import { nachgebauteSeite } from "./anzeigenseite.js";

const BILD = "https://img.kleinanzeigen.de/api/v1/prod-ads/images/ab/abcd1234?rule=$_59.JPG";

describe("pruefeAnzeigenLink", () => {
  it("nimmt Links auf eine einzelne Anzeige an und wirft Anhängsel weg", () => {
    const u = pruefeAnzeigenLink("  https://kleinanzeigen.de/s-anzeige/haus-in-erfurt/1234567890-208-3744/?utm_source=x#top ");
    expect(u?.href).toBe("https://www.kleinanzeigen.de/s-anzeige/haus-in-erfurt/1234567890-208-3744/");
  });

  it.each([
    ["http statt https", "http://www.kleinanzeigen.de/s-anzeige/haus/1-2-3"],
    ["fremder Host", "https://www.example.org/s-anzeige/haus/1-2-3"],
    ["Host, der nur so aussieht", "https://www.kleinanzeigen.de.evil.example/s-anzeige/haus/1-2-3"],
    ["Benutzername im Link", "https://www.kleinanzeigen.de@evil.example/s-anzeige/haus/1-2-3"],
    ["Suchseite", "https://www.kleinanzeigen.de/s-haus-kaufen/erfurt/c208l3744"],
    ["anderer Pfad", "https://www.kleinanzeigen.de/m-einstellungen.html"],
    ["eigener Port", "https://www.kleinanzeigen.de:8443/s-anzeige/haus/1-2-3"],
    ["kein Link", "haus in erfurt"],
  ])("lehnt ab: %s", (_name, link) => {
    expect(pruefeAnzeigenLink(link)).toBeNull();
  });
});

describe("istBildLink", () => {
  it("lässt nur Anzeigenbilder vom Bild-Host zu", () => {
    expect(istBildLink(BILD)).toBe(true);
    expect(istBildLink("https://evil.example/api/v1/prod-ads/images/ab/x")).toBe(false);
    expect(istBildLink("http://img.kleinanzeigen.de/api/v1/prod-ads/images/ab/x")).toBe(false);
    expect(istBildLink("https://img.kleinanzeigen.de/andere/datei")).toBe(false);
  });
});

describe("leseAnzeigenSeite", () => {
  const a = leseAnzeigenSeite(nachgebauteSeite([BILD, BILD, "https://evil.example/x.jpg"]))!;

  it("liest Titel ohne versteckte Zusätze, Preis, Ort und Datum", () => {
    expect(a.titel).toBe("Helles Reihenhaus mit Garten");
    expect(a.preis).toBe("349.000 € VB");
    expect(a.ort).toBe("99084 Thüringen - Erfurt");
    expect(a.eingestelltAm).toBe("03.11.2026");
  });

  it("liest Merkmale und Ausstattung", () => {
    expect(a.merkmale).toEqual([
      { name: "Wohnfläche", wert: "118 m²" },
      { name: "Zimmer", wert: "5" },
      { name: "Baujahr", wert: "1996" },
    ]);
    expect(a.ausstattung).toEqual(["Garage/Stellplatz", "Einbauküche"]);
  });

  it("erhält Zeilenumbrüche der Beschreibung und löst HTML-Zeichen auf", () => {
    expect(a.beschreibung).toBe(
      "Wir verkaufen unser Reihenhaus von privat.\nDas Haus hat einen kleinen Garten & eine Garage.\nBesichtigung am Wochenende.",
    );
  });

  it("nimmt Bild-Adressen nur vom Bild-Host und jede nur einmal", () => {
    expect(a.bildUrls).toEqual([BILD]);
  });

  it("gibt null für eine Seite, die keine Anzeige ist", () => {
    expect(leseAnzeigenSeite("<html><body><h1>Zugriff verweigert</h1></body></html>")).toBeNull();
  });

  it("baut einen Anzeigentext, in dem alle Angaben wörtlich stehen", () => {
    const text = alsAnzeigentext(a);
    for (const stueck of ["Helles Reihenhaus mit Garten", "Preis: 349.000 € VB", "Wohnfläche: 118 m²", "Online seit 03.11.2026", "Einbauküche", "Besichtigung am Wochenende."]) {
      expect(text).toContain(stueck);
    }
  });
});
