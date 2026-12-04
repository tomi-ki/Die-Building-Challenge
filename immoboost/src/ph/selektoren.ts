import type { Heizungsart, Raum, Subtyp } from "./felder.js";

// Alle Kennungen und Texte des PriceHubble-Dash an einer Stelle (ADR 0002).
// Ändert PriceHubble die Oberfläche, wird nur diese Datei angepasst, dazu die nachgebaute Seite.
//
// Vermessen am 03.12.2026 am echten Formular "Neues Dossier" (nur gelesen, nichts angelegt):
// Felder mit ihren Kennungen, Objektart, Auswahllisten, Adressvorschläge, Sterne, Editor, Foto-Feld,
// Knopf zum Anlegen, dazu die Seite eines Dossiers und der Weg zum Export (docs/pricehubble-formular.md).
// NICHT vermessen: ob "Herunterladen" eine Datei liefert und wie lange der Knopf gesperrt ist.
export const PH = {
  pfadAnlegen: "/dossier/create",
  ueberschriftFormular: "Neues Dossier",

  /** Eingabefelder: Schlüssel der Feldabbildung -> Kennung (id) im Formular. */
  feld: {
    baujahr: "buildingYear",
    modernisierungsjahr: "renovationYear",
    wohnflaeche_m2: "livingArea",
    grundstueck_m2: "landArea",
    etagen: "numberOfFloorsInBuilding",
    zimmer: "numberOfRooms",
    badezimmer: "numberOfBathrooms",
    balkon_terrasse_m2: "balconyArea",
    garten_m2: "gardenArea",
    garagen: "numberOfIndoorParkingSpaces",
    aussenparkplaetze: "numberOfOutdoorParkingSpaces",
    angebotspreis_eur: "askingSalePrice",
  },
  /** Ohne diese Felder legt PriceHubble kein Dossier an. Scheitert eines, bricht der Lauf ab. */
  pflicht: ["baujahr", "wohnflaeche_m2", "grundstueck_m2"],

  titel: "title",
  adresse: "address",
  /** Vorschläge erscheinen erst nach echten Tastendrücken, als Liste unter dem Feld. */
  adressVorschlag: '.ph-address-suggestions [role="option"]',
  /**
   * Hülle des Umfrage-Fensters ("appcues"). Gemessen am 03.12.2026 (Lauf 19): Sie liegt als Rahmen über der
   * ganzen Seite und fängt jeden Klick ab, auch neben der sichtbaren Karte.
   */
  umfrageHuelle: ".appcues, appcues-container",
  adresseFehler: /nicht spezifisch genug/i,
  /** Meldung am Feld Beschreibung, gesehen am 04.12.2026 mit 2.000 Zeichen. */
  textZuLang: /Text ist zu lang/i,

  /** Objektart: Auswahlknopf mit dieser Kennung, geklickt wird sein Label. */
  typ: { Wohnung: "propertyType0", Haus: "propertyType1" },

  /** Auswahllisten: Kennung der Liste und der sichtbare Text der Option. */
  subtyp: {
    id: "propertySubtype",
    option: {
      einfamilienhaus: "Einfamilienhaus",
      doppelhaushaelfte: "Doppelhaushälfte",
      reiheneckhaus: "Reiheneckhaus",
      reihenmittelhaus: "Reihenmittelhaus",
    } satisfies Record<Subtyp, string>,
  },
  heizung: {
    id: "heatingType",
    option: { zentral: "Zentral", dezentral: "Dezentral" } satisfies Record<Heizungsart, string>,
  },
  energieLabel: { id: "energyLabel" },

  /**
   * Qualität und Zustand: Auswahlknöpfe mit festem Namen je Raum. Die Werte stehen in dieser Reihenfolge
   * im Formular. Qualität hat 4 Stufen, Zustand 3. Die jeweils letzte setzt das Skript nie.
   */
  sterne: {
    qualitaet: {
      name: { kueche: "kitchenStandard", bad: "bathroomStandard", boden: "flooringStandard", fenster: "windowsStandard" } satisfies Record<Raum, string>,
      werte: ["simple", "normal", "high_quality", "luxury"],
    },
    zustand: {
      name: { kueche: "kitchenCondition", bad: "bathroomCondition", boden: "flooringCondition", fenster: "windowsCondition" } satisfies Record<Raum, string>,
      werte: ["renovation_needed", "well_maintained", "new_or_recently_renovated"],
    },
  },

  /** Die Beschreibung ist ein Texteditor ohne Label. */
  beschreibung: ".ql-editor",
  /** Das Foto-Feld ist unsichtbar. Das zweite Datei-Feld (Anhänge) nimmt nur eine Datei. */
  fotos: 'input[type="file"][multiple]',
  /** Im Formular gibt es genau einen Knopf zum Absenden. Der gleichnamige Knopf in der Leiste führt nur zum Formular. */
  anlegenKnopf: 'form button[type="submit"]',
  /** Der Link in der Leiste. An ihm erkennt das Skript, dass jemand angemeldet ist. */
  anlegen: "Dossier anlegen",

  // ---- Seite des Dossiers und Export, vermessen am 03.12.2026 am eigenen Dossier ----
  /** Der Knopf auf der Seite des Dossiers. Er öffnet ein Fenster mit der Wahl der Freigabe. */
  teilen: "Teilen",
  /** Auswahlknopf "Als PDF teilen" im ersten Fenster. Er ist vorgewählt. */
  exportPdfWahl: "dib-share-dialogpdf",
  /** Beide Fenster des Exports liegen in dieser Hülle. Ein gleichnamiger Knopf außerhalb (Umfrage) zählt nicht. */
  exportFenster: ".cdk-overlay-container",
  weiter: "Weiter",
  /** Die Vorlage, die im zweiten Fenster vorgewählt sein muss. Sonst exportiert das Skript nichts. */
  vorlage: "Hochformat - Wohnung/Haus - Marktwert",
  /** Nach dem zweiten "Weiter" wechselt die Seite zur Vorschau. Dort liegt der Knopf zum Herunterladen. */
  vorschauPfad: "/page-builder/",
  herunterladen: "Herunterladen",

  /** Zeichen einer Sicherheitsabfrage oder Sperre. Dann hält das Skript an und umgeht nichts. */
  sperreTitel: /captcha|just a moment|attention required|access denied|zugriff verweigert|too many requests/i,
  sperreElemente:
    'iframe[src*="captcha" i], iframe[src*="challenges.cloudflare" i], #challenge-form, .g-recaptcha, .h-captcha',
} as const;

export type FeldKey = keyof typeof PH.feld;
