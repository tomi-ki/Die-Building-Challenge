import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono, type Context } from "hono";
import { html } from "hono/html";
import type { Child } from "hono/jsx";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

// Nachgebaute Formularseite für Tests und Probeläufe (Spezifikation Kapitel 12).
// Sie trägt die Beschriftungen des echten Formulars "Neues Dossier" (gelesen am 02.12.2026)
// und bildet dessen Fallen nach: Adresse nur mit Hausnummer und nur aus der Vorschlagsliste,
// Sternreihen, die die Zeilen darunter verschieben, Fotos mit Verzögerung, gesperrter Export.
// Fotos: Jede Übergabe hängt an. Mehrere Dateien in einer Übergabe kommen in umgekehrter Reihenfolge an
// (vermutete Ursache des falschen Titelbilds am echten Dash, ADR 0010). Das oberste Bild ist das Titelbild.
// Die Bauart der Felder ist frei gewählt und absichtlich gemischt (echte Labels, bloßer Text
// vor dem Feld, eigene Auswahlliste), weil die echte Bauart noch nicht vermessen ist.

const ORDNER = path.dirname(fileURLToPath(import.meta.url));
const STATISCH: Record<string, { datei: string; typ: string }> = {
  "nachbau.css": { datei: "nachbau.css", typ: "text/css; charset=utf-8" },
  "nachbau.js": { datei: "nachbau-seite.js", typ: "text/javascript; charset=utf-8" },
  "foto.svg": { datei: "nachbau-foto.svg", typ: "image/svg+xml" },
};

// Kennungen und Werte wie am echten Formular gemessen (03.12.2026).
const RAEUME = [
  ["kitchen", "Küche"],
  ["bathroom", "Badezimmer"],
  ["flooring", "Fußboden"],
  ["windows", "Fenster"],
] as const;
const QUALITAET = ["simple", "normal", "high_quality", "luxury"] as const;
const QUALITAET_NAME = ["Einfach", "Normal", "Gehoben", "Luxus"] as const;
const ZUSTAND = ["renovation_needed", "well_maintained", "new_or_recently_renovated"] as const;
const ZUSTAND_NAME = ["Renovierungsbedürftig", "Gepflegt", "Neu oder frisch renoviert"] as const;

export interface NachbauDossier {
  id: string;
  titel: string;
  /** Ein Dossier, das nicht vom Skript stammt. Das Skript darf es nie öffnen. */
  privat: boolean;
  felder: Record<string, string>;
  fotos: number;
  /** Dateinamen der Fotos in der Reihenfolge, in der sie ankamen. Das oberste Bild ist das Titelbild. */
  fotoNamen: string[];
}

export interface NachbauZustand {
  angemeldet: boolean;
  /** Stellt eine Sperre nach: Das Formular antwortet mit 429. */
  sperre: boolean;
  exportSperreMs: number;
  dossiers: Map<string, NachbauDossier>;
  /** Jede Anfrage als "GET /pfad", damit Tests prüfen können, was das Skript geöffnet hat. */
  aufrufe: string[];
}

