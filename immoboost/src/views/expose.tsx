import type { VorgangAnsicht } from "../vorgang/dienst.js";
import { MAKLER_ZEILE } from "./hausdossier.js";
import { euro, Seite } from "./layout.js";

export interface MusterAbschnitt {
  titel: string;
  text?: string[];
  liste?: string[];
  tabelle?: [string, string][];
  bild?: { datei: string; unter: string };
  /** Feld für etwas, das im Muster fehlt, zum Beispiel der Grundriss. Kein Bild, nur ein Rahmen mit Text. */
  platzhalter?: string;
}

/** Inhalt des festen Musterexposés aus demo/musterexpose.json. */
export interface MusterExposeInhalt {
  titel: string;
  unterzeile: string;
  preis: string;
  titelbild: string;
  leiste: [string, string][];
  abschnitte: MusterAbschnitt[];
  bilder: { datei: string; unter: string }[];
}

/** Alle Bilddateien, die das Muster zeigt. Nur diese liefert der Server aus. */
export function musterBilder(m: MusterExposeInhalt): string[] {
  const aus = m.abschnitte.flatMap((a) => (a.bild ? [a.bild.datei] : []));
  return [m.titelbild, ...aus, ...m.bilder.map((b) => b.datei)];
}

function Bild(p: { datei: string; unter: string }) {
  return (
    <figure class="ex-bild">
      <img src={`/muster/bild/${p.datei}`} alt={p.unter} loading="lazy" width="640" height="480" />
      <figcaption>{p.unter}</figcaption>
    </figure>
  );
}

export function MusterExpose(p: {
  v: VorgangAnsicht;
  m: MusterExposeInhalt;
  frei: boolean;
  preisEur: number;
  token: string;
  zurueck: string;
  /** Das Hausdossier gibt es erst nach der neuen Anzeige. */
  dossierFrei: boolean;
}) {
  const { m } = p;
  return (
    <Seite titel="ImmoBoost: Musterexposé">
      <main class="blatt">
        <section class="held">
          <span class="hand">Ein Muster</span>
          <h1>So könnte Ihr Exposé aussehen</h1>
          <p class="banner banner-leise" role="note">
            Festes Muster: Dieses Haus gibt es nicht. Alle Angaben sind erfunden, die Fotos sind Beispielbilder (
            <a href="/bildnachweise">Bildnachweise</a>).
          </p>
        </section>

        <article class="karte expose">
          <header class="ex-kopf">
            <img src={`/muster/bild/${m.titelbild}`} alt="Titelbild des Musterexposés" width="640" height="480" />
            <div>
              <p class="ueber">Exposé</p>
              <h2 class="ohne-abstand">{m.titel}</h2>
              <p>{m.unterzeile}</p>
              <p class="ex-preis">{m.preis}</p>
            </div>
          </header>
          <dl class="ex-leiste">
            {m.leiste.map(([name, wert]) => (
              <div>
                <dt>{name}</dt>
                <dd>{wert}</dd>
              </div>
            ))}
          </dl>

          {p.frei ? (
            <>
              {m.abschnitte.map((a) => (
                <section class="ex-abschnitt">
                  <h3>{a.titel}</h3>
                  {a.text?.map((t) => <p>{t}</p>)}
                  {a.liste && (
                    <ul>
                      {a.liste.map((x) => (
                        <li>{x}</li>
                      ))}
                    </ul>
                  )}
                  {a.tabelle && (
                    <table class="tabelle">
                      <tbody>
                        {a.tabelle.map(([name, wert]) => (
                          <tr>
                            <th scope="row">{name}</th>
                            <td>{wert}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {a.bild && <Bild datei={a.bild.datei} unter={a.bild.unter} />}
                  {a.platzhalter && <p class="ex-platz">{a.platzhalter}</p>}
                </section>
              ))}
              <section class="ex-abschnitt">
                <h3>Bilder</h3>
                <div class="ex-bilder">
                  {m.bilder.map((b) => (
                    <Bild datei={b.datei} unter={b.unter} />
                  ))}
                </div>
              </section>
            </>
          ) : (
            <form class="ex-sperre" method="post" action={`/v/${p.v.id}/expose-kaufen`}>
              <input type="hidden" name="_t" value={p.token} />
              <p>
                Das ganze Muster zeigt Raumaufteilung, Modernisierungen, Energieausweis, Lage, Unterlagen und
                Besichtigung.
              </p>
              <button type="submit" class="haupt">
                Musterexposé für {euro(p.preisEur)} freischalten
              </button>
              <p class="hilfe mitte">Demo: Der Knopf simuliert die Zahlung. Es wird kein Geld abgebucht.</p>
            </form>
          )}
        </article>

        <section class="karte angebot">
          <span class="hand">Der nächste Schritt</span>
          <h2>Ihr eigenes Hausdossier</h2>
          <p>
            {MAKLER_ZEILE}, für Ihr Haus: Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan, unser ganzer Befund
            und eine Marktwertschätzung. Alle Annahmen sind offen ausgewiesen. Ein Mensch prüft es, bevor es zu Ihnen geht.
          </p>
          {p.dossierFrei ? (
            <a class="knopf breit" href={`/v/${p.v.id}/dossier-angebot`}>
              Hausdossier für {euro(300)} ansehen
            </a>
          ) : (
            <p class="hilfe">
              Das Hausdossier baut auf Ihrer neuen Anzeige auf. <a href={`/v/${p.v.id}/angebot`}>Zuerst die neue Anzeige</a>
            </p>
          )}
        </section>

        <p class="mitte">
          <a href={p.zurueck}>Zurück</a>
        </p>
      </main>
    </Seite>
  );
}
