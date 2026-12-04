import type { Child } from "hono/jsx";
import type { SchrittStatus } from "../domain/fortschritt.js";
import type { DossierStand, LaufStand, SchrittAnsicht } from "../vorgang/stand.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import { PREIS_ANZEIGE_EUR } from "../vorgang/kontakt.js";
import { euro, Seite } from "./layout.js";
import { Stufen } from "./teile.js";

// Fortschritt langer Läufe (AK25 bis AK30, ADR 0009): Schritte mit Kreisen und Haken, Balken, Restzeit,
// Knopf "Abbrechen". Dieselbe Anzeige kommt als ganze Seite und als Stück für den Abruf des Stands.
// Das Skript tauscht darin nur Klassen und Texte. Keine Handschrift in Statuszeilen.

/** Zeile zum Schritt der Bildwerkstatt, solange ein Mensch daran arbeitet. */
const SCHRITT_ZEILE: Record<string, string> = {
  bilder: "Ein Mensch aus unserem Team sieht Ihre Fotos durch und bereitet sie für die Schätzung auf.",
};

const STATUS_WORT: Record<SchrittStatus, string> = { fertig: "fertig", laeuft: "läuft gerade", offen: "kommt noch", fehler: "gescheitert" };

/** Der Knopf zum Abbrechen oder der Satz, warum es keinen gibt. */
export type Abbruch = { art: "knopf"; pfad: string; hilfe: string } | { art: "satz"; text: string } | { art: "keiner" };

export interface LaufAnzeigeProps {
  stand: LaufStand;
  /** Unter dieser Adresse holt das Skript den Stand neu. */
  standPfad: string;
  /** Dorthin geht es, wenn der Lauf zu Ende ist. */
  ziel: string;
  abbruch: Abbruch;
  token: string;
  /**
   * Gesetzt, wenn gerade ein Mensch arbeitet und kein Lauf (AK32): Dann gibt es keinen Balken, keine
   * Prozentzahl und keine Restzeit, nur diesen Satz. Das Skript fragt den Stand dann nicht ab.
   */
  wartet?: string;
  /** Was am gescheiterten Schritt steht: Erklärung und das, was der Nutzer tun kann (AK28). */
  fehlerHilfe?: (s: SchrittAnsicht) => Child;
}

export function LaufAnzeige(p: LaufAnzeigeProps) {
  const { stand } = p;
  const wartet = p.wartet !== undefined;
  const laeuft = stand.status === "laeuft" && !wartet;
  return (
    <div class="fortschritt" data-lauf data-status={wartet ? "wartet" : stand.status} data-stand={p.standPfad} data-ziel={p.ziel}>
      {wartet ? (
        <p class="lauf-wartet">{p.wartet}</p>
      ) : (
        <>
          <div class="lauf-kopf">
            <p class="lauf-rest">{laeuft ? stand.rest : stand.status === "fertig" ? "Fertig" : "Angehalten"}</p>
            <p class="lauf-prozent">{stand.prozent} %</p>
          </div>
          <progress class={`lauf-balken${laeuft ? "" : " steht"}`} max={100} value={stand.prozent} aria-label="Fortschritt in Prozent">
            {stand.prozent} %
          </progress>
        </>
      )}
      <p class="nur-vorlesen" role="status" aria-live="polite" data-live>
        {stand.live}
      </p>
      <ol class="lauf-liste">
        {stand.schritte.map((s) => (
          <li class={`lauf-schritt ist-${s.status}`} data-schritt={s.key}>
            <span class="lauf-kreis" aria-hidden="true"></span>
            <div class="lauf-inhalt">
              <p class="lauf-name">
                {s.name} <span class="nur-vorlesen">({STATUS_WORT[s.status]})</span>
              </p>
              <p class="lauf-zeile">{s.zeile ?? (wartet && s.status === "laeuft" ? (SCHRITT_ZEILE[s.key] ?? "") : "")}</p>
              <ul class="lauf-fakten">
                {s.fakten.map((f) => (
                  <li>{f}</li>
                ))}
              </ul>
              {s.status === "fehler" && <div class="lauf-fehler">{p.fehlerHilfe?.(s)}</div>}
            </div>
          </li>
        ))}
      </ol>
      <div class="lauf-abbruch" data-abbruch data-art={laeuft ? p.abbruch.art : "keiner"}>
        {laeuft && p.abbruch.art === "knopf" && (
          <form method="post" action={p.abbruch.pfad} data-wartet>
            <input type="hidden" name="_t" value={p.token} />
            <button type="submit" class="leise">
              Abbrechen
            </button>
            <p class="hilfe">{p.abbruch.hilfe}</p>
          </form>
        )}
        {laeuft && p.abbruch.art === "satz" && <p class="hilfe">{p.abbruch.text}</p>}
      </div>
    </div>
  );
}

