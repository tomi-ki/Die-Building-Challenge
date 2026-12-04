// Befehle der Bildwerkstatt für die Claude-Session (AK34, ADR 0010, Arbeitsanweisung: docs/bildwerkstatt.md).
// Das Werkzeug arbeitet direkt auf der Datenbank. Der Server darf dabei laufen.
//
//   npm run bild -- liste                                   Vorgänge, die auf die Bildwerkstatt warten
//   npm run bild -- auftrag <Vorgang>                       Bildauftrag schreiben und ausgeben
//   npm run bild -- deckel [<Vorgang>]                      Stand des Deckels
//   npm run bild -- buchen <Vorgang> --modell <Kennung> [--credits <Zahl>]
//   npm run bild -- einlesen <Vorgang> --buchung <Nr> --datei <Pfad> --art aufgewertet --bezug <Foto-Nr>
//   npm run bild -- einlesen <Vorgang> --buchung <Nr> --datei <Pfad> --art vorlage --motiv <Kennung>
//   npm run bild -- verwerfen <Buchung> --grund <Text>      bezahlt, aber unbrauchbar: bleibt im Buch
//   npm run bild -- storno <Buchung> --grund <Text>         gescheitert, nichts abgebucht: Platz wird frei
//
// Erst buchen, dann erzeugen. Ohne Buchung liest das Werkzeug nichts ein. Es erzeugt selbst kein Bild
// und ruft keinen Bildanbieter auf.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ladeKonfig, WURZEL } from "../src/config.js";
import { oeffneDb } from "../src/db.js";
import {
  auftragPfad,
  bucheErzeugung,
  deckelStand,
  hellAlleAuf,
  ladeKiBilder,
  liesBildEin,
  listeWartende,
  schreibeAuftrag,
  storniere,
  verwerfeBuchung,
  type BildTeile,
  type BildZiel,
} from "../src/vorgang/bildwerkstatt.js";
import { leseZustand } from "../src/vorgang/dienst.js";

const envDatei = path.join(WURZEL, ".env");
if (existsSync(envDatei)) process.loadEnvFile(envDatei);
const konfig = ladeKonfig();
const dbDatei = path.join(konfig.datenOrdner, "immoboost.sqlite");
if (!existsSync(dbDatei)) {
  console.error(`Keine Datenbank unter ${dbDatei}. Stimmt IMMOBOOST_DATEN?`);
  process.exit(1);
}
const db = oeffneDb(dbDatei);
const d: BildTeile = { db, konfig, log: () => undefined };

const [befehl, ...rest] = process.argv.slice(2);
const schalter = (name: string): string | undefined => {
  const stelle = rest.indexOf(`--${name}`);
  return stelle >= 0 ? rest[stelle + 1] : undefined;
};
const erstes = rest[0] && !rest[0].startsWith("--") ? rest[0] : undefined;
const aus = (daten: unknown): void => console.log(JSON.stringify(daten, null, 2));
const ende = (code: number): never => {
  db.close();
  process.exit(code);
};
const fehlt = (was: string): never => {
  console.error(`Es fehlt: ${was}. Aufruf siehe Kopf von scripts/bild.ts.`);
  return ende(1);
};

const GRUND: Record<string, string> = {
  zustand: "Der Vorgang wartet nicht (mehr) auf die Bildwerkstatt. Buchen und einlesen geht nur im Zustand dossier_bezahlt.",
  modell: `Unbekanntes Modell. Erlaubt: ${Object.keys(konfig.bilder.modelle).join(", ")}.`,
  credits: "Die Credits müssen eine Zahl über 0 und höchstens 50 sein.",
  tagesdeckel: "Der Tagesdeckel wäre überschritten. Heute nichts mehr erzeugen.",
  dossier_voll: "Dieses Dossier hat die Höchstzahl an KI-Bildern erreicht. Nichts mehr erzeugen.",
  buchung: "Keine freie Buchung dieses Vorgangs mit dieser Nummer. Erst buchen, dann erzeugen, dann einlesen.",
  bezug: "Dieses Foto der Anzeige gibt es nicht. --bezug ist die Nummer aus dem Auftrag.",
  motiv: "Für dieses Motiv gibt es kein Beispielbild. --motiv ist eine Kennung aus dem Auftrag (vorlagen mit beispiel).",
  bild: "Die Datei ist kein lesbares Bild (JPG, PNG oder WebP, höchstens 25 MB).",
  unbekannt: "Diese Buchung gibt es nicht.",
  status: "Diese Buchung ist schon erledigt und lässt sich nicht mehr ändern.",
};

