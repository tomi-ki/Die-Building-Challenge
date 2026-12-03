import type { BefundInhalt } from "../dossier/befund.js";
import { KILLER_UNTER } from "../domain/hebel.js";
import { preisSaetze } from "../report/report.js";
import { datum, euro, ganz } from "./layout.js";
import { Balkenliste, belegText, BereichKarte, ScoreRing } from "./teile.js";

export const EHRLICH_DOSSIER = "Marktwertschätzung, kein Verkehrswertgutachten";

/** Vor der Freigabe trägt das Dokument einen Vermerk, danach das Datum der Freigabe. */
export type Vermerk = { art: "offen" } | { art: "freigegeben"; am: string };

/** Woher Teil 2 stammt: vom Skript aus PriceHubble, vom Skript aus der nachgebauten Seite oder von Hand exportiert. */
export type AnhangHerkunft = "echt" | "nachbau" | "hand";

export interface HausdossierProps {
  titel: string | null;
  ort: string | null;
  b: BefundInhalt;
  vermerk: Vermerk;
  anhang: { herkunft: AnhangHerkunft; seiten: number };
  /** true = Die Bewertung ist die feste Beispielantwort ohne KI-Schlüssel. */
  attrappe: boolean;
  css: string;
}

const KILLER_TITEL = ["", "Das größte Verkaufshindernis", "Die zwei größten Verkaufshindernisse", "Die drei größten Verkaufshindernisse"];

const seitenText = (n: number): string => `${n} ${n === 1 ? "Seite" : "Seiten"}`;

const ANHANG_TEXT: Record<AnhangHerkunft, (seiten: number) => string> = {
  echt: (n) =>
    `Teil 2 (${seitenText(n)}) ist der Export aus PriceHubble: die Marktwertschätzung mit vergleichbaren Angeboten, erstellt aus den Angaben in Teil 1. Die Annahmen aus Teil 1 sind dort eingeflossen.`,
  hand: (n) =>
    `Teil 2 (${seitenText(n)}) hat unser Team von Hand aus PriceHubble exportiert: die Marktwertschätzung mit vergleichbaren Angeboten. Die Annahmen aus Teil 1 gelten auch dort.`,
  nachbau: (n) =>
    `Demo: Teil 2 (${seitenText(n)}) stammt von einer nachgebauten Formularseite, nicht von PriceHubble. Er ist ein Platzhalter ohne Marktwertschätzung.`,
};

/** Die Grenzen kommen aus dem Report. Im Dossier heißt das Dokument anders. */
const alsDossierText = (s: string): string => s.replace("Dieser Report beruht", "Dieser Befund beruht").replace("Der Report ist keine", "Das Dossier ist keine");

/**
 * Teil 1 des Hausdossiers als eigenständiges Druckdokument: Stile stehen im Dokument, nichts wird
 * nachgeladen, kein Skript. Dahinter hängt der Code das PriceHubble-PDF (src/pdf/zusammen.ts).
 */
