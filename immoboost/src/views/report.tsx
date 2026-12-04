import { istMindestens } from "../domain/zustand.js";
import { preisSaetze, type ReportInhalt } from "../report/report.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import { PREIS_ANZEIGE_EUR } from "../vorgang/kontakt.js";
import type { WeitergabeAnsicht } from "../vorgang/weitergabe.js";
import { LOGO_DATEN } from "../pdf/druck-css.js";
import { datum, euro, Seite } from "./layout.js";
import { WeitergabeKarte } from "./makler.js";
import { Balkenliste, belegText, BereichKarte, DemoBanner, ScoreRing, Stufen } from "./teile.js";

/** Der Inhalt des Reports. Dieselben Bausteine für die Webseite und für das PDF. */
function ReportKoerper(p: { r: ReportInhalt; bildBasis?: string }) {
  const { r } = p;
  const m = r.preis.marktband;
  return (
    <>
      <section class="abschnitt">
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
        <h2>Alle 8 Bereiche auf einen Blick</h2>
        <Balkenliste bereiche={r.bereiche} nichtBewertet={r.nichtBewertet} />
      </section>

      <section class="abschnitt">
        <h2>Was Ihre Anzeige gut macht</h2>
        {r.nurRelativStark && (
          <p class="klein">Kein Bereich erreicht 7 Punkte. Am stärksten ist Ihre Anzeige hier:</p>
        )}
        <ul class="hebel">
          {r.staerken.map((b) => (
            <BereichKarte b={b} ruhig bildBasis={p.bildBasis} />
          ))}
        </ul>
      </section>

      <section class="abschnitt">
        <h2>Was fehlt</h2>
        {r.luecken.length === 0 ? (
          <p>In keinem Bereich fehlen wichtige Angaben.</p>
        ) : (
          <ol class="hebel">
            {r.luecken.map((b, i) => (
              <BereichKarte b={b} nummer={i + 1} bildBasis={p.bildBasis} />
            ))}
          </ol>
        )}
      </section>

      <section class="abschnitt kompakt">
        <h2>Ihr Preis im Vergleich</h2>
        {preisSaetze(r.preis).map((s) => (
          <p>{s}</p>
        ))}
        {m && (
          <p class="klein">
            Grundlage: {m.quelle}, Stand {m.stand}. Das sind Angebotspreise, keine Kaufpreise.
          </p>
        )}
      </section>

      <section class="abschnitt">
        <h2>Fragen, die Kaufinteressenten stellen werden</h2>
        {r.fragen.length === 0 ? (
          <p>Zu dieser Anzeige gibt es keine Frage, die sich an einer Stelle der Anzeige belegen lässt.</p>
        ) : (
          <>
            <p>Halten Sie auf diese Fragen eine Antwort bereit, am besten schon in der Anzeige.</p>
            <ol class="fragen">
              {r.fragen.map((f) => (
                <li>
                  <span class="frage">{f.frage}</span>
                  <span class="anlass">{belegText(f.beleg)}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section class="abschnitt kompakt">
        <h2>Grenzen dieser Prüfung</h2>
        <ul class="grenzen">
          {r.grenzen.map((g) => (
            <li>{g}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

export function ReportSeite(p: {
  v: VorgangAnsicht;
  r: ReportInhalt;
  token: string;
  /** null = Kein Makler hat ImmoBoost empfohlen. Dann gibt es keine Frage nach der Weitergabe. */
  weitergabe: WeitergabeAnsicht | null;
  meldung?: string;
}) {
  const { v, r } = p;
  const bw = v.bewertung!;
  const hatAnzeige = istMindestens(v.zustand, "anzeige_fertig");
  return (
    <Seite titel={`Ihr ImmoBoost-Report: ${r.score} von 100`}>
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="report" />
        <DemoBanner attrappe={bw.pruefer === "attrappe"} beispiel={v.quelle === "demo"} was="Dieser Report" />

        <section class="score karte">
          <ScoreRing score={r.score} />
          <div>
            <p class="ueber">Ihr Report vom {datum(bw.erstelltAm)}</p>
            <h1>{v.eckdaten?.titel ?? "Ihre Anzeige"}</h1>
            <p class="kurzurteil">{r.kurzurteil}</p>
            <p>
              <a class="knopf leise" href={`/v/${v.id}/report.pdf`}>
                Report als PDF
              </a>
            </p>
          </div>
        </section>

        <ReportKoerper r={r} bildBasis={`/v/${v.id}/bild/`} />

        <section class="karte angebot">
          <span class="hand">Der nächste Schritt</span>
          {hatAnzeige ? (
            <>
              <h2>Ihre neue Anzeige liegt bereit</h2>
              <a class="knopf breit" href={`/v/${v.id}/anzeige`}>
                Neue Anzeige öffnen
              </a>
            </>
          ) : (
            <>
              <h2>Ihre ganze Anzeige neu für {euro(PREIS_ANZEIGE_EUR)}</h2>
              <p>
                Wir schreiben Titel und Beschreibung neu, ordnen Ihre Bilder und zeigen, welche Fotos und Angaben noch
                fehlen. Sie sehen Ihren Score vorher und nachher.
              </p>
              <a class="knopf breit" href={`/v/${v.id}/angebot`}>
                Angebot ansehen
              </a>
            </>
          )}
        </section>

        {p.weitergabe && <WeitergabeKarte id={v.id} w={p.weitergabe} token={p.token} zurueck="report" meldung={p.meldung} />}

        <p class="mitte">
          <a href={`/v/${v.id}`}>Zurück zum Ergebnis</a>
        </p>
      </main>
    </Seite>
  );
}

/** Der Report als eigenständige Seite für das PDF: Stile stehen im Dokument, nichts wird nachgeladen. */
export function ReportDruck(p: { v: VorgangAnsicht; r: ReportInhalt; css: string }) {
  const { v, r } = p;
  const bw = v.bewertung!;
  return (
    <html lang="de">
      <head>
        <meta charset="utf-8" />
        <title>ImmoBoost-Report</title>
        <style dangerouslySetInnerHTML={{ __html: p.css }} />
      </head>
      <body>
        <header class="druckkopf">
          <img class="marke-logo" src={LOGO_DATEN} alt="ImmoBoost" />
          <span>Report vom {datum(bw.erstelltAm)}</span>
        </header>
        {bw.pruefer === "attrappe" && (
          <p class="banner">
            Demo ohne KI-Schlüssel: Dieser Report beruht auf einer festen Beispielantwort für die Beispiel-Anzeige.
          </p>
        )}
        <section class="score">
          <ScoreRing score={r.score} />
          <div>
            <p class="ueber">Ihr Anzeigen-Score</p>
            <h1>{v.eckdaten?.titel ?? "Ihre Anzeige"}</h1>
            <p class="kurzurteil">{r.kurzurteil}</p>
          </div>
        </section>
        <ReportKoerper r={r} />
      </body>
    </html>
  );
}
