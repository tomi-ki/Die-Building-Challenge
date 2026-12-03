import { html } from "hono/html";
import type { Child } from "hono/jsx";
import { versionsStand } from "../version.js";

// Bei jeder Änderung an stil.css oder app.js hochzählen, sonst zeigt der Browser die alte Fassung.
export const STAND = "7";

export interface WarteText {
  text: string;
  dauer: string;
}

const STANDARD_WARTEN: WarteText = { text: "Einen Moment bitte …", dauer: "Das dauert bis zu einer Minute." };

/**
 * start: die breite Startseite mit Menü. treppe: die Seiten des Verkäufers.
 * nuechtern: Prüfer, Makler und Postfach, gleiche Farben und Schriften, ohne Zierde.
 */
export type SeitenArt = "start" | "treppe" | "nuechtern";

const KOPF_ZUSATZ: Record<SeitenArt, string> = {
  start: "",
  treppe: "Der Check für Ihre Kleinanzeige",
  nuechtern: "Arbeitsbereich der Demo",
};

/**
 * neuLadenSek: Die Seite lädt sich selbst neu, solange im Hintergrund etwas läuft.
 * neuLadenOhneSkript: dasselbe, aber nur ohne JavaScript. Mit JavaScript holt das Skript den Stand selbst (ADR 0009).
 */
export function Seite(props: {
  titel: string;
  children?: Child;
  warte?: WarteText;
  neuLadenSek?: number;
  neuLadenOhneSkript?: number;
  art?: SeitenArt;
}) {
  const warte = props.warte ?? STANDARD_WARTEN;
  const art = props.art ?? "treppe";
  const menue =
    art === "start"
      ? html`<nav class="kopf-nav" aria-label="Hauptmenü">
          <a href="#beispiel">Beispiel</a><a href="#ablauf">So geht's</a><a href="#preise">Preise</a><a href="#fragen">Fragen</a>
        </nav>
        <a class="knopf klein-knopf" href="#pruefen">Anzeige prüfen</a>`
      : html`<span class="kopf-zusatz">${KOPF_ZUSATZ[art]}</span>`;
  return html`<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${props.titel}</title>
    ${props.neuLadenSek ? html`<meta http-equiv="refresh" content="${String(Math.round(props.neuLadenSek))}" />` : ""}
    ${props.neuLadenOhneSkript
      ? html`<noscript><meta http-equiv="refresh" content="${String(Math.round(props.neuLadenOhneSkript))}" /></noscript>`
      : ""}
    <link rel="icon" href="/static/favicon.svg" type="image/svg+xml" />
    <link rel="preload" href="/static/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/static/fonts/nunito-sans-latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/static/stil.css?v=${STAND}" />
    <script src="/static/app.js?v=${STAND}" defer></script>
  </head>
  <body class="${art}">
    <header class="kopf">
      <div class="rahmen">
        <a class="marke" href="/">
          <span class="marke-zeichen" aria-hidden="true"
            ><svg viewBox="0 0 20 20" fill="none">
              <path d="M3.5 10L10 4.5 16.5 10" stroke="#F2C46B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M6 9.5V16h8V9.5" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" /></svg
          ></span>
          ImmoBoost
        </a>
        ${menue}
      </div>
    </header>
    ${props.children}
    <div class="warte" role="status" aria-live="polite">
      <div class="warte-kreis" aria-hidden="true"></div>
      <p>${warte.text}</p>
      <p class="klein">${warte.dauer}</p>
    </div>
    <footer class="fuss">
      <div class="rahmen">
        <div>
          <p>Bessere Anzeige, keine Verkaufsgarantie. Keine Rechtsberatung, kein Wertgutachten.</p>
          <p>ImmoBoost ist ein unabhängiger Dienst und gehört nicht zu Kleinanzeigen.</p>
          <p>Demo für die Building Challenge #5. Keine echte Zahlung, kein echter Versand.</p>
        </div>
        <nav class="fuss-nav" aria-label="Demo und Nachweise">
          <a href="/postfach">Demo-Postfach</a>
          <a href="/anmelden">Anmelden für Makler und Prüfer</a>
          <a href="/bildnachweise">Bildnachweise</a>
        </nav>
        <p class="fuss-version">
          <a href="/version" title="Versionen und Änderungen">${versionsStand().zeile}</a>
        </p>
      </div>
    </footer>
  </body>
</html>`;
}

const zahl = new Intl.NumberFormat("de-DE");
export const ganz = (n: number): string => zahl.format(Math.round(n));
export const euro = (n: number): string => `${zahl.format(n)} €`;

const datumForm = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });
const zeitForm = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
export const datum = (iso: string): string => datumForm.format(new Date(iso));
export const datumZeit = (iso: string): string => zeitForm.format(new Date(iso));
