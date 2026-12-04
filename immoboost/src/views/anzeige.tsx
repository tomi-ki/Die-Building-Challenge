import { BEREICHE } from "../domain/bereiche.js";
import { MAX_TITEL } from "../domain/neue-anzeige.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import type { NeueAnzeigeDokument } from "../vorgang/kauf.js";
import { PREIS_ANZEIGE_EUR } from "../vorgang/kontakt.js";
import { euro, Seite } from "./layout.js";
import { DemoBanner, MitLuecken, Punkte, ScoreRing, Stufen, Zoom } from "./teile.js";

// Der Klick antwortet sofort: Die nächste Seite zeigt die Schritte des Schreibens (ADR 0009).
const SCHREIBT = { text: "Einen Moment bitte …", dauer: "Gleich sehen Sie, wie Ihre Anzeige entsteht." };

export function Angebot(p: { v: VorgangAnsicht; token: string; bezahlt: boolean; fehler: boolean; abgebrochen?: boolean }) {
  const { v } = p;
  return (
    <Seite titel="ImmoBoost: Ihre ganze Anzeige neu" warte={SCHREIBT}>
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="anzeige" />
        <section class="held">
          <span class="hand">Unser Angebot</span>
          <h1>Ihre ganze Anzeige neu für {euro(PREIS_ANZEIGE_EUR)}</h1>
          <p class="vorspann">
            Ihre Anzeige steht bei {v.bewertung!.score} von 100 Punkten. Wir schreiben sie neu, mit dem, was in Ihrer
            Anzeige steht. Nichts wird dazuerfunden.
          </p>
        </section>

        <section class="karte">
          <h2 class="ohne-abstand">Das bekommen Sie</h2>
          <ul class="haken-liste">
            <li>Neuer Titel mit Ort, Wohnfläche und Ihren stärksten Merkmalen</li>
            <li>Beschreibung in Absätzen, fertig zum Kopieren</li>
            <li>Ihre Bilder in der Reihenfolge, die Käufern am meisten hilft</li>
            <li>Liste der Fotos und Angaben, die noch fehlen</li>
            <li>Hinweis auf die Pflichtangaben aus dem Energieausweis</li>
            <li>Ihr Score vorher und nachher</li>
          </ul>
          {p.fehler && (
            <p class="meldung" role="alert">
              Beim Schreiben der Anzeige ist ein Fehler aufgetreten. Bitte versuchen Sie es noch einmal. Bezahlt haben
              Sie nur einmal.
            </p>
          )}
          {p.bezahlt ? (
            <form method="post" action={`/v/${v.id}/anzeige-erzeugen`} data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              {p.abgebrochen && (
                <p class="hinweisbox" role="status">
                  Sie haben das Schreiben abgebrochen. Der angefangene Text ist verworfen.
                </p>
              )}
              <p class="hinweisbox">Zahlung erhalten (simuliert). Ihre Anzeige ist noch nicht fertig.</p>
              <button type="submit" class="haupt">
                Anzeige jetzt schreiben
              </button>
            </form>
          ) : (
            <form method="post" action={`/v/${v.id}/anzeige-kaufen`} data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              <button type="submit" class="haupt">
                Für {euro(PREIS_ANZEIGE_EUR)} kaufen
              </button>
              <p class="hilfe mitte">Demo: Der Knopf simuliert die Zahlung. Es wird kein Geld abgebucht.</p>
            </form>
          )}
        </section>

        <p class="ehrlich">Wir versprechen eine bessere Anzeige, keine Verkaufsgarantie.</p>
        <p class="mitte">
          <a href={`/v/${v.id}/report`}>Zurück zum Report</a>
        </p>
      </main>
    </Seite>
  );
}

const PFLICHTANGABEN = [
  "Art des Energieausweises: Bedarfsausweis oder Verbrauchsausweis",
  "Endenergiebedarf oder Endenergieverbrauch des Gebäudes",
  "wesentliche Energieträger der Heizung",
  "Baujahr laut Energieausweis (bei Wohngebäuden)",
  "Energieeffizienzklasse (bei Wohngebäuden)",
];