export interface NachbauOptionen {
  /** Pfad, unter dem der Nachbau in der App hängt, z. B. "/ph-nachbau". */
  praefix?: string;
  angemeldet?: boolean;
  exportSperreMs?: number;
  /** Längste Beschreibung, die das Formular annimmt. Standard 1.999 wie am echten Dash: 2.000 Zeichen lehnt es ab. */
  textGrenze?: number;
  /** Für Tests: Die Anmeldeseite lädt sich jede Sekunde neu und merkt so, dass der Mensch angemeldet ist. */
  anmeldeseiteLaedtNeu?: boolean;
  /** Für Tests: Die Vorschlagsliste nennt immer diese Adresse, egal was getippt wird. */
  adressVorschlag?: string;
  /** Für Tests: Die Sternreihen stehen in umgekehrter Reihenfolge im Dokument (4, 3, 2, 1). */
  sterneUmgekehrt?: boolean;
  /**
   * Für Tests: Jede Übergabe von Fotos ersetzt die vorigen, statt anzuhängen. Ob das echte Dash anhängt oder
   * ersetzt, ist nicht gemessen (ADR 0010). Das Skript muss mit beidem zurechtkommen.
   */
  fotosErsetzen?: boolean;
  /**
   * Für Tests: Wie das Formular ein übergebenes Foto zeigt. Am echten Dash erschien im zweiten Durchlauf (04.12.2026)
   * kein einziges zusätzliches `img`, die Fotos waren am Ende aber im Dossier. Wie das Dash sie zeigt, ist nicht gemessen.
   * - "bild": ein `img` je Foto (Standard)
   * - "kachel": eine Kachel mit Hintergrundbild und Knopf, kein `img`, kein Dateiname
   * - "zeile": eine Zeile mit dem Dateinamen, kein Bild
   * - "keine": Das Formular zeigt nichts. Die Fotos kommen trotzdem an.
   */
  fotoDarstellung?: FotoDarstellung;
  /**
   * Für Tests: Die Seite rollt nicht als Ganzes, sondern in einem inneren Bereich, wie das echte Dash. Ein
   * Bildschirmfoto „der ganzen Seite“ zeigt dann nur, was gerade im Fenster steht.
   */
  innenRollen?: boolean;
}

export type FotoDarstellung = "bild" | "kachel" | "zeile" | "keine";

export const PRIVATES_DOSSIER = "privat-0001";

function Blatt(p: { praefix: string; titel: string; children?: Child; neuLaden?: boolean; innenRollen?: boolean }) {
  return html`<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${p.titel}</title>
    ${p.neuLaden ? html`<meta http-equiv="refresh" content="1" />` : ""}
    <link rel="stylesheet" href="${p.praefix}/nachbau.css" />
    <script src="${p.praefix}/nachbau.js" defer></script>
  </head>
  <body class="${p.innenRollen ? "nb-innen" : ""}">
    <p class="nb-hinweis">
      Nachbau für Tests und Probeläufe. Das ist nicht PriceHubble. Hier entsteht keine Marktwertschätzung.
    </p>
    ${p.children}
  </body>
</html>`;
}

function Leiste(p: { praefix: string }) {
  return (
    <nav class="nb-nav">
      <a href={`${p.praefix}/`}>Dossiers</a>
      <a href={`${p.praefix}/dossier/create`}>Dossier anlegen</a>
      <span>DE</span>
    </nav>
  );
}

function Eingabe(p: { id: string; beschriftung: string; pflicht?: boolean; art?: "number" | "text"; nur?: "Haus" | "Wohnung"; maxlength?: number }) {
  // Wie im echten Formular: Das Label umschließt das Feld, das Feld trägt eine feste Kennung.
  return (
    <label class="nb-feld" data-nur={p.nur} hidden={p.nur === "Haus"}>
      <span class="ph-ds-input__label">{p.beschriftung}</span>
      {p.pflicht && <span class="nb-pflicht"> *</span>}
      <input id={p.id} name={p.id} type={p.art ?? "number"} step="any" maxlength={p.maxlength} disabled={p.nur === "Haus"} />
    </label>
  );
}

function Auswahl(p: { id: string; beschriftung: string; optionen: string[]; vorgabe?: string }) {
  // Wie im echten Formular: kein <select>, sondern ein Feld mit role="combobox", das eine Liste mit role="option" öffnet.
  return (
    <div class="nb-feld">
      <div class="ph-ds-input__label">{p.beschriftung}</div>
      <div class="nb-kombi" id={p.id} role="combobox" tabindex={0} aria-haspopup="listbox" aria-expanded="false" data-kombi>
        {p.vorgabe ?? ""}
      </div>
      <div class="nb-liste" role="listbox" data-kombi-liste={p.id} hidden>
        {["", ...p.optionen].map((o) => (
          <div role="option" tabindex={0} class="nb-option">
            {o}
          </div>
        ))}
      </div>
      <input type="hidden" name={p.id} value={p.vorgabe ?? ""} />
    </div>
  );
}

