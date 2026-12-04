import { bereichName, type BereichKey } from "../domain/bereiche.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import { MAKLER_ZEILE } from "./hausdossier.js";
import { euro, Seite } from "./layout.js";
import { BEREICH_SYMBOL, Symbol, type SymbolName } from "./symbole.js";
import { Zoom } from "./teile.js";

interface Bild {
  datei: string;
  unter: string;
}

interface Pruefpunkt {
  bereich: BereichKey;
  text: string;
}

/**
 * Inhalt des festen Musterexposés aus demo/musterexpose.json. Das Muster ist so gebaut, dass es jeden der
 * 8 Prüfbereiche des Checks sichtbar erfüllt. Die Randnotizen (pruefpunkte) sagen je Abschnitt, warum.
 */
export interface MusterExposeInhalt {
  titel: string;
  unterzeile: string;
  preis: string;
  preisZusatz: string;
  titelbild: string;
  titelbildUnter: string;
  leiste: { symbol: SymbolName; name: string; wert: string }[];
  galerie: Bild[];
  haus: { text: string[]; staerken: { symbol: SymbolName; text: string }[]; nicht: string };
  modernisierungen: { jahr: string; symbol: SymbolName; was: string; zusatz: string }[];
  etagen: { name: string; flaeche: string; plan: string; ansicht: string; raeume: string[] }[];
  aussen: string;
  /** Je Raum zwei Bilder vom selben Standpunkt: das Foto (leicht aufgehellt) und der Einrichtungsvorschlag. */
  paare: { raum: string; ist: string; soll: string; text: string }[];
  energie: { klasse: string; tabelle: [string, string][] };
  lage: { text: string; wege: { symbol: SymbolName; ziel: string; weg: string }[] };
  unterlagen: string[];
  besichtigung: { text: string; kontakt: string };
  pruefpunkte: Record<BereichKey, Pruefpunkt>;
}

/** Alle Bilddateien, die das Muster zeigt. Nur diese liefert der Server aus. */
export function musterBilder(m: MusterExposeInhalt): string[] {
  return [
    m.titelbild,
    ...m.galerie.map((b) => b.datei),
    ...m.etagen.flatMap((e) => [e.plan, e.ansicht]),
    ...m.paare.flatMap((p) => [p.ist, p.soll]),
  ];
}

const pfad = (datei: string): string => `/muster/bild/${datei}`;
const KLASSEN = ["A+", "A", "B", "C", "D", "E", "F", "G", "H"];
export const VERMERK_IST = "Foto, nur aufgehellt";
export const VERMERK_SOLL = "Einrichtungsvorschlag, mit KI erstellt";

/** Randnotiz: Welchen Prüfbereich erfüllt dieser Abschnitt, und wodurch? */
function Punkt(p: { p: Pruefpunkt }) {
  return (
    <p class="ex-punkt">
      <span class="ex-punkt-sym">
        <Symbol name={BEREICH_SYMBOL[p.p.bereich]} />
      </span>
      <span>
        <strong>Darum punktet das bei „{bereichName(p.p.bereich)}“:</strong> {p.p.text}
      </span>
    </p>
  );
}

function Vergleich(p: { raum: string; ist: string; soll: string; text: string }) {
  return (
    <figure class="vergleich-bild" data-vergleich>
      <div class="vg-flaeche">
        <div class="vg-ist">
          <img src={pfad(p.ist)} alt={`${p.raum}, wie es heute ist: leer geräumt`} loading="lazy" width="1600" height="1073" />
        </div>
        <div class="vg-soll">
          <img src={pfad(p.soll)} alt={`${p.raum} mit Einrichtungsvorschlag`} loading="lazy" width="1600" height="1073" />
        </div>
        <span class="vg-schild vg-schild-ist">Ist</span>
        <span class="vg-schild vg-schild-soll">Soll</span>
        <input class="vg-regler" type="range" min="0" max="100" value="50" aria-label={`${p.raum}: Schieber zwischen Foto und Einrichtungsvorschlag`} />
        <span class="vg-griff" aria-hidden="true"></span>
      </div>
      <figcaption>
        <strong>{p.raum}.</strong> {p.text}
      </figcaption>
    </figure>
  );
}

