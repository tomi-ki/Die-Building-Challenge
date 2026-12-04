import { closeSync, mkdirSync, openSync, readSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Locator, Page, Request } from "playwright";
import "../pw-pfad.js";
import { kuerzeBeschreibung, RAEUME, TITEL_PRAEFIX, type DossierEingabe, type Heizungsart, type PhFeldKey, type Raum, type Subtyp } from "./felder.js";
import { PH, type FeldKey } from "./selektoren.js";

// Browser-Skript für das PriceHubble-Dash (ADR 0002). Feste Regeln, die hier im Code stehen:
// - Das Skript tippt nie ein Passwort. Ist niemand angemeldet, wartet es auf den Menschen.
// - Es öffnet nur das Formular "Neues Dossier" und danach sein eigenes Dossier.
// - Es fotografiert nur diese beiden Seiten, nie eine Anmeldeseite oder die Dossier-Liste.
// - Bei einer Sicherheitsabfrage oder Sperre hält es an und umgeht nichts.

export type PhGrund =
  | "angaben_fehlen"
  | "tageslimit"
  | "browser"
  | "anmeldung"
  | "sperre"
  | "formular"
  | "adresse"
  | "trockenlauf"
  | "anlegen"
  /** Das Formular hat die Eingabe nach dem Klick zurückgewiesen und blieb offen. Angelegt wurde nichts. */
  | "abgelehnt"
  | "fremdes_dossier"
  | "export"
  | "abgebrochen"
  | "zeit"
  | "doppelt"
  | "fehler";

export interface PhSchritt {
  name: string;
  ok: boolean;
  text: string;
  /** Dateiname im Protokoll-Ordner oder null, wenn kein Bild gemacht werden durfte. */
  screenshot: string | null;
  zeit: string;
}

export interface PhAuftrag {
  titel: string;
  eingabe: DossierEingabe;
  /** Absolute Pfade der Fotos in der Reihenfolge der Anzeige. */
  fotos: string[];
  protokollOrdner: string;
  pdfZiel: string;
  /**
   * Adresse eines Dossiers, das ein früherer Lauf schon angelegt hat. Dann füllt das Skript kein Formular
   * aus, sondern öffnet nur dieses Dossier, prüft den eigenen Titel und exportiert das PDF.
   */
  vorhandenesDossier?: string;
}

export type PhErgebnis =
  | { ok: true; dossierUrl: string; hinweise: string[] }
  | { ok: false; grund: PhGrund; detail: string; dossierUrl: string | null };

export interface PhTreiber {
  readonly ziel: "nachbau" | "echt";
  /**
   * Mit dem Signal bricht der Lauf ab, solange noch nichts angelegt ist: Der Browser wird geschlossen,
   * das Ergebnis trägt den Grund "abgebrochen". Ab dem Schritt "anlegen_klick" wirkt das Signal nicht mehr,
   * sonst bliebe bei PriceHubble ein halbes Dossier zurück (AK29).
   */
  fuehreAus(a: PhAuftrag, melde: (s: PhSchritt) => void, signal?: AbortSignal): Promise<PhErgebnis>;
}

export const ABBRUCH_DETAIL = "Der Lauf wurde abgebrochen, bevor ein Dossier angelegt war.";

export interface TreiberOptionen {
  ziel: "nachbau" | "echt";
  basisUrl: string;
  profilOrdner: string;
  sichtbar: boolean;
  trocken: boolean;
  anmeldeWarteMs: number;
  exportWarteMs: number;
  /** false = alle Fotos in einem Stück übergeben, wie bis 0.7.0. Standard: einzeln, das Titelbild zuerst (AK37). */
  fotosEinzeln?: boolean;
  /** Höchstdauer eines einzelnen Handgriffs. */
  schrittWarteMs?: number;
  /** Höchstdauer des ganzen Laufs. Danach schließt das Skript den Browser, damit kein Lauf ewig hängt. */
  gesamtWarteMs?: number;
}

class Abbruch extends Error {
  constructor(
    readonly grund: PhGrund,
    detail: string,
  ) {
    super(detail);
    this.name = "Abbruch";
  }
}

/** Die erste Zeile eines Fehlers, dazu der Grund aus dem Ablauf, warum ein Klick nicht ankam. */
function ersteZeile(f: unknown): string {
  const zeilen = (f instanceof Error ? f.message : String(f)).split("\n");
  const grund = zeilen.find((z) => /intercepts pointer events|not enabled|not visible|not stable|outside of the viewport|detached/.test(z));
  return `${zeilen[0]}${grund ? ` | ${grund.trim()}` : ""}`.slice(0, 400);
}

/** Ein Feld des Formulars über seine Kennung (id), gemessen am echten Formular. */
function feld(seite: Page, id: string): Locator {
  return seite.locator(`[id="${id}"]`);
}

/** Ein Knopf, Menüpunkt oder Link mit genau diesem Text. */
function knopf(seite: Page, name: string): Locator {
  return seite
    .getByRole("button", { name, exact: true })
    .or(seite.getByRole("menuitem", { name, exact: true }))
    .or(seite.getByRole("tab", { name, exact: true }))
    .or(seite.getByRole("link", { name, exact: true }));
}

async function sichtbar(l: Locator, ms: number): Promise<boolean> {
  return l
    .waitFor({ state: "visible", timeout: ms })
    .then(() => true)
    .catch(() => false);
}

function istPdf(datei: string): boolean {
  try {
    const fd = openSync(datei, "r");
    const kopf = Buffer.alloc(5);
    readSync(fd, kopf, 0, 5, 0);
    closeSync(fd);
    return kopf.toString("latin1") === "%PDF-";
  } catch {
    return false;
  }
}

/** Die Seite gehört zum Dash und ist entweder das Formular oder das eigene Dossier. */
function darfFotografieren(url: string, basis: URL, eigenes: string | null): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.origin !== basis.origin) return false;
  if (eigenes && url.split("#")[0] === eigenes.split("#")[0]) return true;
  return u.pathname === `${basis.pathname.replace(/\/$/, "")}${PH.pfadAnlegen}`;
}

const ANMELDE_PFAD = /login|log-in|signin|sign-in|anmeld|auth|sso|mfa|2fa|otp|verif|challenge|consent/i;
const ANMELDE_FELDER = 'input[type="password"], input[type="email"], input[autocomplete="username"], input[autocomplete="one-time-code"], input[name*="user" i]';

/**
 * Anmeldeseite? Dann wartet das Skript nur, tippt nichts, ruft nichts neu auf und macht kein Bild.
 * Im Zweifel ja: Auch eine Seite, die nur nach der E-Mail fragt, zählt als Anmeldeseite.
 */
async function istAnmeldeseite(seite: Page): Promise<boolean> {
  try {
    if (ANMELDE_PFAD.test(new URL(seite.url()).pathname)) return true;
  } catch {
    return true;
  }
  return (await seite.locator(ANMELDE_FELDER).count().catch(() => 1)) > 0;
}

/** Sicherheitsabfrage oder Sperre? Geprüft werden nur Seitentitel und bekannte Bausteine, nie der Seiteninhalt. */
async function istSperre(seite: Page): Promise<boolean> {
  const titel = await seite.title().catch(() => "");
  if (PH.sperreTitel.test(titel)) return true;
  return (await seite.locator(PH.sperreElemente).count().catch(() => 0)) > 0;
}

/**
 * Wartet, bis das Formular "Neues Dossier" offen ist. Ist niemand angemeldet, wartet die
 * Funktion auf den Menschen. Sie tippt nichts in die Anmeldeseite und fotografiert sie nicht.
 */