export function HausdossierDruck(p: HausdossierProps) {
  const { b } = p;
  const r = b.report;
  const m = r.preis.marktband;
  const gesetzt = b.annahmen.filter((z) => z.herkunft === "annahme");
  const leer = b.annahmen.filter((z) => z.herkunft === "leer");
  return (
    <html lang="de">
      <head>
        <meta charset="utf-8" />
        <title>ImmoBoost-Hausdossier</title>
        <style dangerouslySetInnerHTML={{ __html: p.css }} />
      </head>
      <body>
        <header class="druckkopf">
          <span class="marke">
            Immo<span>Boost</span>
          </span>
          <span>Hausdossier</span>
        </header>

        <section class="deckblatt">
          <p class="ueber">Hausdossier</p>
          <h1>{p.titel ?? "Ihre Immobilie"}</h1>
          {p.ort && <p class="kurzurteil">{p.ort}</p>}
          <p class="ehrlich-gross">{EHRLICH_DOSSIER}.</p>
          {p.vermerk.art === "offen" ? (
            <p class="vermerk vermerk-offen">
              <strong>Entwurf zur Prüfung.</strong> Noch nicht freigegeben, nicht zur Weitergabe.
            </p>
          ) : (
            <p class="vermerk">
              <strong>Geprüft und freigegeben am {datum(p.vermerk.am)}.</strong> Ein Mensch aus unserem Team hat dieses
              Dossier vor dem Versand geprüft.
            </p>
          )}
          {p.attrappe && (
            <p class="banner">
              Demo ohne KI-Schlüssel: Der Befund beruht auf einer festen Beispielantwort für die Beispiel-Anzeige.
            </p>
          )}
          <h2>Inhalt</h2>
          <ol class="inhalt">
            <li>
              <strong>Teil 1: Unser Befund.</strong> Eckdaten, Verkaufshindernisse, alle 8 Bereiche, Marktband,
              Kapitalbindung, Fragen der Kaufinteressenten, Annahmen, Grenzen.
            </li>
            <li>
              <strong>Teil 2: Marktwertschätzung.</strong>{" "}
              {p.anhang.herkunft === "nachbau" ? "In dieser Demo ein Platzhalter" : "Export aus PriceHubble"}, {seitenText(p.anhang.seiten)}.
            </li>
          </ol>
        </section>

        <section class="abschnitt neue-seite">
          <p class="ueber">Teil 1 · Unser Befund</p>
          <section class="score">
            <ScoreRing score={r.score} />
            <div>
              <p class="ueber">Anzeigen-Score</p>
              <p class="kurzurteil">{r.kurzurteil}</p>
              {b.nachher && (
                <p class="klein">
                  Mit der neuen Anzeige („{b.nachher.titel}“): {b.nachher.vorher} → {b.nachher.nachher} von 100 Punkten.
                </p>
              )}
            </div>
          </section>
          <h2>Eckdaten aus Ihrer Anzeige</h2>
          <table class="tabelle">
            <tbody>
              {r.eckdaten.map((z) => (
                <tr>
                  <th scope="row">{z.name}</th>
                  <td class={z.wert ? "" : "fehlt"}>{z.wert ?? "fehlt in der Anzeige"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section class="abschnitt">
          <h2>{KILLER_TITEL[b.verkaufskiller.length] || "Verkaufshindernisse"}</h2>
          {b.verkaufskiller.length === 0 ? (
            <p>Kein Bereich liegt unter {KILLER_UNTER} Punkten. Ihre Anzeige hat kein großes Verkaufshindernis.</p>
          ) : (
            <>
              <p>Diese Punkte kosten Sie am meisten Anfragen. Mit ihnen fangen Sie an.</p>
              <ol class="hebel">
                {b.verkaufskiller.map((x, i) => (
                  <BereichKarte b={x} nummer={i + 1} />
                ))}
              </ol>
            </>
          )}
        </section>

        <section class="abschnitt">
          <h2>Alle 8 Bereiche im Einzelnen</h2>
          <Balkenliste bereiche={r.bereiche} nichtBewertet={r.nichtBewertet} />
          <ul class="hebel hebel-voll">
            {r.bereiche.map((x) => (
              <BereichKarte b={x} ruhig={x.punkte >= KILLER_UNTER} />
            ))}
          </ul>
        </section>

        <section class="abschnitt kompakt">
          <h2>Marktband: Ihr Preis je m² im Vergleich</h2>
          {preisSaetze(r.preis).map((s) => (
            <p>{s}</p>
          ))}
          {m && (
            <>
              <table class="tabelle">
                <tbody>
                  <tr>
                    <th scope="row">Unteres Viertel der Angebote bis</th>
                    <td>{ganz(m.eur_m2_p25)} € je m²</td>
                  </tr>
                  <tr>
                    <th scope="row">Mittlerer Wert</th>
                    <td>{ganz(m.eur_m2_median)} € je m²</td>
                  </tr>
                  <tr>
                    <th scope="row">Oberes Viertel der Angebote ab</th>
                    <td>{ganz(m.eur_m2_p75)} € je m²</td>
                  </tr>
                  {r.preis.eurM2 !== null && (
                    <tr>
                      <th scope="row">Ihre Anzeige</th>
                      <td>
                        <strong>{ganz(r.preis.eurM2)} € je m²</strong>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p class="klein">
                Grundlage: {m.quelle}, Stand {m.stand}. Das sind Angebotspreise, keine Kaufpreise.
              </p>
            </>
          )}
        </section>

        <section class="abschnitt kompakt">
          <h2>Kapitalbindung: was Warten mindestens kostet</h2>
          {b.kapital ? (
            <>
              <p>
                Solange das Haus nicht verkauft ist, liegt der Kaufpreis fest. Gerechnet mit {ganz(b.kapital.prozentPa)} %
                pro Jahr auf Ihren Angebotspreis von {euro(b.kapital.preisEur)} sind das rund{" "}
                <strong>{euro(b.kapital.jahrEur)} im Jahr</strong>, also rund <strong>{euro(b.kapital.monatEur)} je Monat</strong>.
              </p>
              <p class="klein">
                Das ist eine Untergrenze: Laufende Kosten wie Heizung, Versicherung, Grundsteuer und Instandhaltung kommen
                dazu. Der Zinssatz ist eine Rechenannahme, keine Finanzberatung.
              </p>
            </>
          ) : (
            <p>In der Anzeige steht kein Preis. Ohne Preis lässt sich die Kapitalbindung nicht rechnen.</p>
          )}
        </section>

        <section class="abschnitt">
          <h2>Fragen, die Kaufinteressenten stellen werden</h2>
          {r.fragen.length === 0 ? (
            <p>Zu dieser Anzeige gibt es keine Frage, die sich an einer Stelle der Anzeige belegen lässt.</p>
          ) : (
            <ol class="fragen">
              {r.fragen.map((f) => (
                <li>
                  <span class="frage">{f.frage}</span>
                  <span class="anlass">{belegText(f.beleg)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section class="abschnitt">
          <h2>Annahmen in diesem Dossier</h2>
          <p>
            Die Marktwertschätzung braucht mehr Angaben, als in Ihrer Anzeige stehen. Was fehlte, haben wir nicht
            stillschweigend ergänzt: Jede Annahme steht hier mit ihrem Grund. Stimmt eine nicht, ändert sich die
            Schätzung.
          </p>
          {b.hindernisse.length > 0 && (
            <>
              <h3>Von Hand angelegt</h3>
              <ul class="grenzen">
                {b.hindernisse.map((h) => (
                  <li>{h}</li>
                ))}
              </ul>
            </>
          )}
          {gesetzt.length > 0 && (
            <>
              <h3>Das nehmen wir an</h3>
              <ul class="annahmen">
                {gesetzt.map((z) => (
                  <li>
                    <strong>
                      {z.namen.join(", ")}: {z.anzeige}
                    </strong>{" "}
                    <span class="marke-annahme">Annahme</span>
                    <p>{z.grund}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {leer.length > 0 && (
            <>
              <h3>Das lassen wir leer</h3>
              <ul class="annahmen">
                {leer.map((z) => (
                  <li>
                    <strong>{z.namen.join(", ")}</strong>
                    <p>{z.grund}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {gesetzt.length === 0 && leer.length === 0 && <p>Dieses Dossier kommt ohne Annahmen aus.</p>}
        </section>

        <section class="abschnitt kompakt">
          <h2>Grenzen dieses Dossiers</h2>
          <ul class="grenzen">
            <li>{EHRLICH_DOSSIER}. Für Gericht, Bank oder Finanzamt brauchen Sie einen Sachverständigen.</li>
            {r.grenzen.map((g) => (
              <li>{alsDossierText(g)}</li>
            ))}
          </ul>
        </section>

        <section class="abschnitt neue-seite">
          <p class="ueber">Teil 2</p>
          <h1>Marktwertschätzung</h1>
          <p class={p.anhang.herkunft === "nachbau" ? "banner" : "kurzurteil"}>{ANHANG_TEXT[p.anhang.herkunft](p.anhang.seiten)}</p>
          <p class="ehrlich-gross">{EHRLICH_DOSSIER}.</p>
        </section>
      </body>
    </html>
  );
}
