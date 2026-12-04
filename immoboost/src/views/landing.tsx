import { BEREICHE } from "../domain/bereiche.js";
import type { Makler } from "../db.js";
import { PREIS_DOSSIER_EUR } from "../vorgang/dossier.js";
import { PREIS_ANZEIGE_EUR } from "../vorgang/kontakt.js";
import { MAKLER_ZEILE } from "./hausdossier.js";
import { euro, Seite } from "./layout.js";
import { BEREICH_SYMBOL, Symbol } from "./symbole.js";
import { Zoom } from "./teile.js";

export interface LandingProps {
  token: string;
  makler: Makler | null;
  demoLink: string;
  meldung?: string;
  /** Ein Hinweis ohne Fehler, zum Beispiel nach einem Abbruch. */
  hinweis?: string;
  werte?: { link: string; text: string; eigene: boolean };
  /** Klappt "Text und Fotos selbst einfügen" auf, auch wenn noch kein Text dasteht. */
  selbstOffen?: boolean;
  /** Zeigt die Vorschau des Musterexposés. Nur, solange das Muster nichts kostet. */
  musterFrei?: boolean;
}

/**
 * Die Zahlen des Beispiels auf der Startseite. Es sind die Werte, die die Demo für die
 * Beispiel-Anzeige misst (demo/attrappe-*.json). Ein Test hält beides zusammen.
 */
export const BEISPIEL = {
  vorher: { score: 48, titel: "Freistehendes Einfamilienhaus mit Blick auf die Stadt" },
  nachher: { score: 63, titel: "Einfamilienhaus in Erfurt, 140 m², 5 Zimmer, Garten und Garage" },
};

export const EHRLICH = "Bessere Anzeige, keine Verkaufsgarantie.";