export function NeueAnzeigeSeite(p: { v: VorgangAnsicht; dok: NeueAnzeigeDokument; exposePreisEur: number }) {
  const { v, dok } = p;
  const a = dok.anzeige;
  const bw = v.bewertung!;
  const vorher = new Map(bw.bereiche.map((b) => [b.bereich, b.punkte]));
  const nachher = dok.nachher ? new Map(dok.nachher.bereiche.map((b) => [b.bereich, b.punkte])) : null;
  const motive = new Map(bw.bilder.map((b) => [b.nummer, b.motiv]));
  const beschreibung = a.absaetze.map((x) => `${x.ueberschrift}\n${x.text}`).join("\n\n");

  return (
    <Seite titel="ImmoBoost: Ihre neue Anzeige">
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="anzeige" />
        <DemoBanner attrappe={dok.schreiber === "attrappe"} beispiel={v.quelle === "demo"} was="Diese neue Anzeige" statt="nicht von der KI geschrieben" />

        <section class="karte vergleich">
          <span class="hand">Ihre neue Anzeige</span>
          {dok.nachher ? (
            <>
              <div class="vn">
                <ScoreRing score={bw.score} klein unter="vorher" />
                <span class="pfeil" aria-hidden="true">
                  →
                </span>
                <ScoreRing score={dok.nachher.score} klein unter="nachher" />
              </div>
              <p class="kurzurteil">
                Vorher {bw.score}, nachher {dok.nachher.score} von 100 Punkten.
              </p>
              <p class="klein">
                Der Nachher-Score gilt für den neuen Text mit Ihren bisherigen Fotos. Lücken im Text und fehlende Fotos
                zählen noch als fehlend. Füllen Sie sie, steigt der Score weiter.
              </p>
            </>
          ) : (
            <p>
              Ihre Anzeige ist neu geschrieben. Den Score danach konnten wir nicht verlässlich berechnen, deshalb zeigen
              wir keinen.
            </p>
          )}
        </section>

        <section>
          <h2>Neuer Titel</h2>
          <div class="karte kopierbar">
            <p class="neu-titel">{a.titel}</p>
            <p class="klein">
              {a.titel.length} von {MAX_TITEL} Zeichen
            </p>
            <button type="button" class="leise" data-kopiere={a.titel}>
              Titel kopieren
            </button>
          </div>
        </section>

        <section>
          <h2>Neue Beschreibung</h2>
          <div class="karte kopierbar">
            {a.absaetze.map((x) => (
              <>
                <h3>{x.ueberschrift}</h3>
                <p>
                  <MitLuecken text={x.text} />
                </p>
              </>
            ))}
            <button type="button" class="leise" data-kopiere={beschreibung}>
              Beschreibung kopieren
            </button>
          </div>
        </section>

        {a.offene_angaben.length > 0 && (
          <section>
            <h2>Das müssen Sie noch ergänzen</h2>
            <p>
              Diese Angaben stehen nicht in Ihrer Anzeige. Wir erfinden sie nicht. Im Text sind die Stellen{" "}
              <mark class="luecke">[markiert]</mark>.
            </p>
            <ul class="haken-liste offen">
              {a.offene_angaben.map((x) => (
                <li>{x}</li>
              ))}
            </ul>
          </section>
        )}

        {a.bildreihenfolge.length > 0 && (
          <section>
            <h2>Ihre Bilder in neuer Reihenfolge</h2>
            <ol class="bildfolge">
              {a.bildreihenfolge.map((b, i) => (
                <li>
                  <Zoom src={`/v/${v.id}/bild/${b.nummer}`} titel={`Platz ${i + 1}, bisher Bild ${b.nummer}`} gruppe="folge">
                    <img src={`/v/${v.id}/bild/${b.nummer}`} alt={`Bild ${b.nummer}`} loading="lazy" width="160" height="120" />
                  </Zoom>
                  <div>
                    <strong>Platz {i + 1}</strong>
                    <span class="klein">
                      {" "}
                      bisher Bild {b.nummer}
                      {motive.get(b.nummer) ? ` · ${motive.get(b.nummer)}` : ""}
                    </span>
                    {b.grund && <p>{b.grund}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {a.fehlende_motive.length > 0 && (
          <section>
            <h2>Diese Fotos fehlen</h2>
            <ul class="marken">
              {a.fehlende_motive.map((x) => (
                <li>{x}</li>
              ))}
            </ul>
          </section>
        )}

        <section class="karte pflicht">
          <h2 class="ohne-abstand">Pflichtangaben aus dem Energieausweis</h2>
          <p>
            Liegt für Ihr Haus ein Energieausweis vor, müssen in einer Immobilien-Anzeige diese Angaben stehen (§ 87
            Gebäudeenergiegesetz):
          </p>
          <ul>
            {PFLICHTANGABEN.map((x) => (
              <li>{x}</li>
            ))}
          </ul>
          <p class="klein">
            Das ist ein Hinweis und keine Rechtsberatung. Fehlen die Angaben, droht ein Bußgeld. Im Zweifel fragen Sie
            einen Energieberater oder eine Rechtsberatung.
          </p>
        </section>

        {nachher && (
          <section>
            <h2>Vorher und nachher je Bereich</h2>
            <table class="tabelle vergleichstabelle">
              <thead>
                <tr>
                  <th scope="col">Bereich</th>
                  <th scope="col">vorher</th>
                  <th scope="col">nachher</th>
                </tr>
              </thead>
              <tbody>
                {BEREICHE.map((b) => {
                  const alt = vorher.get(b.key);
                  const neu = nachher.get(b.key);
                  return (
                    <tr>
                      <th scope="row">
                        {b.name}
                        {b.key === "bildwelt" && <span class="klein"> (gleiche Fotos)</span>}
                      </th>
                      <td>{alt !== undefined ? <Punkte punkte={alt} /> : <span class="zu">nicht bewertet</span>}</td>
                      <td>{neu !== undefined ? <Punkte punkte={neu} /> : <span class="zu">nicht bewertet</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        <section class="karte angebot">
          <span class="hand">Der nächste Schritt</span>
          <h2>So könnte Ihr Exposé aussehen</h2>
          <p>
            Ein Exposé zeigt Ihr Haus auf mehreren Seiten: Eckdaten, Räume, Modernisierungen, Energie, Lage und
            Unterlagen. Sehen Sie sich ein Muster an.
          </p>
          <a class="knopf breit" href={`/v/${v.id}/expose`}>
            {p.exposePreisEur > 0 ? `Musterexposé für ${euro(p.exposePreisEur)}` : "Musterexposé ansehen (gratis)"}
          </a>
        </section>

        <p class="mitte">
          <a href={`/v/${v.id}/report`}>Zurück zum Report</a>
        </p>
      </main>
    </Seite>
  );
}