export async function warteAufFormular(
  seite: Page,
  o: Pick<TreiberOptionen, "basisUrl" | "anmeldeWarteMs">,
  melde: (text: string) => void,
): Promise<void> {
  const ziel = `${o.basisUrl.replace(/\/$/, "")}${PH.pfadAnlegen}`;
  const basis = new URL(o.basisUrl);
  const ueberschrift = seite.getByText(PH.ueberschriftFormular, { exact: true }).first();
  const navigation = knopf(seite, PH.anlegen).first();
  const oeffne = async (): Promise<void> => {
    const antwort = await seite.goto(ziel, { waitUntil: "domcontentloaded" });
    const status = antwort?.status() ?? 200;
    if (status === 403 || status === 429) throw new Abbruch("sperre", `Das Dash antwortet mit ${status}. Das Skript umgeht keine Sperre.`);
  };
  await oeffne();
  const zielPfad = new URL(ziel).pathname;
  /** Wo steht die Seite gerade: im Formular, sonst irgendwo im Dash oder außerhalb (Anmeldung bei einem Dritten)? */
  const ort = (): "formular" | "dash" | "fremd" => {
    try {
      const u = new URL(seite.url());
      if (u.origin !== basis.origin) return "fremd";
      return u.pathname.replace(/\/$/, "") === zielPfad ? "formular" : "dash";
    } catch {
      return "fremd";
    }
  };
  const ende = Date.now() + o.anmeldeWarteMs;
  let gemeldet = false;
  let naechsterVersuch = 0;
  // Das Formular wird höchstens viermal aufgerufen. Das Skript klopft nicht im Sekundentakt an.
  let aufrufe = 1;
  let imFormularSeit: number | null = null;
  for (;;) {
    if (await istSperre(seite)) throw new Abbruch("sperre", "Sicherheitsabfrage oder Sperre erkannt. Das Skript umgeht sie nicht.");
    const anmeldeseite = await istAnmeldeseite(seite);
    const wo = ort();
    if (!anmeldeseite && wo === "formular") {
      if (await ueberschrift.isVisible().catch(() => false)) return;
      // Die Adresse stimmt, aber die Überschrift fehlt: Dann hat sich die Seite geändert.
      imFormularSeit ??= Date.now();
      if (Date.now() - imFormularSeit > 20_000) {
        throw new Abbruch("formular", `Die Seite ist offen, aber die Überschrift „${PH.ueberschriftFormular}“ fehlt. Das Formular hat sich geändert.`);
      }
    } else {
      imFormularSeit = null;
      if (!gemeldet) {
        melde("Niemand ist angemeldet. Das Skript wartet, bis sich der Konto-Inhaber im Fenster selbst anmeldet. Es tippt kein Passwort.");
        gemeldet = true;
        naechsterVersuch = Date.now() + 3000;
      }
      if (Date.now() > ende) {
        throw new Abbruch("anmeldung", "Niemand hat sich rechtzeitig angemeldet. Das Skript hat nichts eingegeben.");
      }
      // Nach der Anmeldung landet man oft auf der Übersicht. Dann öffnet das Skript das Formular selbst.
      // Nur bei einem sicheren Zeichen: Die Navigation des Dash mit dem Link zum Anlegen ist zu sehen.
      // Auf Zwischenseiten der Anmeldung (Code, Kontowahl) wartet das Skript weiter und stört nicht.
      const angemeldet = wo === "dash" && !anmeldeseite && (await navigation.isVisible().catch(() => false));
      if (angemeldet && Date.now() >= naechsterVersuch) {
        if (aufrufe >= 4) throw new Abbruch("anmeldung", "Das Formular lässt sich nach der Anmeldung nicht öffnen.");
        aufrufe += 1;
        naechsterVersuch = Date.now() + 5000;
        await oeffne().catch((f: unknown) => {
          if (f instanceof Abbruch) throw f;
        });
      }
    }
    await seite.waitForTimeout(400);
  }
}

/**
 * Wählt in einer Auswahlliste die Option mit genau diesem Text und prüft, dass sie danach dasteht.
 * Die Listen öffnen ein eigenes Fenster mit den Optionen (gemessen: role="option").
 */
async function waehle(seite: Page, id: string, option: string): Promise<boolean> {
  if (!option) return false;
  // Eine Auswahlliste ist nie Pflicht. Scheitert sie, steht das als Hinweis im Protokoll, der Lauf geht weiter.
  try {
    const liste = feld(seite, id);
    if (!(await sichtbar(liste, 3000))) return false;
    const offen = async (): Promise<boolean> => (await liste.getAttribute("aria-expanded").catch(() => null)) === "true";
    // Am echten Formular liegt ein Symbol über der Liste. Ein gewöhnlicher Klick wartet dann vergeblich
    // (gemessen im zweiten Probelauf, 03.12.2026). Der Klick geht deshalb ohne diese Prüfung an die Mitte
    // der Liste, wie bei einem Menschen. Öffnet sie sich nicht, öffnet die Tastatur sie.
    await liste.click({ force: true, timeout: 4000 }).catch(() => undefined);
    if (!(await offen())) {
      await liste.focus({ timeout: 2000 });
      await seite.keyboard.press("Enter");
    }
    const punkt = seite.getByRole("option", { name: option, exact: true }).first();
    if (!(await sichtbar(punkt, 2500))) {
      await seite.keyboard.press("Escape");
      return false;
    }
    await punkt.click({ timeout: 4000 });
    const steht = (await liste.innerText().catch(() => "")).trim();
    return steht.includes(option);
  } catch {
    await seite.keyboard.press("Escape").catch(() => undefined);
    return false;
  }
}

/**
 * Setzt eine Sternreihe. Die Reihe ist eine Gruppe von Auswahlknöpfen mit festem Namen, die Stufe ein
 * fester Wert darin. Hat die Reihe nicht genau die vermessene Zahl von Stufen, bricht der Lauf ab:
 * Dann hat sich das Formular geändert, und das Skript klickt nicht auf Verdacht.
 */
async function setzeSterne(seite: Page, art: "qualitaet" | "zustand", raum: Raum, stufe: number): Promise<void> {
  const name = PH.sterne[art].name[raum];
  const werte: readonly string[] = PH.sterne[art].werte;
  if (!Number.isInteger(stufe) || stufe < 1 || stufe >= werte.length) {
    throw new Abbruch("formular", `Unerlaubte Stufe ${stufe} für ${name}. Die höchste Stufe setzt das Skript nie.`);
  }
  const reihe = seite.locator(`input[type="radio"][name="${name}"]`);
  if ((await reihe.count()) !== werte.length) {
    throw new Abbruch("formular", `Die Sternreihe ${name} hat nicht ${werte.length} Stufen wie vermessen. Das Formular hat sich geändert.`);
  }
  const stern = seite.locator(`input[type="radio"][name="${name}"][value="${werte[stufe - 1]}"]`);
  if ((await stern.count()) !== 1) {
    throw new Abbruch("formular", `In der Sternreihe ${name} fehlt die Stufe „${werte[stufe - 1]}“. Das Formular hat sich geändert.`);
  }
  // Der Auswahlknopf selbst ist unsichtbar. Geklickt wird sein Stern, sonst der Knopf direkt.
  const id = await stern.getAttribute("id");
  const sternLabel = id ? seite.locator(`label[for="${id}"]`) : null;
  const gewaehlt = (): Promise<boolean> => stern.isChecked().catch(() => false);
  if (sternLabel && (await sternLabel.count()) === 1) {
    await sternLabel.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined);
    await sternLabel.click({ force: true, timeout: 4000 }).catch(() => undefined);
  }
  // Der Klick auf den Stern kann danebengehen, wenn sich die Seite gerade verschiebt (gemessen im zweiten
  // echten Lauf, 03.12.2026). Dann geht der Klick direkt an den Auswahlknopf.
  if (!(await gewaehlt())) await stern.dispatchEvent("click").catch(() => undefined);
  if (!(await gewaehlt())) await stern.check({ force: true, timeout: 3000 }).catch(() => undefined);
  if (!(await gewaehlt())) {
    throw new Abbruch("formular", `Die Stufe „${werte[stufe - 1]}“ für ${name} ließ sich nicht setzen.`);
  }
}

const STEUERZEICHEN = /[\u0000-\u001f\u007f]/;

/**
 * Passt der Vorschlag des Dash zur gewünschten Adresse? Verlangt werden das längste Wort der Straße
 * und die Hausnummer. Nennt der Vorschlag eine Postleitzahl, muss es die eigene sein.
 */