function Pfeil() {
  return (
    <svg viewBox="0 0 80 50" fill="none" aria-hidden="true">
      <path d="M4 6c18 2 38 12 52 34" stroke="#A84B25" stroke-width="2.4" stroke-linecap="round" />
      <path d="M47 37l9 4 1-10" stroke="#A84B25" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

function Eingabe(p: LandingProps) {
  return (
    <form class="karte formular formkarte" id="pruefen" method="post" action="/pruefen" enctype="multipart/form-data" data-wartet>
      <input type="hidden" name="_t" value={p.token} />
      {p.meldung && (
        <p class="meldung" role="alert">
          {p.meldung}
        </p>
      )}
      {p.hinweis && (
        <p class="hinweisbox ohne-abstand" role="status">
          {p.hinweis}
        </p>
      )}

      <label for="link">Link zu Ihrer Anzeige auf Kleinanzeigen</label>
      <input id="link" name="link" type="url" inputmode="url" value={p.werte?.link ?? ""} placeholder="https://www.kleinanzeigen.de/s-anzeige/…" />
      <label class="haken">
        <input type="checkbox" name="eigene" value="ja" checked={p.werte?.eigene ?? false} />
        <span>Das ist meine eigene Anzeige. ImmoBoost darf Text und Bilder für die Prüfung abrufen.</span>
      </label>
      <p class="hilfe">
        Wir rufen die Seite genau einmal ab. Fremde Anzeigen prüfen wir nicht.{" "}
        <button type="button" class="textknopf" data-demo-link={p.demoLink}>
          Beispiel-Anzeige einsetzen
        </button>
      </p>

      <details class="selbst" open={Boolean(p.werte?.text) || p.selbstOffen}>
        <summary>Lieber Text und Fotos selbst einfügen</summary>
        <label for="text">Text Ihrer Anzeige</label>
        <p class="hilfe">Kopieren Sie Titel, Preis und Beschreibung hier hinein. Dann rufen wir nichts ab.</p>
        <textarea id="text" name="text" rows={8} maxlength={20000} placeholder="Titel, Preis, Ort und Beschreibung …">
          {p.werte?.text ?? ""}
        </textarea>
        <label for="bilder">Fotos Ihrer Anzeige</label>
        <p class="hilfe">Bis zu 20 Bilder, JPG, PNG oder WebP, je höchstens 10 MB.</p>
        <input id="bilder" name="bilder" type="file" accept="image/jpeg,image/png,image/webp" multiple />
        <p class="hilfe" data-bildzahl></p>
      </details>

      <button type="submit" class="haupt">
        Anzeige kostenlos prüfen
      </button>
      <p class="hilfe mitte">Sofort, ohne Anmeldung, ohne E-Mail.</p>
    </form>
  );
}

export function Landing(p: LandingProps) {
  return (
    <Seite titel="ImmoBoost: Anzeige kostenlos prüfen" art="start" warte={{ text: "Ihre Anzeige wird übertragen …", dauer: "Gleich sehen Sie, was wir prüfen." }}>
      <main class="start">
        <section class="buehne">
          <div class="rahmen">
            <div>
              <span class="hand">Für alle, die selbst verkaufen</span>
              <h1>
                Bessere Immobilienanzeigen für private Verkäufer. <span>Mit Punktzahl statt Bauchgefühl.</span>
              </h1>
              <p class="vorspann">
                Fügen Sie den Link Ihrer Kleinanzeige ein. Nach etwa einer Minute sehen Sie Ihre Punktzahl von 0 bis 100
                und die zwei bis drei Stellen, an denen Sie am meisten gewinnen.
              </p>
              <p class="ehrlich">{EHRLICH}</p>
              {p.makler && (
                <p class="makler">
                  Empfohlen von <strong>{p.makler.name}</strong>, {p.makler.firma}
                </p>
              )}
              <Eingabe {...p} />
            </div>
            <div>
              <div class="album">
                <figure class="pol p1">
                  <Zoom src="/static/img/haus-vorher.jpg" titel="Dasselbe Haus bei grauem Himmel, mit Mülltonne" gruppe="start">
                    <img src="/static/img/haus-vorher.jpg" alt="Ein Klinkerhaus bei grauem Himmel, im Vordergrund steht eine Mülltonne" width="1100" height="732" />
                  </Zoom>
                  <figcaption>grau, mit Tonne</figcaption>
                </figure>
                <figure class="pol p2">
                  <Zoom src="/static/img/haus-nachher.jpg" titel="Dasselbe Haus bei Sonne, ohne Mülltonne" gruppe="start">
                    <img src="/static/img/haus-nachher.jpg" alt="Dasselbe Klinkerhaus bei Sonne, ohne Mülltonne" width="1100" height="732" />
                  </Zoom>
                  <figcaption>bei Sonne</figcaption>
                </figure>
                <div class="album-notiz" aria-hidden="true">
                  dasselbe Haus!
                  <Pfeil />
                </div>
              </div>
              <p class="album-hinweis">
                Beispielbilder. Das graue Foto ist mit einem Bildgenerator erzeugt. <a href="/bildnachweise">Bildnachweise</a>
              </p>
              {p.musterFrei && (
                <a class="ex-vorschau" href="/musterexpose" target="_blank" rel="noopener">
                  <span class="ex-vorschau-notiz" aria-hidden="true">
                    so kann Ihr Exposé aussehen
                  </span>
                  <span class="ex-vorschau-blatt">
                    <img
                      src="/static/img/musterexpose-vorschau.jpg"
                      alt="Vorschau des Musterexposés: Titelbild eines Einfamilienhauses, Preis, Eckdaten und Fotos"
                      width="1200"
                      height="1200"
                      loading="lazy"
                    />
                  </span>
                  <span class="ex-vorschau-knopf">Musterexposé ansehen</span>
                  <span class="ex-vorschau-hinweis">Festes Muster mit erfundenem Haus. Öffnet in einem neuen Fenster.</span>
                </a>
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="gedanken">
          <div class="rahmen">
            <div class="kopfteil">
              <span class="hand">Kommt Ihnen das bekannt vor?</span>
              <h2 id="gedanken">Kennen Sie diese Gedanken?</h2>
            </div>
            <div class="gedanken">
              <div class="gedanke">
                <q>Die Anzeige steht seit Wochen. Das Telefon bleibt still.</q>
                <p>Oft liegt es nicht am Haus, sondern daran, wie es beschrieben und fotografiert ist.</p>
              </div>
              <div class="gedanke">
                <q>Ich weiß gar nicht, was da alles reingehört.</q>
                <p>Der Check zeigt, welche Angaben und Fotos Kaufinteressenten in Ihrer Anzeige vermissen.</p>
              </div>
              <div class="gedanke">
                <q>Passt mein Preis überhaupt?</q>
                <p>Der Check rechnet Ihren Preis je m² aus und vergleicht ihn mit Angebotspreisen, wenn für Ihren Ort ein Marktvergleich hinterlegt ist.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="beispiel" aria-labelledby="bsp">
          <div class="rahmen">
            <div class="kopfteil">
              <span class="hand">Ein Beispiel</span>
              <h2 id="bsp">Dasselbe Haus, zwei Anzeigen.</h2>
              <p>
                Die Beispiel-Anzeige ist erfunden. Die Punktzahlen sind die, die ImmoBoost für genau diese Anzeige misst:
                einmal für den alten Text, einmal für den neu geschriebenen.
              </p>
            </div>
            <div class="zweimal">
              <article class="inserat">
                <div class="inserat-kopf">
                  <span>Vorher</span>
                  <span class="punkte punkte-mittel">{BEISPIEL.vorher.score} von 100</span>
                </div>
                <div class="inserat-inhalt">
                  <Zoom src="/static/img/haus-vorher.jpg" titel="Foto der Beispiel-Anzeige" gruppe="beispiel">
                    <img src="/static/img/haus-vorher.jpg" alt="Foto der Beispiel-Anzeige" width="1100" height="732" loading="lazy" />
                  </Zoom>
                  <div>
                    <h3>{BEISPIEL.vorher.titel}</h3>
                    <p>Der Titel nennt weder Ort noch Wohnfläche. Zum Energieausweis und zu den Unterlagen steht nichts da.</p>
                  </div>
                </div>
              </article>
              <article class="inserat nachher">
                <div class="inserat-kopf">
                  <span>Nachher</span>
                  <span class="punkte punkte-mittel">{BEISPIEL.nachher.score} von 100</span>
                </div>
                <div class="inserat-inhalt">
                  <Zoom src="/static/img/haus-vorher.jpg" titel="Foto der Beispiel-Anzeige" gruppe="beispiel">
                    <img src="/static/img/haus-vorher.jpg" alt="Foto der Beispiel-Anzeige" width="1100" height="732" loading="lazy" />
                  </Zoom>
                  <div>
                    <h3>{BEISPIEL.nachher.titel}</h3>
                    <p>Neuer Text, dieselben Fotos. Was noch fehlt, steht als markierte Lücke im Text, damit nichts erfunden wird.</p>
                  </div>
                </div>
              </article>
            </div>
            <p class="beispiel-hinweis">
              Die Fotos machen Sie selbst neu. Welche fehlen und welche Sie ersetzen sollten, steht im Check. Mit neuen
              Fotos und gefüllten Lücken steigt die Punktzahl weiter.
            </p>
          </div>
        </section>

        <section class="ablauf" id="ablauf" aria-labelledby="ab">
          <div class="rahmen">
            <div class="kopfteil mittig">
              <span class="hand">So geht's</span>
              <h2 id="ab">Erst schauen, dann entscheiden.</h2>
            </div>
            <ol class="weg">
              <li class="halt">
                <div class="halt-nr" aria-hidden="true">
                  1
                </div>
                <h3>Link einfügen</h3>
                <p>Oder Text und Fotos Ihrer Anzeige. Ohne Anmeldung, ohne E-Mail.</p>
              </li>
              <li class="halt">
                <div class="halt-nr" aria-hidden="true">
                  2
                </div>
                <h3>Punktzahl sehen</h3>
                <p>Sofort: Ihr Score von 0 bis 100 und Ihre zwei bis drei wichtigsten Hebel, jeder mit Beleg.</p>
              </li>
              <li class="halt">
                <div class="halt-nr" aria-hidden="true">
                  3
                </div>
                <h3>Report holen</h3>
                <p>Alle 8 Bereiche mit Begründung, kostenlos gegen Ihre bestätigte E-Mail-Adresse.</p>
              </li>
              <li class="halt bezahlt">
                <div class="halt-nr" aria-hidden="true">
                  4
                </div>
                <h3>Wenn Sie mehr möchten</h3>
                <p>
                  Die ganze Anzeige neu für {euro(PREIS_ANZEIGE_EUR)}, das Hausdossier für {euro(PREIS_DOSSIER_EUR)}.
                </p>
              </li>
            </ol>
            <div class="bereiche-zeile">
              <p>Das prüfen wir</p>
              <ul class="marken">
                {BEREICHE.map((b) => (
                  <li>
                    <Symbol name={BEREICH_SYMBOL[b.key]} />
                    {b.name}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="vt">
          <div class="rahmen">
            <div class="kopfteil">
              <span class="hand">Darauf können Sie sich verlassen</span>
              <h2 id="vt">Vier Versprechen.</h2>
            </div>
            <div class="versprechen">
              <div>
                <span class="sym">
                  <Symbol name="schild" />
                </span>
                <h3>Ehrlich</h3>
                <p>Eine bessere Anzeige ja, eine Verkaufsgarantie nein. Ob und wann Ihr Haus verkauft wird, kann niemand versprechen.</p>
              </div>
              <div>
                <span class="sym">
                  <Symbol name="zitat" />
                </span>
                <h3>Belegt</h3>
                <p>Jede Aussage nennt die Stelle in Ihrer Anzeige, auf die sie sich stützt. Was sich nicht belegen lässt, zeigen wir nicht.</p>
              </div>
              <div>
                <span class="sym">
                  <Symbol name="stift" />
                </span>
                <h3>Nichts erfunden</h3>
                <p>In der neuen Anzeige steht nur, was in Ihrer Anzeige steht. Fehlt eine Angabe, bleibt eine markierte Lücke.</p>
              </div>
              <div>
                <span class="sym">
                  <Symbol name="haken" />
                </span>
                <h3>Ihre Daten</h3>
                <p>Der Check läuft ohne E-Mail. Den Report gibt es erst nach Ihrer Bestätigung, und Sie können jederzeit widerrufen.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="preise" aria-labelledby="pr">
          <div class="rahmen">
            <div class="kopfteil">
              <span class="hand">Preise</span>
              <h2 id="pr">Drei Stufen, eine davon kostenlos.</h2>
            </div>
            <div class="preise">
              <article class="preis">
                <span class="preis-name">Gratis-Check und Report</span>
                <div class="betrag">{euro(0)}</div>
                <p class="preis-zusatz">Check sofort, Report gegen bestätigte E-Mail</p>
                <ul>
                  <li>Punktzahl von 0 bis 100</li>
                  <li>Zwei bis drei Hebel mit Beleg</li>
                  <li>Report mit allen 8 Bereichen, als Seite und PDF</li>
                </ul>
                <a class="knopf" href="#pruefen">
                  Anzeige kostenlos prüfen
                </a>
              </article>
              <article class="preis betont">
                <span class="preis-name">Ihre ganze Anzeige neu</span>
                <div class="betrag">{euro(PREIS_ANZEIGE_EUR)}</div>
                <p class="preis-zusatz">einmalig, nach dem Report</p>
                <ul>
                  <li>Neuer Titel und neue Beschreibung, fertig zum Kopieren</li>
                  <li>Ihre Bilder in neuer Reihenfolge, fehlende Fotos und Angaben</li>
                  <li>Ihre Punktzahl vorher und nachher</li>
                </ul>
                <a class="knopf leise" href="#pruefen">
                  Erst gratis prüfen
                </a>
              </article>
              <article class="preis">
                <span class="preis-name">Hausdossier</span>
                <div class="betrag">{euro(PREIS_DOSSIER_EUR)}</div>
                <p class="preis-zusatz">einmalig, nach der neuen Anzeige</p>
                <p class="preis-zusatz">{MAKLER_ZEILE}.</p>
                <ul>
                  <li>Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan</li>
                  <li>Befund in allen 8 Bereichen</li>
                  <li>Marktwertschätzung, kein Verkehrswertgutachten</li>
                  <li>Alle Annahmen offen ausgewiesen</li>
                  <li>Ein Mensch aus unserem Team prüft es vor dem Versand</li>
                </ul>
                <a class="knopf leise" href="#pruefen">
                  Erst gratis prüfen
                </a>
              </article>
            </div>
            <p class="preise-hinweis">Demo: Zahlung und E-Mail-Versand sind simuliert. Es wird kein Geld abgebucht.</p>
          </div>
        </section>

        <section id="fragen" aria-labelledby="fq">
          <div class="rahmen fragen-teil">
            <div>
              <span class="hand">Fragen</span>
              <h2 id="fq">Was Verkäufer oft wissen wollen.</h2>
            </div>
            <div class="faq">
              <details open>
                <summary>Ist der Check wirklich kostenlos?</summary>
                <p>
                  Ja. Punktzahl und Hebel sehen Sie sofort, ohne Anmeldung und ohne E-Mail. Auch der Report kostet nichts,
                  dafür bestätigen Sie Ihre E-Mail-Adresse.
                </p>
              </details>
              <details>
                <summary>Was passiert mit dem Link zu meiner Anzeige?</summary>
                <p>
                  Wir rufen die Seite genau einmal ab, und nur, wenn Sie bestätigen, dass es Ihre eigene Anzeige ist. Lehnt
                  Kleinanzeigen den Abruf ab, umgehen wir das nicht. Dann fügen Sie Text und Fotos selbst ein.
                </p>
              </details>
              <details>
                <summary>Ändert ImmoBoost meine Anzeige direkt?</summary>
                <p>Nein. Sie bekommen Texte und Hinweise und stellen sie selbst bei Kleinanzeigen ein.</p>
              </details>
              <details>
                <summary>Wer prüft und wer schreibt?</summary>
                <p>
                  Eine KI bewertet und schreibt. Der Code prüft jede Aussage gegen Ihre Anzeige und verwirft Aussagen ohne
                  Beleg und Texte mit erfundenen Zahlen. Das Hausdossier prüft zusätzlich ein Mensch aus unserem Team,
                  bevor es zu Ihnen geht.
                </p>
              </details>
              <details>
                <summary>Verkauft sich mein Haus damit sicher?</summary>
                <p>Das können wir nicht versprechen. {EHRLICH}</p>
              </details>
              <details>
                <summary>Ist das eine Wertermittlung?</summary>
                <p>
                  Nein. Der Check vergleicht Angebotspreise. Das Hausdossier ist die Einschätzung, die sonst ein Makler
                  macht: mit Preisempfehlung und Marktwertschätzung, aber kein Verkehrswertgutachten. Rechtsberatung ist
                  es auch nicht.
                </p>
              </details>
            </div>
          </div>
        </section>

        <section aria-labelledby="end">
          <div class="rahmen">
            <div class="schluss">
              <div>
                <span class="hand">Probieren Sie es aus</span>
                <h2 id="end">Wie gut ist Ihre Anzeige wirklich?</h2>
                <p>Kostenlos, ohne Anmeldung, ohne E-Mail. Sie entscheiden danach, ob Sie mehr möchten.</p>
              </div>
              <a class="knopf" href="#pruefen">
                Anzeige kostenlos prüfen
              </a>
            </div>
          </div>
        </section>
      </main>
    </Seite>
  );
}
