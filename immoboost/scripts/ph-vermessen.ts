// Vermisst das Formular "Neues Dossier": liest nur die Bauart der Felder, trägt nichts ein, legt nichts an.
// Zweck: die Suchmuster in src/ph/selektoren.ts gegen die echte Seite prüfen, bevor der erste Lauf startet.
//
// Start von Hand im Ordner immoboost:  npm run ph:vermessen
// Ziel ist, was die .env festlegt: ohne Schalter die nachgebaute Seite (der Server muss laufen),
// mit PH_ZIEL=echt und PH_VERTRAG_GEPRUEFT=ja das echte Dash. Dort meldet sich der Konto-Inhaber
// im Fenster selbst an. Das Skript tippt kein Passwort und öffnet nur diese eine Seite.
import "../src/pw-pfad.js"; // muss vor playwright stehen
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { ladeKonfig, WURZEL } from "../src/config.js";
import { PH } from "../src/ph/selektoren.js";
import { warteAufFormular } from "../src/ph/treiber.js";
import { echteZugriffe24h, merkeEchtenZugriff } from "../src/ph/zaehler.js";

const envDatei = path.join(WURZEL, ".env");
if (existsSync(envDatei)) process.loadEnvFile(envDatei);
const konfig = ladeKonfig();
const ph = konfig.ph;

// Läuft im Browser. Sammelt Bauart und Beschriftung, nie den Inhalt eines Feldes.
const SAMMLE = `(() => {
  const kurz = (s) => (s || "").replace(/\\s+/g, " ").trim().slice(0, 80);
  const davor = (el) => {
    let k = el.previousElementSibling;
    while (k && !kurz(k.innerText)) k = k.previousElementSibling;
    return k ? kurz(k.innerText) : kurz(el.parentElement && el.parentElement.innerText);
  };
  const felder = [];
  const auswahl = "input, select, textarea, button, [role=combobox], [role=radio], [role=radiogroup], [role=button], [role=tab], [role=listbox]";
  for (const el of document.querySelectorAll(auswahl)) {
    if (el.type === "hidden") continue;
    felder.push({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type"),
      name: el.getAttribute("name"),
      id: el.id || null,
      role: el.getAttribute("role"),
      ariaLabel: el.getAttribute("aria-label"),
      placeholder: el.getAttribute("placeholder"),
      label: el.labels && el.labels[0] ? kurz(el.labels[0].innerText) : null,
      textDavor: davor(el),
      text: ["BUTTON", "A"].includes(el.tagName) || el.getAttribute("role") ? kurz(el.innerText) : null,
      optionen: el.tagName === "SELECT" ? Array.from(el.options).slice(0, 20).map((o) => kurz(o.text)) : null,
      sichtbar: !!(el.offsetWidth || el.offsetHeight),
    });
  }
  const ueberschriften = Array.from(document.querySelectorAll("h1, h2, h3, h4, legend")).map((h) => kurz(h.innerText));
  return { url: location.origin + location.pathname, titel: document.title, ueberschriften, felder };
})()`;

const zeit = new Date().toISOString().replace(/[:.]/g, "-");
const ordner = path.join(konfig.datenOrdner, "ph-protokolle", `vermessung-${zeit}`);
mkdirSync(ordner, { recursive: true });
mkdirSync(ph.profilOrdner, { recursive: true });

console.log(`Ziel: ${ph.ziel} (${ph.basisUrl})`);
if (ph.ziel === "echt") {
  // Auch die Vermessung zählt als Zugriff auf das echte Dash (höchstens 5 in 24 Stunden, zusammen mit den Läufen).
  if (echteZugriffe24h(ph.profilOrdner) >= ph.laeufeProTag) {
    console.error(`Schon ${ph.laeufeProTag} Zugriffe auf das Dash in 24 Stunden. Die Vermessung startet nicht.`);
    process.exit(1);
  }
  merkeEchtenZugriff(ph.profilOrdner);
  console.log("Bitte im Fenster selbst anmelden. Das Skript wartet bis zu 5 Minuten und tippt nichts.");
}

const kontext = await chromium.launchPersistentContext(ph.profilOrdner, {
  headless: false,
  viewport: { width: 1280, height: 900 },
  locale: "de-DE",
});
try {
  const seite = kontext.pages()[0] ?? (await kontext.newPage());
  await warteAufFormular(seite, ph, (text) => console.log(text));
  const bild = (await seite.evaluate(SAMMLE)) as { felder: { id: string | null }[] };
  writeFileSync(path.join(ordner, "formular.json"), JSON.stringify(bild, null, 2));
  await seite.screenshot({ path: path.join(ordner, "formular.png"), fullPage: true });

  // Kurzer Abgleich: Welche Kennungen aus selektoren.ts gibt es auf der Seite? Die Startansicht zeigt die
  // Objektart Wohnung. Felder, die es nur beim Haus gibt (Grundstücksfläche), fehlen dort zu Recht.
  const da = new Set(bild.felder.map((f) => f.id).filter(Boolean));
  const gesucht = [PH.titel, PH.adresse, ...Object.values(PH.feld), PH.subtyp.id, PH.heizung.id, PH.energieLabel.id];
  const fehlt = gesucht.filter((g) => !da.has(g));
  console.log(`${bild.felder.length} Bedienelemente gelesen. Ergebnis: ${ordner}`);
  console.log(fehlt.length === 0 ? "Alle gesuchten Kennungen gefunden." : `Nicht in der Startansicht: ${fehlt.join(", ")}`);
} catch (fehler) {
  console.error("Vermessung gescheitert:", fehler instanceof Error ? fehler.message.split("\n")[0] : fehler);
  process.exitCode = 1;
} finally {
  await kontext.close();
}