export function passtZurAdresse(vorschlag: string, adresse: string): boolean {
  const strasse = adresse.split(",")[0] ?? "";
  const nummer = /(\d{1,4})\s?[a-zA-Z]?$/.exec(strasse.trim())?.[1];
  // Das Kennwort der Straße: das längste Wort, das nicht bloß "Straße" oder "Weg" heißt, ohne die Endung
  // "straße". Bei "Am Hang 12" also "Hang", bei "Hauptstraße 5" "Haupt": Der Kartendienst kürzt gern zu "Str.".
  const alle = strasse.match(/\p{L}{3,}/gu) ?? [];
  const eigen = alle.filter((w) => !/^(straße|strasse|str|weg|allee|platz|gasse|ring|damm)$/i.test(w));
  const laengstes = (eigen.length > 0 ? eigen : alle).sort((a, b) => b.length - a.length)[0];
  const stamm = laengstes?.replace(/(straße|strasse|str)$/i, "");
  const wort = stamm && stamm.length >= 3 ? stamm : laengstes;
  if (!nummer || !wort) return false;
  const v = vorschlag.toLowerCase();
  if (!v.includes(wort.toLowerCase())) return false;
  if (!new RegExp(`(?<!\\d)${nummer}(?!\\d)`).test(vorschlag)) return false;
  const plz = /(?<!\d)\d{5}(?!\d)/.exec(adresse.split(",").slice(1).join(","))?.[0];
  const genannt: string[] = vorschlag.match(/(?<!\d)\d{5}(?!\d)/g) ?? [];
  return genannt.length === 0 || !plz || genannt.includes(plz);
}

/** Steht im Feld, was eingetragen werden sollte? Zahlen dürfen deutsch oder englisch formatiert sein. */
export function gleicherWert(steht: string, soll: string | number): boolean {
  const s = steht.trim();
  if (typeof soll === "number") {
    const kandidaten = [s, s.replace(/\./g, "").replace(",", "."), s.replace(/,/g, "")].map((x) => Number(x.replace(/\s/g, "")));
    return s !== "" && kandidaten.some((n) => Number.isFinite(n) && Math.abs(n - soll) < 1e-9);
  }
  const glatt = (x: string): string => x.replace(/\s+/g, " ").trim();
  return glatt(s) === glatt(soll);
}

/** Eine einzelne Dossier-Seite: genau ein Abschnitt hinter /dossier/, und nicht das Formular zum Anlegen. */
function istEinzelseite(url: string, basis: URL): boolean {
  try {
    const u = new URL(url);
    if (u.origin !== basis.origin) return false;
    const vorn = `${basis.pathname.replace(/\/$/, "")}/dossier/`;
    if (!u.pathname.startsWith(vorn)) return false;
    // Gemessen: Nach dem Anlegen steht die Seite auf /dossier/<Kennung>/overview.
    const [kennung, unterseite, ...mehr] = u.pathname.slice(vorn.length).replace(/\/$/, "").split("/");
    return Boolean(kennung) && kennung !== "create" && mehr.length === 0 && (unterseite === undefined || /^[a-z-]+$/.test(unterseite));
  } catch {
    return false;
  }
}

/**
 * Klickt ein Element. Liegt etwas darüber, geht der Klick direkt an das Element. Gemessen am echten Dash
 * (03.12.2026): Ein Umfrage-Fenster ("appcues") legt einen unsichtbaren Rahmen über die Seite und fängt Klicks ab.
 * Das ist keine Sperre und keine Sicherheitsabfrage, die Umfrage selbst fasst das Skript nicht an.
 */
async function klicke(ziel: Locator, hinweise: string[]): Promise<void> {
  try {
    await ziel.click({ timeout: 6000 });
  } catch (fehler) {
    if (!String(fehler).includes("intercepts pointer events")) throw fehler;
    const hinweis = "Ein Klick war von einem Umfrage-Fenster verdeckt und ging direkt an das Element.";
    if (!hinweise.includes(hinweis)) hinweise.push(hinweis);
    await ziel.dispatchEvent("click");
  }
}

/**
 * Das Umfrage-Fenster von PriceHubble ("appcues") legt einen Rahmen über die ganze Seite. Er fängt jeden Klick ab,
 * auch weit neben der sichtbaren Karte: Am 03.12.2026 scheiterte daran Lauf 19 beim ersten Klick im Formular.
 * Das Skript nimmt nur diesem Rahmen die Mausereignisse. Die Umfrage bleibt sichtbar und unbeantwortet: Das Skript
 * klickt nichts darin an. Sie ist keine Sperre und keine Sicherheitsabfrage, diese erkennt `istSperre` und hält dort an.
 * Gesetzt wird die Eigenschaft direkt am Element: Einen eingefügten Stilblock verwirft eine Seite mit strenger
 * Sicherheitsrichtlinie (gemessen an der eigenen App, die die nachgebaute Seite einbettet).
 */
// Als Text, nicht als Funktion: Der Server läuft über tsx, und dessen Übersetzung hängt an Funktionen einen Helfer,
// den es in der Seite nicht gibt. Der Text kommt unverändert an.
const UMFRAGE_SKRIPT = `(() => {
  const auswahl = ${JSON.stringify(PH.umfrageHuelle)};
  const setze = () => {
    for (const el of document.querySelectorAll(auswahl)) {
      el.style.setProperty("pointer-events", "none", "important");
      for (const rahmen of el.querySelectorAll("iframe")) rahmen.style.setProperty("pointer-events", "none", "important");
    }
  };
  setze();
  // Die Umfrage erscheint oft erst Sekunden nach dem Laden.
  new MutationObserver(setze).observe(document, { childList: true, subtree: true });
})()`;

async function lasseKlicksDurch(seite: Page, hinweise: string[]): Promise<void> {
  const da = (await seite.locator(PH.umfrageHuelle).count().catch(() => 0)) > 0;
  await seite.evaluate(UMFRAGE_SKRIPT).catch(() => undefined);
  const hinweis = "Ein Umfrage-Fenster lag über der Seite. Das Skript hat es nicht beantwortet und nur die Klicks daran vorbeigelassen.";
  if (da && !hinweise.includes(hinweis)) hinweise.push(hinweis);
}

// ---- Fotos: erkennen, was das Formular nach einer Übergabe zeigt, ohne seine Bauart zu kennen ----
//
// Gemessen im zweiten echten Durchlauf (Lauf 22, 04.12.2026): Das Skript zählte nur `img`. Am echten Dash kam kein
// einziges dazu, die Fotos waren am Ende aber im Dossier. Wie das Dash ein Foto zeigt, hat niemand gemessen.
// Deshalb legt sich das Skript auf keine Bauart fest und achtet auf zwei Dinge zugleich:
// 1. Netz: Laufen nach der Übergabe noch Anfragen (das Hochladen, das Laden der Vorschau)? Erst wenn sie zu Ende
//    sind, folgt das nächste Foto. So wartet das Skript nie länger als nötig und nie ins Leere.
// 2. Seite: Was ist seit der Übergabe dazugekommen? Gezählt werden Bilder (`img`), Elemente mit Hintergrundbild,
//    Zeichenflächen (`canvas`), Dateinamen im Text und, als Auffangnetz, jeder Baustein (Tag und Klassen), von dem
//    es mehr gibt als vorher. Nach dem ersten Foto steht fest, wie viel ein Foto je Art hinzufügt. Danach lässt sich
//    zählen, wie viele Fotos das Formular zeigt, und damit, ob es anhängt oder ersetzt.

const FOTO = {
  /** Abstand zwischen zwei Blicken auf die Seite. */
  taktMs: 100,
  /** So lange darf keine Anfrage mehr laufen und sich nichts mehr ändern, bevor ein Foto als angekommen gilt. */
  ruheMs: 200,
  /** Beim ersten Foto länger: An ihm wird gemessen, was ein Foto der Seite hinzufügt. Die Vorschau muss fertig gebaut sein. */
  ruheErstesMs: 500,
  /** Weder eine Anfrage noch eine Änderung der Seite: So lange wartet das Skript auf irgendeine Reaktion. */
  ohneReaktionMs: 5000,
  /** Nach der letzten Anfrage darf die Vorschau des ersten Fotos noch so lange brauchen. An ihm wird gemessen. */
  geduldErstesMs: 6000,
  /** Nach der letzten Anfrage oder Änderung: So lange wartet das Skript bei den übrigen Fotos noch auf die Vorschau. */
  geduldMs: 3000,
  /** Höchstdauer für ein einzelnes Foto, solange noch hochgeladen wird. */
  fristEinzelnMs: 20_000,
  /** Name der Datei mit dem Aufbau des Foto-Bereichs im Protokollordner. */
  auszugDatei: "fotos-bereich.json",
} as const;

