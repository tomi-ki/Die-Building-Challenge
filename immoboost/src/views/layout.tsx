import { html } from "hono/html";
import type { Child } from "hono/jsx";

// Bei jeder Änderung an stil.css oder app.js hochzählen, sonst zeigt der Browser die alte Fassung.
export const STAND = "5";

export interface WarteText {
  text: string;
  dauer: string;
}

const STANDARD_WARTEN: WarteText = { text: "Einen Moment bitte …", dauer: "Das dauert bis zu einer Minute." };

/** neuLadenSek: Die Seite lädt sich selbst neu, solange im Hintergrund etwas läuft. */
export function Seite(props: { titel: string; children?: Child; warte?: WarteText; neuLadenSek?: number }) {
  const warte = props.warte ?? STANDARD_WARTEN;
  return html`<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${props.titel}</title>
    ${props.neuLadenSek ? html`<meta http-equiv="refresh" content="${String(Math.round(props.neuLadenSek))}" />` : ""}
    <link rel="stylesheet" href="/static/stil.css?v=${STAND}" />
    <script src="/static/app.js?v=${STAND}" defer></script>
  </head>
  <body>
    <header class="kopf">
      <a class="marke" href="/">Immo<span>Boost</span></a>
      <span class="marke-zusatz">Immo-Scan für Ihre Kleinanzeige</span>
    </header>
    ${props.children}
    <div class="warte" role="status" aria-live="polite">
      <div class="warte-kreis" aria-hidden="true"></div>
      <p>${warte.text}</p>
      <p class="klein">${warte.dauer}</p>
    </div>
    <footer class="fuss">
      <p>
        Demo für die Building Challenge #5. Keine echte Zahlung, kein echter Versand.
        <a href="/postfach">Demo-Postfach</a> · <a href="/anmelden">Anmelden für Makler und Prüfer</a>
      </p>
      <p>Bessere Anzeige, keine Verkaufsgarantie. Keine Rechtsberatung, kein Wertgutachten.</p>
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