function Sternreihe(p: { name: string; frage: string; werte: readonly string[]; stufen: readonly string[]; umgekehrt?: boolean }) {
  const sterne = p.werte.map((wert, i) => ({ wert, nr: i, stufe: p.stufen[i]! }));
  if (p.umgekehrt) sterne.reverse();
  return (
    <div class="nb-bewertung">
      <p>{p.frage}</p>
      <div class="ph-ds-stars-picker" data-sterne>
        {sterne.map((s) => (
          <div class="ph-ds-star-button">
            <input type="radio" class="ph-ds-star-button__control nb-unsichtbar" value={s.wert} id={`${p.name}${s.nr}`} name={p.name} data-stufe={s.stufe} />
            <label class="ph-ds-star-button__label" for={`${p.name}${s.nr}`} title={s.stufe}>
              <span aria-hidden="true">★</span>
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}

function Formular(p: {
  praefix: string;
  fehler?: string;
  adressVorschlag?: string;
  sterneUmgekehrt?: boolean;
  fotosErsetzen?: boolean;
  fotoDarstellung?: FotoDarstellung;
  innenRollen?: boolean;
}) {
  return (
    <Blatt praefix={p.praefix} titel="Neues Dossier | dash (Nachbau)" innenRollen={p.innenRollen}>
      <Leiste praefix={p.praefix} />
      <main class="nb-blatt">
        <p class="nb-pfad">Dossiers</p>
        <h1>Neues Dossier</h1>
        {p.fehler && (
          <p class="nb-fehler" role="alert">
            {p.fehler}
          </p>
        )}
        <form class="dib-form" method="post" action={`${p.praefix}/dossier`} enctype="multipart/form-data">
          <label class="nb-feld">
            <span class="ph-ds-input__label">Titel</span>
            <input id="title" name="title" type="text" maxlength={60} />
          </label>
          <div class="nb-feld">
            <label>
              <span class="ph-ds-input__label">Adresse</span>
              <span class="nb-pflicht"> *</span>
              <input id="address" name="address" autocomplete="off" data-vorschlag-fest={p.adressVorschlag} />
            </label>
            <div class="ph-address-suggestions nb-liste" role="listbox" data-vorschlaege hidden></div>
            <input type="hidden" name="adresse_gewaehlt" value="" />
            <p class="nb-fehler" data-adresse-fehler hidden>
              Adresse nicht spezifisch genug. Bitte wählen Sie eine Adresse mit Hausnummer.
            </p>
            <p class="nb-klein">Um einen Standort zu wählen, können Sie auch den Pin auf der Karte verschieben.</p>
          </div>

          <div class="nb-typ">
            {["Wohnung", "Haus", "Mehrfamilienhaus"].map((typ, i) => (
              <>
                <input type="radio" class="nb-unsichtbar" id={`propertyType${i}`} name="propertyType" value={typ} checked={i === 0} />
                <label class="ph-ds-selection-button__label" for={`propertyType${i}`}>
                  {typ}
                </label>
              </>
            ))}
          </div>

          <h3 data-details>Details zur Wohnung</h3>
          <Auswahl id="propertySubtype" beschriftung="Subtyp" optionen={["Einfamilienhaus", "Doppelhaushälfte", "Reiheneckhaus", "Reihenmittelhaus"]} />
          <Auswahl id="dealType" beschriftung="Transaktionstyp" optionen={["Verkauf", "Vermietung"]} vorgabe="Verkauf" />
          <Eingabe id="buildingYear" beschriftung="Baujahr" pflicht />
          <Eingabe id="renovationYear" beschriftung="Modernisierungsjahr" />
          <Eingabe id="livingArea" beschriftung="Wohnfläche (m²)" pflicht />
          <Eingabe id="landArea" beschriftung="Grundstücksfläche (m²)" pflicht art="text" nur="Haus" />
          <Eingabe id="numberOfFloorsInBuilding" beschriftung="Anzahl Etagen" />
          <Eingabe id="numberOfRooms" beschriftung="Anzahl Zimmer" />
          <Eingabe id="numberOfBathrooms" beschriftung="Anzahl Badezimmer" />
          <Eingabe id="balconyArea" beschriftung="Balkon / Terrasse (m²)" />
          <Eingabe id="gardenArea" beschriftung="Garten (m²)" nur="Wohnung" />
          <Eingabe id="numberOfIndoorParkingSpaces" beschriftung="Garagenplätze" />
          <Eingabe id="numberOfOutdoorParkingSpaces" beschriftung="Außenparkplätze" />

          <h3>Details zur Energiebewertung</h3>
          <Auswahl id="energyLabel" beschriftung="Energie-Label" optionen={["A+", "A", "B", "C", "D", "E", "F", "G", "H"]} />
          <Auswahl id="heatingType" beschriftung="Heizungsart" optionen={["Dezentral", "Zentral"]} />
          <Eingabe id="heatingRenovationYear" beschriftung="Jahr der Heizungssanierung" />

          <h2>Qualität und Zustand</h2>
          {RAEUME.map(([kennung, name]) => (
            <section class="nb-raum">
              <h3>{name}</h3>
              <Sternreihe name={`${kennung}Standard`} frage="Bewerten Sie die Qualität" werte={QUALITAET} stufen={QUALITAET_NAME} umgekehrt={p.sterneUmgekehrt} />
              <Sternreihe name={`${kennung}Condition`} frage="Bewerten Sie den Zustand" werte={ZUSTAND} stufen={ZUSTAND_NAME} umgekehrt={p.sterneUmgekehrt} />
            </section>
          ))}

          <h2>Beschreibung</h2>
          <div class="ql-container">
            <div class="ql-editor" contenteditable={true} data-editor></div>
          </div>
          <input type="hidden" name="description" value="" />
          <Eingabe id="askingSalePrice" beschriftung="Angebotspreis (EUR)" art="text" />

          <h2>Fotos</h2>
          <label class="nb-upload">
            Fotos hoch laden
            <input type="file" class="nb-unsichtbar" name="fotos" accept="image/*,image/heic,image/heif" multiple data-fotos data-bild={`${p.praefix}/foto.svg`} data-ersetzen={p.fotosErsetzen ? "ja" : undefined} data-darstellung={p.fotoDarstellung ?? "bild"} />
          </label>
          <p class="nb-klein">Ziehen Sie ein Bild, um es neu anzuordnen. Das oberste Bild ist das Titelbild.</p>
          <div class="nb-vorschau" data-vorschau></div>

          <h2>Anhänge</h2>
          <p class="nb-klein">Maximale Größe von jeweils 25 MB. Maximal 20 Seiten in einem PDF.</p>
          <label class="nb-upload">
            Hochladen
            <input type="file" class="nb-unsichtbar" name="anhaenge" accept="image/*,image/heic,image/heif,application/pdf" />
          </label>

          <div class="nb-knoepfe">
            <a href={`${p.praefix}/`}>Abbrechen</a>
            <button type="submit" class="nb-haupt">
              Dossier anlegen
            </button>
          </div>
        </form>
      </main>
      {/* Wie am echten Dash (gemessen 03.12.2026, Lauf 19): Die Umfrage legt einen Rahmen über die ganze Seite,
          der jeden Klick abfängt, auch neben der sichtbaren Karte. */}
      <div class="appcues">
        <iframe src="about:blank" title="Umfrage"></iframe>
      </div>
    </Blatt>
  );
}

function DossierSeite(p: { praefix: string; d: NachbauDossier; sperreMs: number }) {
  const { d } = p;
  return (
    <Blatt praefix={p.praefix} titel={`${d.titel} | dash (Nachbau)`}>
      <Leiste praefix={p.praefix} />
      <main class="nb-blatt">
        <p class="nb-pfad">Dossiers</p>
        <div class="nb-kopf">
          <h1>{d.titel}</h1>
          <div class="nb-teilen">
            <button type="button" aria-haspopup="menu" data-teilen>
              Teilen
            </button>
            <ul class="nb-liste" role="menu" data-menue hidden>
              <li role="menuitem" tabindex={0} data-als-pdf>
                Als PDF
              </li>
              <li role="menuitem" tabindex={0}>
                Link kopieren
              </li>
            </ul>
          </div>
        </div>
        <table class="nb-tabelle">
          <tbody>
            {Object.entries(d.felder).map(([name, wert]) => (
              <tr>
                <th scope="row">{name}</th>
                <td>{wert}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">fotos</th>
              <td>{d.fotos}</td>
            </tr>
          </tbody>
        </table>

        {/* Wie am echten Dash: zwei Fenster in einer Hülle, danach wechselt die Seite zur Vorschau. */}
        <div class="cdk-overlay-container">
          <div class="nb-dialog" data-fenster="1" hidden>
            <h2>Bitte wählen Sie eine der Freigabeoptionen:</h2>
            <input type="radio" id="dib-share-dialogpdf" name="freigabe" value="pdf" checked />
            <label for="dib-share-dialogpdf">Als PDF teilen</label>
            <input type="radio" id="dib-share-dialogshareLink" name="freigabe" value="shareLink" />
            <label for="dib-share-dialogshareLink">Web Report</label>
            <div class="nb-knoepfe">
              <button type="button" data-abbrechen>
                Abbrechen
              </button>
              <button type="button" class="nb-haupt" data-weiter="2">
                Weiter
              </button>
            </div>
          </div>
          <div class="nb-dialog" data-fenster="2" hidden>
            <h2>PDF Report exportieren</h2>
            <p>Neue Vorlage</p>
            <p class="nb-klein">Sprache</p>
            <div class="nb-kombi">Deutsch - Deutschland</div>
            <p class="nb-klein">Vorlage auswählen</p>
            <div class="nb-kombi">
              <span>Hochformat - Wohnung/Haus - Marktwert</span>
            </div>
            <div class="nb-knoepfe">
              <button type="button" data-abbrechen>
                Zurück
              </button>
              <button type="button" class="nb-haupt" data-weiter="vorschau" data-ziel={`${p.praefix}/page-builder/${d.id}/preview`}>
                Weiter
              </button>
            </div>
          </div>
        </div>
        {/* Ein Umfrage-Fenster mit gleichnamigem Knopf, wie es am echten Dash erschien. Das Skript darf ihn nicht treffen. */}
        <aside class="nb-umfrage">
          <p>Wie zufrieden sind Sie insgesamt mit unseren digitalen Lösungen?</p>
          <button type="button">Jetzt nicht</button> <button type="button" data-umfrage-weiter>
            Weiter
          </button>
        </aside>
      </main>
    </Blatt>
  );
}

const text = (wert: unknown): string => (typeof wert === "string" ? wert.trim() : "");
const dateien = (wert: unknown): string[] =>
  (Array.isArray(wert) ? wert : wert === undefined ? [] : [wert]).filter((x): x is File => x instanceof File && x.size > 0).map((x) => x.name);

/** Standardschriften im PDF kennen nur Latin-1. Alles andere wird ersetzt. */
const latin = (s: string): string => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

async function bauePdf(d: NachbauDossier): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(latin(d.titel));
  const schrift = await pdf.embedFont(StandardFonts.Helvetica);
  const fett = await pdf.embedFont(StandardFonts.HelveticaBold);
  let seite = pdf.addPage([595.28, 841.89]);
  let y = 780;
  const zeile = (inhalt: string, groesse = 11, f = schrift): void => {
    seite.drawText(latin(inhalt).slice(0, 90), { x: 50, y, size: groesse, font: f, color: rgb(0.12, 0.17, 0.2) });
    y -= groesse + 9;
  };
  const neueSeite = (): void => {
    seite = pdf.addPage([595.28, 841.89]);
    y = 780;
  };
  // Wie im echten Export steht der Name des Dienstes auf den Inhaltsseiten nur in der Fußzeile, 287 mm von oben.
  // Das Hausdossier schneidet diesen Streifen ab (AK47). Inhalt endet deshalb über INHALT_BIS.
  const INHALT_BIS = 95;
  const fusszeile = (): void => {
    seite.drawText("Nachbau der Fusszeile: Im echten Export steht hier der Hinweis auf das Bewertungsmodell von PriceHubble.", { x: 50, y: 28, size: 7, font: schrift, color: rgb(0.4, 0.4, 0.4) });
  };
  // Seite 1 ist wie im echten Export ein Deckblatt mit dem Makler des Kontos, die letzte Seite die Seite
  // "Preisstrategie" mit seinen Kontaktangaben. Das Hausdossier ersetzt die erste durch sein eigenes Deckblatt und lässt die
  // letzte weg (AK31). Name und Adresse hier sind erfunden.
  zeile("Immobilienbewertung", 24, fett);
  zeile(d.titel, 14, fett);
  y -= 30;
  zeile("Ihr Ansprechpartner", 11, fett);
  zeile("Maria Beispiel (erfundener Platzhalter)");
  zeile("Beispiel Immobilien, Nachbau-Dash");
  y -= 30;
  zeile("Deckblatt der nachgebauten Seite. Kein echtes PriceHubble-Dossier.");
  neueSeite();
  fusszeile();
  zeile("Platzhalter aus dem Probelauf", 18, fett);
  zeile("Kein echtes Dossier des Bewertungsdienstes. Dieses Blatt enthält keine Marktwertschätzung.");
  zeile("Es zeigt nur, welche Angaben das Skript in das nachgebaute Formular eingetragen hat.");
  y -= 12;
  zeile(d.titel, 14, fett);
  for (const [name, wert] of Object.entries(d.felder)) {
    if (name === "beschreibung" || y < INHALT_BIS + 20) continue;
    zeile(`${name}: ${wert}`);
  }
  zeile(`fotos: ${d.fotos}`);
  // Wie im echten Export: eine Seite Galerie. Sie nennt die Fotos in der Reihenfolge, in der sie ankamen.
  neueSeite();
  fusszeile();
  zeile("Galerie", 18, fett);
  zeile("Platzhalter: Diese Seite nennt nur die Dateinamen. Das erste Foto ist das Titelbild.");
  y -= 12;
  if (d.fotoNamen.length === 0) zeile("Keine Fotos.");
  d.fotoNamen.forEach((name, i) => {
    if (y > INHALT_BIS) zeile(`${i + 1}. ${name}${i === 0 ? "  (Titelbild)" : ""}`);
  });
  // Wie im echten Export: Die letzte Seite ist die Seite "Preisstrategie" mit dem Ansprechpartner des Kontos.
  // Das Hausdossier lässt sie weg (AK31). Name, Nummer und Adresse hier sind erfunden.
  neueSeite();
  zeile("Preisstrategie", 18, fett);
  zeile("Platzhalter: Hier nennt der echte Report Mindestpreis und Maximalpreis.");
  y -= 16;
  zeile("Ihr Ansprechpartner", 12, fett);
  zeile("Maria Beispiel (erfundener Platzhalter)");
  zeile("0 0 0 0  0 0 0 0 0 0");
  zeile("maria.beispiel@nachbau.example");
  y -= 16;
  zeile("Letzte Seite der nachgebauten Seite. Kein echtes PriceHubble-Dossier.");
  return pdf.save();
}

/**
 * Baut die nachgebaute Seite als eigene kleine App. In der Demo hängt sie unter /ph-nachbau,
 * in Tests läuft sie allein auf einem freien Port.
 */
export function erstelleNachbau(o: NachbauOptionen = {}): { app: Hono; zustand: NachbauZustand } {
  const praefix = o.praefix ?? "";
  const zustand: NachbauZustand = {
    angemeldet: o.angemeldet ?? true,
    sperre: false,
    exportSperreMs: o.exportSperreMs ?? 1500,
    dossiers: new Map(),
    aufrufe: [],
  };
  zustand.dossiers.set(PRIVATES_DOSSIER, {
    id: PRIVATES_DOSSIER,
    titel: "Privat: Musterweg 3",
    privat: true,
    felder: { adresse: "Musterweg 3, 00000 Musterstadt" },
    fotos: 0,
    fotoNamen: [],
  });

  const app = new Hono();

  app.use("*", async (c, next) => {
    zustand.aufrufe.push(`${c.req.method} ${c.req.path.slice(praefix.length) || "/"}`);
    await next();
  });

  for (const [name, s] of Object.entries(STATISCH)) {
    app.get(`/${name}`, (c) =>
      c.body(new Uint8Array(readFileSync(path.join(ORDNER, s.datei))), 200, { "Content-Type": s.typ, "Cache-Control": "no-cache" }),
    );
  }

  /** Sperre oder fehlende Anmeldung? Dann gibt es die Seite nicht. */
  const tuer = (c: Context): Response | Promise<Response> | null => {
    if (zustand.sperre) {
      return c.html(
        <Blatt praefix={praefix} titel="Too many requests">
          <main class="nb-blatt">
            <h1>Zu viele Anfragen</h1>
            <p>Bitte versuchen Sie es später noch einmal.</p>
          </main>
        </Blatt>,
        429,
      );
    }
    return zustand.angemeldet ? null : c.redirect(`${praefix}/login`, 302);
  };

  app.get("/login", (c) =>
    zustand.angemeldet
      ? c.redirect(`${praefix}/`, 302)
      : c.html(
      <Blatt praefix={praefix} titel="Anmelden | dash (Nachbau)" neuLaden={o.anmeldeseiteLaedtNeu}>
        <main class="nb-blatt">
          <h1>Anmelden</h1>
          <form method="post" action={`${praefix}/login`}>
            <div class="nb-feld">
              <label for="email">E-Mail</label>
              <input id="email" name="email" type="email" autocomplete="off" />
            </div>
            <div class="nb-feld">
              <label for="passwort">Passwort</label>
              <input id="passwort" name="passwort" type="password" autocomplete="off" />
            </div>
            <p class="nb-klein">Nachbau: Der Knopf meldet an, ohne etwas zu prüfen. Bitte kein echtes Passwort eingeben.</p>
            <button type="submit" class="nb-haupt">
              Anmelden
            </button>
          </form>
        </main>
      </Blatt>,
    ),
  );

  app.post("/login", (c) => {
    zustand.angemeldet = true;
    // Wie im echten Dash landet man nach der Anmeldung auf der Übersicht, nicht im Formular.
    return c.redirect(`${praefix}/`, 303);
  });

  app.get("/", (c) => {
    const zu = tuer(c);
    if (zu) return zu;
    return c.html(
      <Blatt praefix={praefix} titel="Dossiers | dash (Nachbau)">
        <Leiste praefix={praefix} />
        <main class="nb-blatt">
          <h1>Dossiers</h1>
          <ul>
            {[...zustand.dossiers.values()].map((d) => (
              <li>
                <a href={`${praefix}/dossier/${d.id}`}>{d.titel}</a>
              </li>
            ))}
          </ul>
        </main>
      </Blatt>,
    );
  });

  const formular = (fehler?: string) => (
    <Formular
      praefix={praefix}
      fehler={fehler}
      adressVorschlag={o.adressVorschlag}
      sterneUmgekehrt={o.sterneUmgekehrt}
      fotosErsetzen={o.fotosErsetzen}
      fotoDarstellung={o.fotoDarstellung}
      innenRollen={o.innenRollen}
    />
  );

  app.get("/dossier/create", (c) => tuer(c) ?? c.html(formular()));

  app.post("/dossier", async (c) => {
    const zu = tuer(c);
    if (zu) return zu;
    const body = await c.req.parseBody({ all: true });
    const adresse = text(body.address);
    const ablehnen = (grund: string): Response | Promise<Response> => c.html(formular(grund), 422);
    // Die Postleitzahl zählt nicht als Hausnummer.
    if (text(body.adresse_gewaehlt) !== "1" || !/\d/.test(adresse.replace(/\d{5}/, ""))) {
      return ablehnen("Adresse nicht spezifisch genug. Bitte wählen Sie eine Adresse mit Hausnummer aus der Liste.");
    }
    if (!/^\d{4}$/.test(text(body.buildingYear))) return ablehnen("Bitte geben Sie das Baujahr an.");
    if (!(Number(text(body.livingArea).replace(",", ".")) > 0)) return ablehnen("Bitte geben Sie die Wohnfläche an.");
    if (text(body.propertyType) === "Haus" && !(Number(text(body.landArea).replace(",", ".")) > 0)) {
      return ablehnen("Bitte geben Sie die Grundstücksfläche an.");
    }

    if (text(body.description).replace(/\r\n/g, "\n").length > (o.textGrenze ?? 1999)) return ablehnen("Der Text ist zu lang");

    const felder: Record<string, string> = {};
    for (const [name, wert] of Object.entries(body)) {
      if (name === "adresse_gewaehlt" || name === "fotos" || name === "anhaenge") continue;
      const t = text(wert);
      if (t) felder[name] = t;
    }
    const id = randomBytes(6).toString("hex");
    const fotoNamen = dateien(body.fotos);
    zustand.dossiers.set(id, {
      id,
      titel: text(body.title) || "Ohne Titel",
      privat: false,
      felder,
      fotos: fotoNamen.length,
      fotoNamen,
    });
    return c.redirect(`${praefix}/dossier/${id}/overview`, 303);
  });

  app.get("/page-builder/:id/preview", (c) => {
    const zu = tuer(c);
    if (zu) return zu;
    const d = zustand.dossiers.get(c.req.param("id"));
    if (!d || d.privat) return c.notFound();
    return c.html(
      <Blatt praefix={praefix} titel="Vorschau | Hochformat - Wohnung/Haus - Marktwert | PDF | dash (Nachbau)">
        <main class="nb-blatt" data-vorschau-seite data-sperre-ms={String(zustand.exportSperreMs)}>
          <div class="nb-kopf">
            <a href={`${praefix}/dossier/${d.id}/overview`}>Zurück</a>
            <button type="button" class="nb-haupt" data-herunterladen data-ziel={`${praefix}/dossier/${d.id}/export.pdf`} disabled>
              Herunterladen
            </button>
          </div>
          <h1>Immobilienbewertung</h1>
          <p class="nb-klein">Platzhalter aus dem Probelauf. Keine Marktwertschätzung.</p>
        </main>
      </Blatt>,
    );
  });

  app.get("/dossier/:id/overview", (c) => {
    const zu = tuer(c);
    if (zu) return zu;
    const d = zustand.dossiers.get(c.req.param("id"));
    if (!d) return c.notFound();
    return c.html(<DossierSeite praefix={praefix} d={d} sperreMs={zustand.exportSperreMs} />);
  });

  app.get("/dossier/:id", (c) => {
    const zu = tuer(c);
    if (zu) return zu;
    const d = zustand.dossiers.get(c.req.param("id"));
    if (!d) return c.notFound();
    return c.html(<DossierSeite praefix={praefix} d={d} sperreMs={zustand.exportSperreMs} />);
  });

  app.get("/dossier/:id/export.pdf", async (c) => {
    const zu = tuer(c);
    if (zu) return zu;
    const d = zustand.dossiers.get(c.req.param("id"));
    if (!d) return c.notFound();
    return c.body(new Uint8Array(await bauePdf(d)), 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="nachbau-${d.id}.pdf"`,
      "Cache-Control": "no-store",
    });
  });

  return { app, zustand };
}