/** Rohe Zählwerte der Seite. */
interface FotoStand {
  img: number;
  hintergrund: number;
  canvas: number;
  /** So viele der übergebenen Dateinamen stehen irgendwo auf der Seite. */
  namen: number;
  /** Bausteine (Tag und Klassen), von denen es mehr gibt als vor dem ersten Foto: Baustein -> Zuwachs. */
  bausteine: Record<string, number>;
}

// Die Skripte für die Seite stehen als Text da, nicht als Funktion (siehe UMFRAGE_SKRIPT). Jedes ist ein Ausdruck
// `(eingabe) => …`. `rufe` macht daraus einen Aufruf mit festen Werten. Einen Text ruft Playwright nicht von sich aus auf.
const rufe = (skript: string, eingabe: Record<string, unknown> = {}): string => `(${skript})(${JSON.stringify({ feld: PH.fotos, ...eingabe })})`;

// Gemeinsame Helfer: alle Elemente der Seite, auch in offenen Schattenbäumen, und das Datei-Feld für die Fotos.
const FOTO_HELFER = `
  const tief = (wurzel, aus) => {
    for (const el of wurzel.querySelectorAll("*")) {
      aus.push(el);
      if (el.shadowRoot) tief(el.shadowRoot, aus);
    }
    return aus;
  };
  const feld = document.querySelector(eingabe.feld) || tief(document.body, []).find((el) => el.matches(eingabe.feld)) || null;
  const hoch = (el) => el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
`;

// Zählwerte der Seite. Gelesen wird nur gezählt: Texte der Seite verlassen den Browser nicht, nur die Zahl der
// gefundenen Dateinamen.
const FOTO_STAND_SKRIPT = `(eingabe) => {
  ${FOTO_HELFER}
  // Klassen, die nur einen Zustand anzeigen (angefasst, im Fokus, gültig), zählen nicht zum Baustein.
  const fluechtig = /^(ng-|cdk-|is-|has-)|focus|hover|active|dirty|touched|pristine|valid|disabled|loading|selected/;
  let img = 0;
  let hintergrund = 0;
  let canvas = 0;
  const zahl = {};
  const texte = [];
  for (const el of tief(document.body, [])) {
    if (eingabe.huelle && el.closest(eingabe.huelle)) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "link") continue;
    if (tag === "img") img++;
    if (tag === "canvas") canvas++;
    const bild = getComputedStyle(el).backgroundImage;
    if (bild && bild.indexOf("url(") >= 0) hintergrund++;
    const klassen = Array.from(el.classList).filter((k) => !fluechtig.test(k)).sort().slice(0, 6).join(".");
    const baustein = klassen ? tag + "." + klassen : tag;
    zahl[baustein] = (zahl[baustein] || 0) + 1;
    for (const name of ["title", "alt", "aria-label"]) {
      const wert = el.getAttribute(name);
      if (wert) texte.push(wert);
    }
    for (const kind of el.childNodes) if (kind.nodeType === 3 && kind.textContent.trim()) texte.push(kind.textContent);
  }
  const heu = texte.join("\\n");
  const namen = eingabe.namen.filter((n) => heu.indexOf(n) >= 0).length;
  if (eingabe.merke || !window.__immoboostFotoBasis) window.__immoboostFotoBasis = zahl;
  const basis = window.__immoboostFotoBasis;
  const bausteine = {};
  for (const baustein in zahl) {
    const mehr = zahl[baustein] - (basis[baustein] || 0);
    if (mehr > 0) bausteine[baustein] = mehr;
  }
  return { img, hintergrund, canvas, namen, bausteine };
}`;

// Rollt das Datei-Feld in die Mitte des Fensters. Das Feld selbst ist unsichtbar: Gerollt wird der erste
// sichtbare Vorfahr. Am echten Dash rollt nicht die Seite, sondern ein innerer Bereich. Ein Bildschirmfoto
// „der ganzen Seite“ zeigt dort nur, was gerade im Fenster steht (Lauf 22: Das Bild zeigte die Sterne, nicht die Fotos).
const FOTO_ROLLE_SKRIPT = `(eingabe) => {
  ${FOTO_HELFER}
  let el = feld;
  while (el && el.getBoundingClientRect().height < 2) el = hoch(el);
  if (!el) return false;
  el.scrollIntoView({ block: "center", inline: "nearest" });
  return true;
}`;

// Aufbau des Foto-Bereichs für die Fehlersuche: nur Tags, Klassen, Namen von Attributen, Zahl der Kinder, Größe.
// Keine Texte, keine Werte von Attributen, keine Adressen von Bildern: Dort könnten Token oder Personendaten stehen.
const FOTO_AUSZUG_SKRIPT = `(eingabe) => {
  ${FOTO_HELFER}
  if (!feld) return null;
  const klassen = (el) => Array.from(el.classList).slice(0, 8);
  const kurz = (el) => ({ tag: el.tagName.toLowerCase(), klassen: klassen(el), kinder: el.childElementCount });
  const ahnen = [];
  for (let el = hoch(feld); el && el !== document.documentElement; el = hoch(el)) ahnen.push(kurz(el));
  // Der Bereich: der höchste Vorfahr des Feldes, der noch überschaubar ist.
  let bereich = hoch(feld) || feld;
  for (let n = 0; n < 8; n++) {
    const weiter = hoch(bereich);
    if (!weiter || weiter === document.body || weiter.querySelectorAll("*").length > 250) break;
    bereich = weiter;
  }
  let rest = 300;
  const baum = (el, tiefe) => {
    rest--;
    const stil = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const k = kurz(el);
    k.attribute = el.getAttributeNames().filter((n) => n !== "class").slice(0, 12);
    k.groesse = [Math.round(r.width), Math.round(r.height)];
    if (stil.backgroundImage && stil.backgroundImage.indexOf("url(") >= 0) k.hintergrundbild = true;
    if (stil.display === "none" || stil.visibility === "hidden") k.unsichtbar = true;
    let zeichen = 0;
    for (const kind of el.childNodes) if (kind.nodeType === 3) zeichen += kind.textContent.trim().length;
    if (zeichen > 0) k.textZeichen = zeichen;
    const kinder = Array.from(el.shadowRoot ? el.shadowRoot.children : el.children);
    if (el.shadowRoot) k.schattenbaum = true;
    if (tiefe > 0 && kinder.length > 0) k.inhalt = kinder.slice(0, 30).filter(() => rest > 0).map((kind) => baum(kind, tiefe - 1));
    return k;
  };
  // Die Vorschau kann neben dem Bereich stehen statt darin: Die nächsten Geschwister kommen mit.
  const danach = [];
  for (let el = bereich.nextElementSibling; el && danach.length < 3; el = el.nextElementSibling) danach.push(baum(el, 5));
  return { ahnen, bereich: baum(bereich, 8), danach };
}`;

const FOTO_ART: Record<string, string> = { namen: "Dateiname", img: "Vorschaubild", hintergrund: "Hintergrundbild", canvas: "Zeichenfläche" };
const fotoArt = (art: string | null): string => (art === null ? "" : (FOTO_ART[art] ?? `wiederkehrender Baustein „${art}“`));

/**
 * Zählt die Anfragen der Seite, die zum Hochladen oder zur Vorschau gehören können: alles, was nicht bloß liest,
 * dazu Bilder. Anfragen eingebetteter Rahmen (Umfrage) zählen nicht.
 */