const ABBRUCH_WARTE = { text: "Wird abgebrochen …", dauer: "Das dauert nur einen Moment." };

function Schaulauf(p: { stand: LaufStand }) {
  if (!p.stand.schaulauf) return null;
  return (
    <p class="banner banner-leise" role="note">
      Demo mit festen Beispielantworten: Jeder Schritt läuft wirklich, hält aber kurz an, damit Sie ihn sehen. Mit echter KI
      dauert der längste Schritt rund eine Minute.
    </p>
  );
}

const ABRUF_TEXT: Record<string, string> = {
  abruf_kein_anzeigen_link: "Das ist kein Link zu einer Anzeige auf kleinanzeigen.de.",
  abruf_nicht_gefunden: "Unter diesem Link gibt es keine Anzeige mehr. Vielleicht wurde sie gelöscht.",
  abruf_gesperrt: "Kleinanzeigen hat den Abruf abgelehnt. Wir umgehen solche Sperren nicht.",
  abruf_nicht_lesbar: "Wir konnten die Anzeige unter diesem Link nicht lesen.",
  abruf_netz: "Kleinanzeigen ist gerade nicht erreichbar.",
};

/** Erklärung zu jedem Grund, aus dem ein Check scheitern kann, in Klartext. */
const CHECK_FEHLER: Record<string, { titel: string; text: string }> = {
  bild_ungueltig: {
    titel: "Eine Datei ist kein lesbares Bild",
    text: "Erlaubt sind JPG, PNG und WebP, je höchstens 10 MB. Bitte wählen Sie Ihre Fotos noch einmal aus.",
  },
  nicht_eingerichtet: {
    titel: "Die KI-Prüfung ist hier noch nicht eingerichtet",
    text: "Auf diesem Rechner fehlt der Schlüssel für die KI. Ohne Schlüssel prüft die Demo nur die Beispiel-Anzeige.",
  },
  abgelehnt: { titel: "Diese Anzeige konnten wir nicht prüfen", text: "Die KI hat die Prüfung dieser Anzeige abgelehnt." },
  fehler: { titel: "Die Prüfung ist gerade nicht erreichbar", text: "Bitte versuchen Sie es in ein paar Minuten noch einmal." },
  neustart: {
    titel: "Die Prüfung wurde unterbrochen",
    text: "Der Server wurde während der Prüfung neu gestartet. Bitte starten Sie die Prüfung noch einmal.",
  },
};
const KEIN_VERLASS = {
  titel: "Kein verlässliches Ergebnis",
  text: "Die Prüfung hat für zu viele Aussagen keinen Beleg in Ihrer Anzeige gefunden. Wir zeigen lieber nichts als etwas Falsches.",
};