export function MusterExpose(p: {
  /** Fehlt der Vorgang, ist es die öffentliche Seite von der Startseite: ganz zu sehen, ohne Kauf, ohne Weg in einen Vorgang. */
  v?: VorgangAnsicht;
  m: MusterExposeInhalt;
  frei: boolean;
  preisEur: number;
  token: string;
  zurueck: string;
  /** Das Hausdossier gibt es erst nach der neuen Anzeige. */
  dossierFrei: boolean;
}) {
  const { m } = p;
  const pp = m.pruefpunkte;
  const [gross, ...klein] = m.galerie;
  const mosaik = klein.slice(0, 4);
  const rest = klein.slice(4);
  const stufe = KLASSEN.indexOf(m.energie.klasse);
  return (
    <Seite titel="ImmoBoost: Musterexposé">
      <main class="blatt blatt-breit">
        <section class="held">
          <span class="hand">Ein Muster</span>
          <h1>So könnte Ihr Exposé aussehen</h1>
          <p class="vorspann">
            Ein Exposé, das alle 8 Bereiche unseres Checks erfüllt. An jedem Abschnitt steht, warum er Punkte bringt.
          </p>
          <p class="banner banner-leise" role="note">
            Festes Muster: Dieses Haus gibt es nicht. Alle Angaben sind erfunden, alle Bilder sind Beispielbilder aus
            einem Bildgenerator (<a href="/bildnachweise">Bildnachweise</a>).
          </p>
        </section>

        <article class="expose">
          <header class="ex-buehne">
            <img src={pfad(m.titelbild)} alt={`Titelbild des Musterexposés: ${m.titelbildUnter}`} width="2000" height="1342" />
            <div class="ex-buehne-text">
              <p class="ex-marke">Exposé</p>
              <h2>{m.titel}</h2>
              <p class="ex-unterzeile">{m.unterzeile}</p>
            </div>
            <div class="ex-preisfeld">
              <p class="ex-preis">{m.preis}</p>
              <p class="ex-preis-zusatz">{m.preisZusatz}</p>
            </div>
          </header>

          <dl class="ex-leiste">
            {m.leiste.map((x) => (
              <div>
                <span class="ex-leiste-sym">
                  <Symbol name={x.symbol} />
                </span>
                <dt>{x.name}</dt>
                <dd>{x.wert}</dd>
              </div>
            ))}
          </dl>

          {p.frei || !p.v ? (
            <>
              <section class="ex-teil">
                <Punkt p={pp.titel} />
                <div class="ex-mosaik">
                  {gross && (
                    <Zoom src={pfad(gross.datei)} titel={gross.unter} gruppe="galerie" klasse="ex-mosaik-gross">
                      <img src={pfad(gross.datei)} alt={gross.unter} width="1600" height="1073" />
                    </Zoom>
                  )}
                  {mosaik.map((b, i) => (
                    <Zoom src={pfad(b.datei)} titel={b.unter} gruppe="galerie">
                      <img src={pfad(b.datei)} alt={b.unter} loading="lazy" width="1600" height="1073" />
                      {i === mosaik.length - 1 && rest.length > 0 && <span class="ex-mehr">+ {rest.length} weitere Fotos</span>}
                    </Zoom>
                  ))}
                </div>
                <ul class="ex-rest" aria-label="Weitere Fotos">
                  {rest.map((b) => (
                    <li>
                      <Zoom src={pfad(b.datei)} titel={b.unter} gruppe="galerie">
                        <img src={pfad(b.datei)} alt={b.unter} loading="lazy" width="160" height="107" />
                      </Zoom>
                    </li>
                  ))}
                </ul>
                <Punkt p={pp.bildwelt} />
              </section>

              <section class="ex-teil ex-zwei">
                <div>
                  <h3>Das Haus</h3>
                  {m.haus.text.map((t) => (
                    <p>{t}</p>
                  ))}
                  <p class="klein">{m.haus.nicht}</p>
                  <Punkt p={pp.story} />
                </div>
                <ul class="ex-staerken">
                  {m.haus.staerken.map((s) => (
                    <li>
                      <span class="ex-staerke-sym">
                        <Symbol name={s.symbol} gross />
                      </span>
                      {s.text}
                    </li>
                  ))}
                </ul>
              </section>

              <section class="ex-teil">
                <h3>Modernisierungen</h3>
                <ol class="ex-zeit">
                  {m.modernisierungen.map((x) => (
                    <li>
                      <span class="ex-zeit-sym">
                        <Symbol name={x.symbol} />
                      </span>
                      <strong class="ex-jahr">{x.jahr}</strong>
                      <span class="ex-zeit-was">{x.was}</span>
                      <span class="klein">{x.zusatz}</span>
                    </li>
                  ))}
                </ol>
                <Punkt p={pp.hard_facts} />
              </section>

              <section class="ex-teil">
                <h3>Raumaufteilung und Grundriss</h3>
                <div class="ex-etagen">
                  {m.etagen.map((e) => (
                    <div class="ex-etage">
                      <div class="ex-etage-kopf">
                        <strong>{e.name}</strong>
                        <span>{e.flaeche}</span>
                      </div>
                      <div class="ex-plaene">
                        <Zoom src={pfad(e.plan)} titel={`Grundriss ${e.name}, ${e.flaeche}`} gruppe="grundriss">
                          <img src={pfad(e.plan)} alt={`Grundriss ${e.name} mit Raumnamen und Flächen`} loading="lazy" width="713" height="700" />
                        </Zoom>
                        <Zoom src={pfad(e.ansicht)} titel={`${e.name}, möblierte Ansicht (Einrichtungsvorschlag, mit KI erstellt)`} gruppe="grundriss">
                          <img src={pfad(e.ansicht)} alt={`${e.name} von oben mit Einrichtungsvorschlag`} loading="lazy" width="1400" height="1400" />
                        </Zoom>
                      </div>
                      <ul class="chips">
                        {e.raeume.map((r) => (
                          <li>{r}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <p class="klein ex-aussen">{m.aussen}</p>
              </section>

              <section class="ex-teil ex-istsoll">
                <span class="hand">Ist und Soll</span>
                <h3>So ist es heute. So könnte es wirken.</h3>
                <p>
                  Links das Foto des leeren Raums, nur aufgehellt. Rechts derselbe Raum vom selben Standpunkt mit einem
                  Einrichtungsvorschlag. Ziehen Sie den Schieber.
                </p>
                <div class="ex-paare">
                  {m.paare.map((x) => (
                    <Vergleich {...x} />
                  ))}
                </div>
                <p class="klein">
                  „Ist“: {VERMERK_IST}, nichts im Bild ist verändert. „Soll“: {VERMERK_SOLL}. Möbel und Dekoration gehören
                  nicht zum Haus.
                </p>
              </section>

              <section class="ex-teil ex-zwei">
                <div>
                  <h3>Energieausweis</h3>
                  <ol class="ex-skala" aria-label={`Energieeffizienzklasse ${m.energie.klasse} auf der Skala von A+ bis H`}>
                    {KLASSEN.map((k, i) => (
                      <li class={`ek-${i}${i === stufe ? " hier" : ""}`} aria-current={i === stufe ? "true" : undefined}>
                        {k}
                      </li>
                    ))}
                  </ol>
                  <table class="tabelle">
                    <tbody>
                      {m.energie.tabelle.map(([name, wert]) => (
                        <tr>
                          <th scope="row">{name}</th>
                          <td>{wert}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Punkt p={pp.vertrauen} />
                </div>
                <div>
                  <h3>Lage</h3>
                  <p>{m.lage.text}</p>
                  <ul class="ex-wege">
                    {m.lage.wege.map((w) => (
                      <li>
                        <span class="ex-staerke-sym">
                          <Symbol name={w.symbol} />
                        </span>
                        <span>
                          <strong>{w.ziel}</strong>
                          <br />
                          {w.weg}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Punkt p={pp.preis} />
                </div>
              </section>

              <section class="ex-teil ex-zwei">
                <div>
                  <h3>Unterlagen auf Anfrage</h3>
                  <ul class="haken-liste">
                    {m.unterlagen.map((u) => (
                      <li>{u}</li>
                    ))}
                  </ul>
                  <Punkt p={pp.unterlagen} />
                </div>
                <div class="ex-termin">
                  <span class="ex-staerke-sym">
                    <Symbol name="kalender" gross />
                  </span>
                  <h3>Besichtigung</h3>
                  <p>{m.besichtigung.text}</p>
                  <p class="klein">{m.besichtigung.kontakt}</p>
                  <Punkt p={pp.kanal} />
                </div>
              </section>
            </>
          ) : (
            <form class="ex-sperre" method="post" action={`/v/${p.v.id}/expose-kaufen`}>
              <input type="hidden" name="_t" value={p.token} />
              <div class="ex-mosaik ex-mosaik-vorschau" aria-hidden="true">
                {[gross, ...mosaik].map((b) => b && <img src={pfad(b.datei)} alt="" loading="lazy" width="1600" height="1073" />)}
              </div>
              <p>
                Das ganze Muster zeigt {m.galerie.length + 1} Fotos, beide Grundrisse, Räume mit Einrichtungsvorschlag,
                Modernisierungen, Energieausweis, Lage, Unterlagen und Besichtigung.
              </p>
              <button type="submit" class="haupt">
                Musterexposé für {euro(p.preisEur)} freischalten
              </button>
              <p class="hilfe mitte">Demo: Der Knopf simuliert die Zahlung. Es wird kein Geld abgebucht.</p>
            </form>
          )}
        </article>

        {!p.v && (
          <section class="karte angebot">
            <span class="hand">Der erste Schritt</span>
            <h2>Wie weit ist Ihre Anzeige davon entfernt?</h2>
            <p>
              Der Check zeigt es in etwa einer Minute: Ihre Punktzahl von 0 bis 100 und die Stellen, an denen Sie am
              meisten gewinnen. Sofort, ohne Anmeldung, ohne E-Mail.
            </p>
            <a class="knopf breit" href="/#pruefen">
              Anzeige kostenlos prüfen
            </a>
          </section>
        )}
        {p.v && (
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
        )}

        <p class="mitte">
          <a href={p.zurueck}>{p.v ? "Zurück" : "Zur Startseite"}</a>
        </p>
      </main>
    </Seite>
  );
}