function beobachteNetz(seite: Page) {
  const offen = new Set<Request>();
  const arten: Record<string, number> = {};
  let gesehen = 0;
  let letzte = Date.now();
  const zaehlt = (r: Request): boolean => {
    try {
      if (r.frame() !== seite.mainFrame()) return false;
    } catch {
      return false;
    }
    return r.method() !== "GET" || r.resourceType() === "image" || r.resourceType() === "media";
  };
  const beginn = (r: Request): void => {
    if (!zaehlt(r)) return;
    offen.add(r);
    gesehen += 1;
    letzte = Date.now();
    const art = `${r.method()} ${r.resourceType()}`;
    arten[art] = (arten[art] ?? 0) + 1;
  };
  const ende = (r: Request): void => {
    if (offen.delete(r)) letzte = Date.now();
  };
  seite.on("request", beginn);
  seite.on("requestfinished", ende);
  seite.on("requestfailed", ende);
  return {
    /** Vor jeder Übergabe: Ab jetzt zählt, was das Formular daraufhin tut. */
    neu(): void {
      gesehen = 0;
      letzte = Date.now();
    },
    offen: (): number => offen.size,
    gesehen: (): number => gesehen,
    letzte: (): number => letzte,
    /** Für die Fehlersuche: wie viele Anfragen welcher Art, ohne Adressen. */
    arten: (): Record<string, number> => ({ ...arten }),
    schluss(): void {
      seite.off("request", beginn);
      seite.off("requestfinished", ende);
      seite.off("requestfailed", ende);
    },
  };
}

interface FotoWarten {
  /** So viele Fotos zeigt das Formular. */
  n: number;
  /** Woran gezählt wurde. */
  art: string | null;
  ende: "vorschau" | "ruhig" | "keine_reaktion" | "frist";
  ms: number;
  stand: FotoStand;
}

/**
 * Schritt 5: Übergibt die Fotos an das Formular, einzeln und in der Reihenfolge der Galerie (AK37), und prüft dabei,
 * ob das Formular anhängt oder ersetzt. Liefert den Satz für das Protokoll. Hinweise gehen in die übergebene Liste.
 */
async function ladeFotosHoch(seite: Page, fotos: string[], o: { einzeln: boolean; protokollOrdner: string }, hinweise: string[]): Promise<string> {
  const eingabe = seite.locator(PH.fotos).first();
  const namen = fotos.map((f) => path.basename(f));
  const netz = beobachteNetz(seite);
  const lies = (merke = false): Promise<FotoStand> => seite.evaluate(rufe(FOTO_STAND_SKRIPT, { namen, huelle: PH.umfrageHuelle, merke })) as Promise<FotoStand>;
  const rolle = (): Promise<unknown> => seite.evaluate(rufe(FOTO_ROLLE_SKRIPT)).catch(() => undefined);
  try {
    // Manche Seiten bauen eine Vorschau erst, wenn ihr Platz im Fenster steht.
    await rolle();
    const basis = await lies(true);
    /** Was ein Foto je Art hinzufügt, gemessen am ersten. null = noch nicht gemessen. */
    let jeFoto: Map<string, number> | null = null;
    const zuwachs = (s: FotoStand): Map<string, number> => {
      const m = new Map<string, number>();
      for (const art of ["img", "hintergrund", "canvas"] as const) if (s[art] > basis[art]) m.set(art, s[art] - basis[art]);
      for (const [baustein, mehr] of Object.entries(s.bausteine)) m.set(baustein, mehr);
      return m;
    };
    const zaehle = (s: FotoStand, soll: number): { n: number; art: string | null } => {
      // Dateinamen sind das genaueste Zeichen: Sie sagen, welche Fotos das Formular zeigt.
      if (s.namen > 0) return { n: s.namen, art: "namen" };
      let n = 0;
      let art: string | null = null;
      for (const [k, mehr] of zuwachs(s)) {
        const je = jeFoto?.get(k);
        if (jeFoto && !je) continue;
        const zahl = je ? Math.floor(mehr / je) : Math.min(mehr, soll);
        // Bei Gleichstand bleibt das frühere Zeichen: Bild vor Hintergrundbild vor Zeichenfläche vor Baustein.
        if (zahl > n) {
          n = zahl;
          art = k;
        }
      }
      return { n, art };
    };
    /** Wartet, bis das Formular so viele Fotos zeigt und nichts mehr hochlädt, oder bis klar ist, dass nichts mehr kommt. */
    const warte = async (soll: number, fristMs: number, geduldMs: number, ruheMs: number = FOTO.ruheMs): Promise<FotoWarten> => {
      const start = Date.now();
      let vorher = -1;
      let geaendert = start;
      let bewegt = false;
      for (;;) {
        const stand = await lies();
        const z = zaehle(stand, soll);
        const jetzt = Date.now();
        if (z.n !== vorher) {
          if (vorher !== -1) bewegt = true;
          vorher = z.n;
          geaendert = jetzt;
        }
        if (netz.gesehen() > 0) bewegt = true;
        const ruhig = netz.offen() === 0 && (netz.gesehen() === 0 || jetzt - netz.letzte() >= ruheMs);
        const ergebnis = (ende: FotoWarten["ende"]): FotoWarten => ({ ...z, ende, ms: jetzt - start, stand });
        if (z.n >= soll && ruhig && jetzt - geaendert >= ruheMs) return ergebnis("vorschau");
        if (z.n < soll && ruhig) {
          if (!bewegt && jetzt - start >= FOTO.ohneReaktionMs) return ergebnis("keine_reaktion");
          if (bewegt && jetzt - Math.max(netz.letzte(), geaendert) >= geduldMs) return ergebnis("ruhig");
        }
        if (jetzt - start >= fristMs) return ergebnis(z.n >= soll ? "vorschau" : "frist");
        await seite.waitForTimeout(FOTO.taktMs);
      }
    };
    const wieEsEndete = (r: FotoWarten): string =>
      r.ende === "keine_reaktion"
        ? `Das Formular hat ${Math.round(r.ms / 1000)} s lang nicht erkennbar reagiert: keine Anfrage, keine Änderung der Seite.`
        : r.ende === "frist"
          ? `Nach ${Math.round(r.ms / 1000)} s lief das Hochladen noch.`
          : `Das Hochladen war nach ${Math.round(r.ms / 1000)} s zu Ende.`;

    let einzeln = o.einzeln && fotos.length > 1;
    let verhalten: "haengt_an" | "ersetzt" | "unbekannt" = "unbekannt";
    let erkanntAn: string | null = null;
    let ohneVorschau = false;
    if (einzeln) {
      for (const [i, foto] of fotos.entries()) {
        netz.neu();
        await eingabe.setInputFiles(foto);
        const r = await warte(i + 1, FOTO.fristEinzelnMs, i === 0 ? FOTO.geduldErstesMs : FOTO.geduldMs, i === 0 ? FOTO.ruheErstesMs : FOTO.ruheMs);
        if (i === 0) {
          if (r.n < 1) {
            // Nichts zu erkennen: Dann lässt sich auch nicht prüfen, ob das Formular anhängt. Sicher ist nur die
            // Übergabe in einem Stück: Bei ihr geht in beiden Fällen kein Foto verloren.
            ohneVorschau = true;
            einzeln = false;
            hinweise.push(
              `Nach dem ersten Foto war im Formular keine Vorschau zu erkennen, weder als Bild noch als Dateiname. ${wieEsEndete(r)} Ob das Formular anhängt oder ersetzt, ließ sich so nicht prüfen. Die Fotos gingen deshalb in einem Stück ins Formular. Bitte Titelbild und doppelte Fotos im Dossier prüfen.`,
            );
            break;
          }
          jeFoto = zuwachs(r.stand);
          erkanntAn = r.art;
          continue;
        }
        if (r.n >= i + 1) {
          if (i === 1) verhalten = "haengt_an";
          continue;
        }
        if (i === 1) {
          // Nach dem zweiten Foto zeigt das Formular noch immer nur eines (oder keines mehr): Es hängt nicht an.
          verhalten = r.n === 1 ? "ersetzt" : "unbekannt";
          einzeln = false;
          hinweise.push(
            r.n === 1
              ? "Das Formular ersetzt die Fotos bei jeder Übergabe, statt anzuhängen. Die Fotos gingen deshalb in einem Stück ins Formular. Bitte das Titelbild im Dossier prüfen."
              : "Nach dem zweiten Foto zeigte das Formular keines mehr. Die Fotos gingen deshalb in einem Stück ins Formular. Bitte Titelbild und doppelte Fotos im Dossier prüfen.",
          );
          break;
        }
        hinweise.push(`Die Vorschau von Foto ${i + 1} ist nicht rechtzeitig erschienen.`);
      }
    }
    if (!einzeln) {
      netz.neu();
      await eingabe.setInputFiles(fotos);
      const r = await warte(fotos.length, Math.min(60_000, Math.max(15_000, fotos.length * 4000)), FOTO.geduldMs);
      erkanntAn ??= r.art;
      if (r.n === 0) {
        ohneVorschau = true;
        // Derselbe Befund steht schon da, wenn das erste Foto allein keine Vorschau brachte.
        if (!hinweise.some((h) => h.includes("keine Vorschau zu erkennen"))) {
          hinweise.push(`Im Formular war keine Vorschau zu erkennen, weder als Bild noch als Dateiname. ${wieEsEndete(r)} Ob alle ${fotos.length} Fotos angekommen sind, bitte im Dossier prüfen.`);
        }
      } else if (r.n < fotos.length) {
        hinweise.push(`Nur ${r.n} von ${fotos.length} Fotos als Vorschau erkannt. ${wieEsEndete(r)}`);
      }
    }
    if (ohneVorschau) {
      // Für den nächsten Lauf: wie der Foto-Bereich gebaut ist und was sich gezählt hat. Ohne Texte, ohne Adressen.
      const auszug = await seite.evaluate(rufe(FOTO_AUSZUG_SKRIPT)).catch(() => null);
      const jetzt = await lies().catch(() => null);
      const geschrieben = auszug !== null && schreibeAuszug(path.join(o.protokollOrdner, FOTO.auszugDatei), { ...(auszug as object), zaehler: { vorher: { ...basis, bausteine: undefined }, nachher: jetzt }, netz: netz.arten() });
      if (geschrieben) hinweise.push(`Der Aufbau des Foto-Bereichs liegt für die Fehlersuche im Protokollordner (${FOTO.auszugDatei}).`);
    }

    const zahl = `${fotos.length} ${fotos.length === 1 ? "Foto ist" : "Fotos sind"} hochgeladen`;
    const woran = erkanntAn ? ` (erkannt an: ${fotoArt(erkanntAn)})` : "";
    if (fotos.length === 1) return `${zahl}.`;
    if (einzeln) return `${zahl}, einzeln und in der Reihenfolge der Galerie. Das Formular hängt jede Übergabe an${woran}.`;
    if (!o.einzeln) return `${zahl}, in einem Stück (Schalter PH_FOTOS=zusammen).`;
    if (verhalten === "ersetzt") return `${zahl}, in einem Stück. Das Formular ersetzt die Fotos bei jeder Übergabe${woran}.`;
    return `${zahl}, in einem Stück. Ob das Formular anhängt oder ersetzt, war nicht zu erkennen.`;
  } finally {
    netz.schluss();
    // Für das Bildschirmfoto des Schritts: der Foto-Bereich im Fenster.
    await rolle();
    await seite.waitForTimeout(150).catch(() => undefined);
  }
}