function CheckFehler(p: { id: string; grund: string | null }) {
  const abruf = p.grund ? ABRUF_TEXT[p.grund] : undefined;
  const g = abruf ? { titel: "Der Abruf hat nicht geklappt", text: abruf } : ((p.grund && CHECK_FEHLER[p.grund]) || KEIN_VERLASS);
  return (
    <>
      <p class="meldung" role="alert">
        <strong>{g.titel}.</strong> {g.text}
      </p>
      <p>
        <a class="knopf" href={`/?aus=${p.id}#pruefen`}>
          {abruf ? "Text und Fotos selbst einfügen" : "Zurück zur Eingabe"}
        </a>
      </p>
      <p class="hilfe">
        {abruf
          ? "Ihr Link steht noch im Formular. Kopieren Sie Titel, Preis und Beschreibung hinein und wählen Sie Ihre Fotos aus."
          : "Ihr Link und Ihr Text stehen noch im Formular. Fotos wählen Sie bitte neu aus."}
      </p>
    </>
  );
}

/** Die Anzeige des Gratis-Checks. Die Seite zeigt sie, und der Abruf des Stands liefert genau dieses Stück. */
export function CheckLauf(p: { id: string; stand: LaufStand; grund: string | null; token: string }) {
  return (
    <LaufAnzeige
      stand={p.stand}
      standPfad={`/v/${p.id}/stand`}
      ziel={`/v/${p.id}`}
      token={p.token}
      abbruch={{
        art: "knopf",
        pfad: `/v/${p.id}/abbrechen`,
        hilfe: "Die Prüfung stoppt, wir löschen, was wir dazu abgerufen haben, und Sie kommen zurück zur Eingabe.",
      }}
      fehlerHilfe={() => <CheckFehler id={p.id} grund={p.grund} />}
    />
  );
}

/** Die Seite des Gratis-Checks, solange er läuft oder wenn er an einem Schritt gescheitert ist. */
export function CheckLaufSeite(p: { id: string; stand: LaufStand; grund: string | null; token: string }) {
  const laeuft = p.stand.status === "laeuft";
  return (
    <Seite titel={laeuft ? "ImmoBoost: Ihre Anzeige wird geprüft" : "ImmoBoost: kein Ergebnis"} warte={ABBRUCH_WARTE} neuLadenOhneSkript={laeuft ? 3 : undefined}>
      <main class="blatt">
        <section class="held">
          {laeuft ? (
            <>
              <span class="hand">Einen Moment noch</span>
              <h1>Ihre Anzeige wird geprüft</h1>
              <p class="vorspann">
                Sie sehen hier jeden Schritt. Die Seite können Sie offen lassen oder später wieder aufrufen: Die Prüfung läuft
                weiter.
              </p>
            </>
          ) : (
            <>
              <p class="ueber">Kein Ergebnis</p>
              <h1>Die Prüfung ist nicht durchgelaufen</h1>
              <p class="vorspann">An der markierten Stelle ging es nicht weiter. Dort steht, was Sie tun können.</p>
            </>
          )}
          <Schaulauf stand={p.stand} />
        </section>
        <section class="karte">
          <CheckLauf {...p} />
        </section>
      </main>
    </Seite>
  );
}

/** Die Anzeige zum Schreiben der neuen Anzeige. Die Seite zeigt sie, und der Abruf des Stands liefert genau dieses Stück. */
export function SchreibLauf(p: { v: VorgangAnsicht; stand: LaufStand; token: string }) {
  const { v } = p;
  return (
    <LaufAnzeige
      stand={p.stand}
      standPfad={`/v/${v.id}/anzeige/stand`}
      // Fertig: die neue Anzeige. Abgebrochen: zurück zum Angebot, dort lässt sich neu schreiben.
      ziel={p.stand.status === "abgebrochen" ? `/v/${v.id}/angebot?abgebrochen=1` : `/v/${v.id}/anzeige`}
      token={p.token}
      abbruch={{
        art: "knopf",
        pfad: `/v/${v.id}/anzeige-abbrechen`,
        hilfe: "Das Schreiben stoppt. Ihre Zahlung bleibt, Sie können die Anzeige jederzeit neu schreiben lassen.",
      }}
      fehlerHilfe={(s) => (
        <>
          <p class="meldung" role="alert">
            {s.fehler === "verworfen" ? (
              <>
                <strong>Wir haben den neuen Text verworfen.</strong> Er enthielt eine Angabe, die in Ihrer Anzeige nicht steht,
                oder der Titel war zu lang. So etwas geben wir nicht heraus.
              </>
            ) : s.fehler === "neustart" ? (
              <>
                <strong>Das Schreiben wurde unterbrochen.</strong> Der Server wurde währenddessen neu gestartet.
              </>
            ) : (
              <>
                <strong>Beim Schreiben der Anzeige ist ein Fehler aufgetreten.</strong> Bitte versuchen Sie es noch einmal.
              </>
            )}
          </p>
          <form method="post" action={`/v/${v.id}/anzeige-erzeugen`} data-wartet>
            <input type="hidden" name="_t" value={p.token} />
            <button type="submit" class="haupt">
              Anzeige noch einmal schreiben
            </button>
            <p class="hilfe mitte">Bezahlt haben Sie nur einmal.</p>
          </form>
        </>
      )}
    />
  );
}