switch (befehl) {
  case "liste": {
    aus({ daten: konfig.datenOrdner, warten: listeWartende(d) });
    break;
  }
  case "auftrag": {
    const id = erstes ?? fehlt("die Kennung des Vorgangs");
    const auftrag = schreibeAuftrag(d, id);
    if (!auftrag) {
      console.error("Zu diesem Vorgang gibt es kein bezahltes Hausdossier.");
      ende(1);
    }
    aus({
      datei: auftragPfad(konfig.datenOrdner, id),
      zustand: leseZustand(db, id),
      auftrag,
      schon_eingelesen: ladeKiBilder(d, id).map((k) => ({ id: k.id, art: k.art, bezug: k.bezugBild, motiv: k.motiv, modell: k.modell, status: k.status })),
      deckel: deckelStand(d, id),
      modelle: konfig.bilder.modelle,
    });
    break;
  }
  case "deckel": {
    aus(deckelStand(d, erstes ?? null));
    break;
  }
  case "buchen": {
    const id = erstes ?? fehlt("die Kennung des Vorgangs");
    const modell = schalter("modell") ?? fehlt("--modell");
    const credits = schalter("credits");
    const r = bucheErzeugung(d, id, modell, credits === undefined ? {} : { credits: Number(credits.replace(",", ".")) });
    aus(r.ok ? r : { ...r, hinweis: GRUND[r.grund] });
    if (!r.ok) ende(2);
    break;
  }
  case "einlesen": {
    const id = erstes ?? fehlt("die Kennung des Vorgangs");
    const buchung = Number(schalter("buchung") ?? fehlt("--buchung"));
    const datei = schalter("datei") ?? fehlt("--datei");
    const art = schalter("art") ?? fehlt("--art (aufgewertet, einrichtung oder vorlage)");
    if (!existsSync(datei)) {
      console.error(`Datei nicht gefunden: ${datei}`);
      ende(1);
    }
    const ziel: BildZiel =
      art === "vorlage" ? { art: "vorlage", motiv: schalter("motiv") ?? fehlt("--motiv") } : art === "aufgewertet" || art === "einrichtung" ? { art, bezug: Number(schalter("bezug") ?? fehlt("--bezug")) } : fehlt("--art aufgewertet, --art einrichtung oder --art vorlage");
    const r = await liesBildEin(d, id, { buchung, daten: readFileSync(datei), ...ziel });
    aus(r.ok ? { ...r, deckel: deckelStand(d, id), weiter: `Der Prüfer entscheidet auf ${konfig.basisUrl}/pruefer/${id}/bilder` } : { ...r, hinweis: GRUND[r.grund] });
    if (!r.ok) ende(2);
    break;
  }
  case "aufhellen": {
    // Ist-Fassungen ohne KI: jedes Foto der Anzeige heller und klarer, auf diesem Rechner, ohne Buchung.
    const id = erstes ?? fehlt("die Kennung des Vorgangs");
    const r = await hellAlleAuf(d, id);
    aus(r.ok ? { ...r, weiter: `Der Prüfer entscheidet auf ${konfig.basisUrl}/pruefer/${id}/bilder` } : { ...r, hinweis: GRUND[r.grund] });
    if (!r.ok) ende(2);
    break;
  }
  case "verwerfen":
  case "storno": {
    const buchung = Number(erstes ?? fehlt("die Nummer der Buchung"));
    const grund = schalter("grund") ?? fehlt("--grund");
    const r = befehl === "storno" ? storniere(d, buchung, grund) : verwerfeBuchung(d, buchung, grund);
    aus(r.ok ? { ...r, deckel: deckelStand(d, null) } : { ...r, hinweis: GRUND[r.grund] });
    if (!r.ok) ende(2);
    break;
  }
  default:
    console.error("Befehle: liste, auftrag, deckel, aufhellen, buchen, einlesen, verwerfen, storno. Aufruf siehe Kopf von scripts/bild.ts.");
    ende(1);
}
db.close();