function schreibeAuszug(datei: string, inhalt: unknown): boolean {
  try {
    writeFileSync(datei, JSON.stringify(inhalt, null, 1));
    return true;
  } catch {
    return false;
  }
}

export function erstellePlaywrightTreiber(o: TreiberOptionen): PhTreiber {
  const basis = new URL(o.basisUrl);

  return {
    ziel: o.ziel,
    async fuehreAus(a: PhAuftrag, melde: (s: PhSchritt) => void, signal?: AbortSignal): Promise<PhErgebnis> {
      if (!a.titel.startsWith(TITEL_PRAEFIX)) {
        return { ok: false, grund: "fehler", detail: `Der Titel beginnt nicht mit ${TITEL_PRAEFIX}.`, dossierUrl: null };
      }
      const abgebrochenErgebnis: PhErgebnis = { ok: false, grund: "abgebrochen", detail: ABBRUCH_DETAIL, dossierUrl: null };
      if (signal?.aborted) return abgebrochenErgebnis;
      mkdirSync(a.protokollOrdner, { recursive: true });
      mkdirSync(path.dirname(a.pdfZiel), { recursive: true });
      mkdirSync(o.profilOrdner, { recursive: true });

      let kontext: BrowserContext;
      try {
        const { chromium } = await import("playwright");
        kontext = await chromium.launchPersistentContext(o.profilOrdner, {
          headless: !o.sichtbar,
          acceptDownloads: true,
          viewport: { width: 1280, height: 900 },
          locale: "de-DE",
        });
      } catch (fehler) {
        return { ok: false, grund: "browser", detail: ersteZeile(fehler), dossierUrl: null };
      }

      // Abbruch durch den Verkäufer: Der Browser wird geschlossen, der laufende Handgriff scheitert daran.
      // Ab dem Klick auf "Dossier anlegen" wirkt der Abbruch nicht mehr.
      let abgebrochen = false;
      let abbrechbar = true;
      // Der Lauf kehrt erst zurück, wenn der Browser wirklich zu ist: Sonst hielte er sein Profil noch offen.
      let schliesst: Promise<void> | null = null;
      const schliesse = (): Promise<void> => (schliesst ??= kontext.close().catch(() => undefined));
      const beiAbbruch = (): void => {
        if (!abbrechbar) return;
        abgebrochen = true;
        void schliesse();
      };
      signal?.addEventListener("abort", beiAbbruch, { once: true });
      if (signal?.aborted) {
        signal.removeEventListener("abort", beiAbbruch);
        await schliesse();
        return abgebrochenErgebnis;
      }

      let nr = 0;
      let bildFrei = false;
      let dossierUrl: string | null = null;
      const hinweise: string[] = [];
      // Gilt für jede Seite, die der Lauf noch lädt (Dossier, Vorschau des Exports): siehe lasseKlicksDurch.
      await kontext.addInitScript({ content: UMFRAGE_SKRIPT }).catch(() => undefined);
      const seite = kontext.pages()[0] ?? (await kontext.newPage());
      seite.setDefaultTimeout(o.schrittWarteMs ?? 15_000);
      // Gesamtfrist: Ein hängender Schritt (zum Beispiel ein Download ohne Ende) hält sonst die einzige Lauf-Sperre.
      let zeitUm = false;
      const gesamtfrist = setTimeout(() => {
        zeitUm = true;
        void schliesse();
      }, o.gesamtWarteMs ?? o.anmeldeWarteMs + o.exportWarteMs + 10 * 60_000);

      const schritt = async (name: string, text: string, ok = true, mitBild = true): Promise<void> => {
        nr += 1;
        let screenshot: string | null = null;
        // Bilder gibt es erst, wenn das Formular sicher erkannt ist. Davor könnte die Seite eine Anmeldung zeigen,
        // auch eingebettet unter der Adresse des Formulars.
        if (mitBild && bildFrei && darfFotografieren(seite.url(), basis, dossierUrl) && !(await istAnmeldeseite(seite))) {
          const datei = `${String(nr).padStart(2, "0")}-${name}.png`;
          const gemacht = await seite
            .screenshot({ path: path.join(a.protokollOrdner, datei), fullPage: true })
            .then(() => true)
            .catch(() => false);
          if (gemacht) screenshot = datei;
        }
        melde({ name, ok, text, screenshot, zeit: new Date().toISOString() });
      };

      const wert = (feld: PhFeldKey): string | number | null => a.eingabe.felder.find((f) => f.feld === feld)?.wert ?? null;

      try {
        if (a.vorhandenesDossier) {
          // Nur exportieren: Das Dossier gibt es schon. Geöffnet wird genau diese eine Seite, nie die Liste.
          if (!istEinzelseite(a.vorhandenesDossier, basis)) throw new Abbruch("fehler", "Der Link ist keine Dossier-Seite dieses Dash.");
          const antwort = await seite.goto(a.vorhandenesDossier, { waitUntil: "domcontentloaded" });
          if (antwort && (antwort.status() === 403 || antwort.status() === 429)) throw new Abbruch("sperre", `Das Dash antwortet mit ${antwort.status()}.`);
          if (await istAnmeldeseite(seite)) throw new Abbruch("anmeldung", "Niemand ist angemeldet. Bitte zuerst einen Lauf mit Anmeldung im Fenster starten.");
          if (!(await sichtbar(seite.getByRole("heading", { name: a.titel }).first(), 20_000)) || !istEinzelseite(seite.url(), basis)) {
            throw new Abbruch("fremdes_dossier", "Die Seite zeigt nicht den Titel des eigenen Dossiers. Das Skript fasst sie nicht an.");
          }
          dossierUrl = seite.url();
          bildFrei = true;
          await schritt("dossier_offen", `Das vorhandene Dossier „${a.titel}“ ist offen.`);
        } else {
        // 1. Formular öffnen, notfalls auf die Anmeldung durch den Menschen warten
        await warteAufFormular(seite, o, (text) => {
          nr += 1;
          melde({ name: "anmeldung", ok: true, text, screenshot: null, zeit: new Date().toISOString() });
        });
        bildFrei = true;
        await schritt("formular_offen", "Das Formular „Neues Dossier“ ist offen.");
        // Die Seite war schon geladen, bevor das Formular erkannt wurde: Hier wirkt der Stil sofort.
        await lasseKlicksDurch(seite, hinweise);

        // 2. Titel, Objektart, Adresse
        await feld(seite, PH.titel).fill(a.titel);
        const typ = wert("typ");
        if (typ !== "Haus" && typ !== "Wohnung") throw new Abbruch("formular", "Objektart fehlt in der Eingabe.");
        await seite.locator(`label[for="${PH.typ[typ]}"]`).click();
        if (!(await feld(seite, PH.typ[typ]).isChecked())) {
          throw new Abbruch("formular", `Die Objektart ${typ} ließ sich nicht wählen.`);
        }

        const adresse = wert("adresse");
        if (typeof adresse !== "string" || !adresse) throw new Abbruch("adresse", "Adresse fehlt in der Eingabe.");
        // Die Adresse wird Zeichen für Zeichen getippt. Ein Zeilenumbruch wäre die Taste Enter.
        if (STEUERZEICHEN.test(adresse)) throw new Abbruch("adresse", "Die Adresse enthält Steuerzeichen. Das Skript tippt sie nicht.");
        if (!passtZurAdresse(adresse, adresse)) {
          throw new Abbruch("adresse", `Adresse „${adresse}“ ohne Straße und Hausnummer: PriceHubble meldet dann „nicht spezifisch genug“.`);
        }
        const adressFeld = feld(seite, PH.adresse);
        // Die Vorschlagsliste reagiert nur auf echte Tastendrücke. Getippt wird deshalb nur das letzte Zeichen,
        // der Rest wird gesetzt. Beim ersten Probelauf am echten Formular (03.12.2026) nahm ein Umfrage-Fenster
        // dem Feld mitten im Tippen den Fokus, und das Formular wählte selbst den ersten Vorschlag zu einer
        // halben Adresse in einer anderen Stadt.
        await adressFeld.fill(adresse.slice(0, -1));
        await adressFeld.pressSequentially(adresse.slice(-1));
        const vorschlag = seite.locator(PH.adressVorschlag).filter({ visible: true }).first();
        if (!(await sichtbar(vorschlag, 8000))) {
          throw new Abbruch("adresse", `Das Dash schlägt zu „${adresse}“ keine Adresse vor.`);
        }
        // Der Vorschlag wird gelesen, bevor er gewählt wird. Ein Treffer in einer anderen Straße wird nicht angeklickt.
        const vorschlagText = (await vorschlag.innerText().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 120);
        if (!passtZurAdresse(vorschlagText, adresse)) {
          throw new Abbruch("adresse", `Das Dash schlägt „${vorschlagText}“ vor. Das passt nicht zu „${adresse}“.`);
        }
        await vorschlag.click();
        if (await sichtbar(seite.getByText(PH.adresseFehler).first(), 800)) {
          throw new Abbruch("adresse", `Das Dash meldet: Adresse „${adresse}“ nicht spezifisch genug.`);
        }
        // Zurücklesen: Im Feld muss jetzt die gewünschte Adresse stehen, nicht irgendeine.
        const gesetzt = (await adressFeld.inputValue()).trim();
        if (!passtZurAdresse(gesetzt, adresse)) {
          throw new Abbruch("adresse", `Im Adressfeld steht „${gesetzt.slice(0, 100)}“. Das passt nicht zu „${adresse}“.`);
        }
        await schritt("adresse", `Titel und Objektart ${typ} sind gesetzt. Gewählte Adresse: „${vorschlagText}“.`);

        // 3. Zahlen, Auswahllisten, Beschreibung. Pflichtfelder müssen klappen, der Rest steht sonst als Hinweis im Protokoll.
        for (const [key, id] of Object.entries(PH.feld) as [FeldKey, string][]) {
          const w = wert(key);
          if (w === null) continue;
          const f = feld(seite, id);
          try {
            await f.fill(String(w));
            // Zurücklesen: Manche Felder formen Zahlen um. Ein Wert, der anders dasteht, zählt als nicht gesetzt.
            const steht = await f.inputValue();
            if (!gleicherWert(steht, w)) throw new Error(`Im Feld steht „${steht.slice(0, 40)}“ statt „${String(w).slice(0, 40)}“.`);
          } catch (fehler) {
            if ((PH.pflicht as readonly string[]).includes(key)) {
              throw new Abbruch("formular", `Pflichtfeld ${id} nicht gesetzt: ${ersteZeile(fehler)}`);
            }
            // Lieber leer als falsch: Ein Feld mit abweichendem Inhalt wird wieder geleert.
            await f.fill("", { timeout: 2000 }).catch(() => undefined);
            hinweise.push(`Feld ${id} nicht gesetzt.`);
          }
        }
        const subtyp = wert("subtyp");
        if (typeof subtyp === "string" && !(await waehle(seite, PH.subtyp.id, PH.subtyp.option[subtyp as Subtyp] ?? ""))) {
          hinweise.push("Subtyp nicht gesetzt: Option nicht gefunden.");
        }
        const heizung = wert("heizungsart");
        if (typeof heizung === "string" && !(await waehle(seite, PH.heizung.id, PH.heizung.option[heizung as Heizungsart] ?? ""))) {
          hinweise.push("Heizungsart nicht gesetzt: Option nicht gefunden.");
        }
        const label = wert("energie_label");
        if (typeof label === "string" && !(await waehle(seite, PH.energieLabel.id, label))) {
          hinweise.push("Energie-Label nicht gesetzt: Option nicht gefunden.");
        }
        const beschreibungRoh = wert("beschreibung");
        if (typeof beschreibungRoh === "string") {
          // Auch eine früher gespeicherte Eingabe geht nie länger ins Formular, als es annimmt (Lauf 23, 04.12.2026).
          const beschreibung = kuerzeBeschreibung(beschreibungRoh);
          if (beschreibung.length < beschreibungRoh.trim().length) hinweise.push(`Beschreibung auf ${beschreibung.length} Zeichen gekürzt.`);
          const editor = seite.locator(PH.beschreibung).first();
          try {
            await editor.fill(beschreibung);
            if (!gleicherWert(await editor.innerText(), beschreibung)) throw new Error("Der Text im Editor weicht ab.");
          } catch {
            hinweise.push("Beschreibung nicht gesetzt.");
          }
        }
        await schritt("angaben", "Die Angaben zum Objekt sind eingetragen.");

        // 4. Qualität und Zustand, von unten nach oben: Jede gesetzte Reihe verschiebt die Zeilen darunter.
        for (const raum of [...RAEUME].reverse()) {
          for (const art of ["zustand", "qualitaet"] as const) {
            const stufe = wert(`${art}_${raum}`);
            if (typeof stufe !== "number") continue;
            await setzeSterne(seite, art, raum, stufe);
          }
        }
        await schritt("sterne", "Qualität und Zustand sind gesetzt, nie auf der höchsten Stufe.");

        // 5. Fotos aus dem lokalen Arbeitsordner
        // AK37: Die Fotos gehen einzeln und nacheinander ins Formular, das Titelbild zuerst. Erst wenn ein Foto
        // angekommen ist, folgt das nächste. Im ersten echten Dossier (03.12.2026) stand Bild 3 vorn: Bei einer
        // Übergabe in einem Stück entscheidet offenbar die Reihenfolge der Ankunft.
        if (a.fotos.length > 0) {
          const text = await ladeFotosHoch(seite, a.fotos, { einzeln: o.fotosEinzeln !== false, protokollOrdner: a.protokollOrdner }, hinweise);
          await schritt("fotos", text);
        }

        if (o.trocken) {
          throw new Abbruch("trockenlauf", "Probelauf: Das Formular ist ausgefüllt, angelegt wurde nichts.");
        }

        // 6. Anlegen und prüfen, dass es das eigene Dossier ist
        // Ab hier kann im Dash ein Dossier liegen. Der Schritt steht im Protokoll, damit kein zweiter Lauf ein Duplikat anlegt.
        // Erst prüfen, ob der Knopf bedienbar ist (ohne zu klicken). Solange Fotos hochladen, kann er gesperrt sein.
        // Der Schritt "anlegen_klick" steht erst im Protokoll, wenn der Klick wirklich folgt: Beim ersten echten
        // Lauf (03.12.2026) kam der Klick nicht durch, das Protokoll behauptete ihn aber schon.
        const anlegen = seite.locator(PH.anlegenKnopf);
        let frei = true;
        try {
          await anlegen.click({ trial: true, timeout: 90_000 });
        } catch (fehler) {
          if (!(await anlegen.isEnabled().catch(() => false))) {
            throw new Abbruch("formular", `Der Knopf „Dossier anlegen“ ist nicht bedienbar. Angelegt wurde nichts. ${ersteZeile(fehler)}`);
          }
          // Der Knopf ist da und nicht gesperrt, aber etwas liegt darüber (zum Beispiel ein Umfrage-Fenster).
          frei = false;
          hinweise.push(`Der Knopf „Dossier anlegen“ war verdeckt: ${ersteZeile(fehler)}`);
        }
        // Letzte Stelle für einen Abbruch. Danach kann im Dash ein Dossier liegen.
        if (abgebrochen || signal?.aborted) throw new Abbruch("abgebrochen", ABBRUCH_DETAIL);
        abbrechbar = false;
        await schritt("anlegen_klick", "Klick auf „Dossier anlegen“.", true, false);
        if (frei) await anlegen.click();
        else await anlegen.dispatchEvent("click");
        // Erfolg heißt: Die Seite steht auf einem einzelnen Dossier. Eine Meldung zählt nur, solange das nicht so ist.
        const anlegeFrist = Date.now() + 60_000;
        while (!istEinzelseite(seite.url(), basis)) {
          const meldung = seite.getByRole("alert").first();
          if (await meldung.isVisible().catch(() => false)) {
            const text = (await meldung.innerText().catch(() => "")).slice(0, 200);
            throw new Abbruch(PH.adresseFehler.test(text) ? "adresse" : PH.textZuLang.test(text) ? "abgelehnt" : "anlegen", `Das Dash lehnt das Formular ab: ${text}`);
          }
          // Das echte Dash zeigt die Meldung am Feld, nicht als Hinweisfenster. Das Formular bleibt dann offen.
          if (await seite.getByText(PH.textZuLang).first().isVisible().catch(() => false)) {
            throw new Abbruch("abgelehnt", "Das Dash lehnt das Formular ab: Der Text ist zu lang. Das Formular blieb offen, angelegt wurde nichts.");
          }
          if (Date.now() > anlegeFrist) {
            throw new Abbruch("anlegen", "Nach dem Klick auf „Dossier anlegen“ ist keine Dossier-Seite erschienen.");
          }
          await seite.waitForTimeout(300);
        }
        // Das eigene Dossier: Der Titel steht in einer Überschrift oder im Seitentitel. Ein Hinweis irgendwo auf der Seite reicht nicht.
        const ueberschrift = seite.getByRole("heading", { name: a.titel }).first();
        let eigenes = false;
        for (const ende = Date.now() + 20_000; Date.now() < ende && !eigenes; ) {
          eigenes = (await ueberschrift.isVisible().catch(() => false)) || (await seite.title().catch(() => "")).includes(a.titel);
          if (!eigenes) await seite.waitForTimeout(300);
        }
        if (!eigenes || !istEinzelseite(seite.url(), basis)) {
          throw new Abbruch("fremdes_dossier", "Die Seite zeigt nicht den Titel des eigenen Dossiers. Das Skript fasst sie nicht an.");
        }
        dossierUrl = seite.url();
        await schritt("angelegt", `Das Dossier „${a.titel}“ ist angelegt.`);

        }

        // 7. Export: Der Knopf ist gesperrt, solange PriceHubble rechnet.
        try {
          await klicke(knopf(seite, PH.teilen).first(), hinweise);
          const fenster = seite.locator(PH.exportFenster);
          const weiter = fenster.getByRole("button", { name: PH.weiter, exact: true });
          // Fenster 1: "Als PDF teilen" ist vorgewählt. Ist es das nicht, wählt das Skript es.
          const alsPdf = feld(seite, PH.exportPdfWahl);
          await alsPdf.waitFor({ state: "attached" });
          if (!(await alsPdf.isChecked())) await alsPdf.check({ force: true });
          await klicke(weiter, hinweise);
          // Fenster 2: Die vermessene Vorlage muss vorgewählt sein. Sonst exportiert das Skript nichts.
          if (!(await sichtbar(fenster.getByText(PH.vorlage, { exact: true }).first(), 8000))) {
            throw new Abbruch("export", `Die Vorlage „${PH.vorlage}“ ist nicht vorgewählt. Das Skript exportiert nichts.`);
          }
          await klicke(weiter, hinweise);
          // Die Vorschau ist eine eigene Seite. Sie zeigt den Kontaktblock des Konto-Inhabers: kein Bild davon.
          await seite.waitForURL((u) => u.pathname.includes(PH.vorschauPfad), { timeout: 60_000 });
          const laden = knopf(seite, PH.herunterladen).first();
          await laden.waitFor({ state: "visible" });
          const frist = Date.now() + o.exportWarteMs;
          for (;;) {
            const frei = (await laden.isEnabled().catch(() => false)) && (await laden.getAttribute("aria-disabled").catch(() => null)) !== "true";
            if (frei) break;
            if (Date.now() > frist) throw new Error("Der Knopf „Herunterladen“ ist nicht frei geworden.");
            await seite.waitForTimeout(500);
          }
          const [download] = await Promise.all([seite.waitForEvent("download", { timeout: 60_000 }), klicke(laden, hinweise)]);
          await download.saveAs(a.pdfZiel);
        } catch (fehler) {
          throw fehler instanceof Abbruch ? fehler : new Abbruch("export", `Export gescheitert: ${ersteZeile(fehler)}`);
        }
        if (!istPdf(a.pdfZiel)) throw new Abbruch("export", "Die heruntergeladene Datei ist kein PDF.");
        await schritt("export", "Das PDF ist exportiert und gespeichert.");

        return { ok: true, dossierUrl, hinweise };
      } catch (fehler) {
        if (abgebrochen) {
          await schritt("abbruch", ABBRUCH_DETAIL, false, false).catch(() => undefined);
          return abgebrochenErgebnis;
        }
        const grund: PhGrund = zeitUm ? "zeit" : fehler instanceof Abbruch ? fehler.grund : "fehler";
        const detail = zeitUm ? "Der Lauf hat seine Höchstdauer überschritten. Der Browser wurde geschlossen." : ersteZeile(fehler);
        await schritt(grund === "trockenlauf" ? "trockenlauf" : "abbruch", detail, false, grund !== "anmeldung" && grund !== "sperre").catch(() => undefined);
        return { ok: false, grund, detail, dossierUrl };
      } finally {
        signal?.removeEventListener("abort", beiAbbruch);
        clearTimeout(gesamtfrist);
        await schliesse();
      }
    },
  };
}