/** Die Seite der neuen Anzeige, solange sie geschrieben wird oder wenn ein Schritt gescheitert ist. */
export function SchreibLaufSeite(p: { v: VorgangAnsicht; stand: LaufStand; token: string }) {
  const { v } = p;
  const laeuft = p.stand.status === "laeuft";
  return (
    <Seite titel="ImmoBoost: Ihre neue Anzeige entsteht" warte={laeuft ? ABBRUCH_WARTE : undefined} neuLadenOhneSkript={laeuft ? 3 : undefined}>
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="anzeige" />
        <section class="held">
          {laeuft ? (
            <>
              <span class="hand">Wir schreiben für Sie</span>
              <h1>Ihre neue Anzeige entsteht</h1>
              <p class="vorspann">
                Sie sehen hier jeden Schritt. Die Seite können Sie offen lassen oder später wieder aufrufen: Die Arbeit läuft
                weiter.
              </p>
            </>
          ) : (
            <>
              <h1>Das Schreiben hat nicht geklappt</h1>
              <p class="vorspann">An der markierten Stelle ging es nicht weiter. Bezahlt haben Sie nur einmal.</p>
            </>
          )}
          <Schaulauf stand={p.stand} />
        </section>
        <section class="karte">
          <p class="hinweisbox">Zahlung erhalten (simuliert): {euro(PREIS_ANZEIGE_EUR)}.</p>
          <SchreibLauf {...p} />
        </section>
        <p class="mitte">
          <a href={`/v/${v.id}/report`}>Zurück zum Report</a>
        </p>
      </main>
    </Seite>
  );
}

/** Die Anzeige des Hausdossier-Laufs. Abbrechen geht nur, solange bei PriceHubble noch nichts angelegt ist (AK29). */
export function DossierLauf(p: { id: string; stand: DossierStand; token: string }) {
  return (
    <LaufAnzeige
      stand={p.stand}
      standPfad={`/v/${p.id}/dossier/stand`}
      ziel={`/v/${p.id}/dossier`}
      token={p.token}
      wartet={p.stand.wartet ? "Das ist Handarbeit. Dafür nennen wir keine Zeit: Sie bekommen eine E-Mail, sobald Ihr Hausdossier fertig ist." : undefined}
      abbruch={
        p.stand.wartet
          ? { art: "keiner" }
          : p.stand.abbrechbar
          ? {
              art: "knopf",
              pfad: `/v/${p.id}/dossier-abbrechen`,
              hilfe: "Die Erstellung stoppt. Ihre Zahlung bleibt, Sie können die Erstellung jederzeit neu starten.",
            }
          : {
              art: "satz",
              text: "Abbrechen geht jetzt nicht mehr: Das Dossier wird bei PriceHubble gerade angelegt. Ein Abbruch ließe dort ein halbes Dossier zurück.",
            }
      }
      fehlerHilfe={() => <p class="lauf-hinweis">Hier übernimmt ein Mensch aus unserem Team. Sie müssen nichts tun.</p>}
    />
  );
}
